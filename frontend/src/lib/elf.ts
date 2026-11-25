export interface Sym {
  name: string
  address: number
  size: number
}

export interface ElfResult {
  machine: string
  symbols: Sym[]
}

const MACHINE_NAMES: Record<number, string> = {
  40: 'ARM',
  62: 'x86-64',
  94: 'Xtensa',
  183: 'AArch64',
  83: 'AVR',
  243: 'RISC-V',
}

function readU16(dv: DataView, off: number, little: boolean): number {
  return little ? dv.getUint16(off, true) : dv.getUint16(off, false)
}

function readU32(dv: DataView, off: number, little: boolean): number {
  return little ? dv.getUint32(off, true) : dv.getUint32(off, false)
}

function readU64(dv: DataView, off: number, little: boolean): number {
  const v = little ? dv.getBigUint64(off, true) : dv.getBigUint64(off, false)
  return Number(v)
}

export function parseElf(buf: ArrayBuffer): ElfResult {
  const dv = new DataView(buf)
  if (dv.byteLength < 4) throw new Error('not an ELF file')
  const magic = [0x7f, 0x45, 0x4c, 0x46]
  for (let i = 0; i < 4; i++) {
    if (dv.getUint8(i) !== magic[i]) throw new Error('not an ELF file')
  }

  const eiClass = dv.getUint8(4) // 1=32-bit, 2=64-bit
  const eiData = dv.getUint8(5) // 1=little, 2=big
  const little = eiData === 1
  if (eiData !== 1 && eiData !== 2) throw new Error('unknown ELF endianness')

  const is32 = eiClass === 1
  const is64 = eiClass === 2
  if (!is32 && !is64) throw new Error('unknown ELF class')

  const machine = readU16(dv, 18, little)

  let e_shoff: number
  let e_shnum: number
  let e_shstrndx: number

  if (is32) {
    if (dv.byteLength < 40) throw new Error('ELF header too short')
    e_shoff = readU32(dv, 32, little)
    e_shnum = readU16(dv, 48, little)
    e_shstrndx = readU16(dv, 50, little)
  } else {
    if (dv.byteLength < 64) throw new Error('ELF header too short')
    e_shoff = readU64(dv, 40, little)
    e_shnum = readU16(dv, 60, little)
    e_shstrndx = readU16(dv, 62, little)
  }

  if (e_shoff === 0 || e_shnum === 0) throw new Error('no section headers')

  const shSize = is32 ? 40 : 64
  if (dv.byteLength < e_shoff + e_shnum * shSize) throw new Error('section headers truncated')

  if (e_shstrndx >= e_shnum) throw new Error('invalid section string table index')

  let symtabIdx = -1
  let symtabLink = 0
  let dynsymIdx = -1
  let dynsymLink = 0

  for (let i = 0; i < e_shnum; i++) {
    const off = e_shoff + i * shSize
    const sh_type = readU32(dv, off + 4, little)
    if (sh_type === 2) {
      symtabIdx = i
      symtabLink = readU32(dv, off + (is32 ? 24 : 40), little)
    } else if (sh_type === 11) {
      dynsymIdx = i
      dynsymLink = readU32(dv, off + (is32 ? 24 : 40), little)
    }
  }

  const useIdx = symtabIdx !== -1 ? symtabIdx : dynsymIdx
  const useLink = symtabIdx !== -1 ? symtabLink : dynsymLink

  if (useIdx === -1) throw new Error('no symbol table (stripped binary)')

  const symOff = e_shoff + useIdx * shSize
  const symEntSize = readU32(dv, symOff + (is32 ? 36 : 56), little)
  if (symEntSize === 0) throw new Error('invalid symbol entry size')

  const symAddr = is32 ? readU32(dv, symOff + 16, little) : readU64(dv, symOff + 24, little)
  const symSize = is32 ? readU32(dv, symOff + 20, little) : readU64(dv, symOff + 32, little)

  const strOffBase = e_shoff + useLink * shSize
  const strAddr = is32 ? readU32(dv, strOffBase + 16, little) : readU64(dv, strOffBase + 24, little)

  const numSyms = Math.floor(symSize / symEntSize)
  const symbols: Sym[] = []

  const readString = (off: number): string => {
    let s = ''
    for (let i = off; i < dv.byteLength && dv.getUint8(i) !== 0; i++) {
      s += String.fromCharCode(dv.getUint8(i))
    }
    return s
  }

  for (let i = 0; i < numSyms; i++) {
    const entOff = symAddr + i * symEntSize
    if (entOff + symEntSize > dv.byteLength) break

    let st_name: number
    let st_value: number
    let st_size: number
    let st_info: number

    if (is32) {
      st_name = readU32(dv, entOff, little)
      st_value = readU32(dv, entOff + 4, little)
      st_size = readU32(dv, entOff + 8, little)
      st_info = dv.getUint8(entOff + 12)
    } else {
      st_name = readU32(dv, entOff, little)
      st_info = dv.getUint8(entOff + 4)
      st_value = readU64(dv, entOff + 8, little)
      st_size = readU64(dv, entOff + 16, little)
    }

    const type = st_info & 0xf
    if (type !== 2) continue // STT_FUNC
    if (st_value === 0) continue

    let addr = st_value
    if (machine === 40) addr &= ~1 // clear Thumb bit for ARM

    const name = readString(strAddr + st_name)
    if (!name) continue

    symbols.push({ name, address: addr, size: st_size })
  }

  symbols.sort((a, b) => a.address - b.address)

  return {
    machine: MACHINE_NAMES[machine] || `Machine(${machine})`,
    symbols,
  }
}

export function lookup(symbols: Sym[], addr: number): { name: string; offset: number } | null {
  if (symbols.length === 0) return null
  let lo = 0
  let hi = symbols.length - 1
  let best = -1
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1
    if (symbols[mid].address <= addr) {
      best = mid
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  if (best === -1) return null
  const sym = symbols[best]
  if (sym.size > 0 && addr >= sym.address + sym.size) return null
  if (sym.size === 0 && addr > sym.address + 64 * 1024) return null
  return { name: demangle(sym.name), offset: addr - sym.address }
}

export function formatSymbol(symbols: Sym[], addr: number): string {
  const res = lookup(symbols, addr)
  if (!res) return `0x${addr.toString(16)}`
  return `${res.name}+0x${res.offset.toString(16)}`
}

/**
 * Minimal C++ (Itanium ABI) demangler for the common cases in firmware crash dumps:
 *   _Z18trigger_test_crashv        -> trigger_test_crash()
 *   _ZN6Sensor4readEv              -> Sensor::read()
 *   _ZN7MyClassC2Ev / D2Ev         -> MyClass::MyClass() / MyClass::~MyClass()
 *   _ZL10big_buffer                -> big_buffer          (variable: no parameter list)
 * Anything it does not understand (templates, operators, ...) is returned unchanged,
 * so the result is never wrong, only sometimes still mangled.
 */
export function demangle(name: string): string {
  if (!name.startsWith('_Z')) return name
  // Special names: vtables and typeinfo, e.g. _ZTV14HardwareSerial -> vtable for HardwareSerial
  const special: Record<string, string> = { TV: 'vtable for ', TI: 'typeinfo for ', TS: 'typeinfo name for ' }
  const prefix = special[name.slice(2, 4)]
  if (prefix) {
    const inner = demangle('_Z' + name.slice(4))
    return inner.startsWith('_Z') ? name : prefix + inner
  }
  let i = 2
  if (name[i] === 'L') i++ // internal linkage (static), e.g. _ZL10big_buffer
  const readName = (): string | null => {
    let len = 0
    const start = i
    while (i < name.length && name[i] >= '0' && name[i] <= '9') len = len * 10 + Number(name[i++])
    if (i === start || len === 0 || i + len > name.length) return null
    const part = name.slice(i, i + len)
    i += len
    return part
  }
  const parts: string[] = []
  if (name[i] === 'N') {
    i++
    while (name[i] === 'K' || name[i] === 'V') i++ // const/volatile method qualifiers
    while (i < name.length && name[i] !== 'E') {
      if (name[i] === 'C' && /[123]/.test(name[i + 1] ?? '') && parts.length) {
        parts.push(parts[parts.length - 1]); i += 2; continue
      }
      if (name[i] === 'D' && /[012]/.test(name[i + 1] ?? '') && parts.length) {
        parts.push('~' + parts[parts.length - 1]); i += 2; continue
      }
      const p = readName()
      if (p === null) return name
      parts.push(p)
    }
    if (name[i] !== 'E') return name
    i++ // past 'E'
  } else {
    const p = readName()
    if (p === null) return name
    parts.push(p)
  }
  // Functions carry a parameter encoding after the name (at least 'v' for no params);
  // variables end right after the name.
  return parts.join('::') + (i < name.length ? '()' : '')
}
