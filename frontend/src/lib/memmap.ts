import { demangle } from './elf'

// ---------------------------------------------------------------------------
// ELF reading helpers
// ---------------------------------------------------------------------------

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

function readString(dv: DataView, off: number): string {
  let s = ''
  for (let i = off; i < dv.byteLength && dv.getUint8(i) !== 0; i++) {
    s += String.fromCharCode(dv.getUint8(i))
  }
  return s
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface MemmapSection {
  name: string
  size: number
  addr: number
}

export interface MemmapRegion {
  name: string
  kind: 'flash' | 'ram'
  usedBytes: number
  totalBytes?: number
  approximate?: boolean
  /** True when a capacity does not apply (e.g. bytes already counted inside another flash region's chip). */
  noTotal?: boolean
  sections: MemmapSection[]
}

export interface MemmapResult {
  arch: string
  regions: MemmapRegion[]
  totals: { flashBytes: number; ramBytes: number }
  topFunctions: Array<{ name: string; size: number; addr: number }>
  topVariables: Array<{ name: string; size: number; addr: number; region: string }>
  warnings: string[]
}

// ---------------------------------------------------------------------------
// Architecture / region tables
// ---------------------------------------------------------------------------

interface RegionDef {
  name: string
  start: number
  end: number
  kind: 'flash' | 'ram'
  totalBytes?: number
  approximate?: boolean
}

const ESP8266_TABLE: RegionDef[] = [
  { name: 'DRAM', start: 0x3ffe8000, end: 0x40000000, kind: 'ram', totalBytes: 81920 },
  { name: 'IRAM', start: 0x40100000, end: 0x40108000, kind: 'ram', totalBytes: 32768 },
  { name: 'Flash (IROM)', start: 0x40200000, end: 0x40300000, kind: 'flash', totalBytes: 1048576 },
]

const ESP32_TABLE: RegionDef[] = [
  { name: 'DRAM', start: 0x3ffae000, end: 0x40000000, kind: 'ram', totalBytes: 327680, approximate: true },
  { name: 'IRAM', start: 0x40070000, end: 0x400a0000, kind: 'ram', totalBytes: 196608, approximate: true },
  { name: 'Flash code (IROM)', start: 0x400c2000, end: 0x40c00000, kind: 'flash' },
  { name: 'Flash data (DROM)', start: 0x3f400000, end: 0x3f800000, kind: 'flash' },
  { name: 'RTC FAST', start: 0x3ff80000, end: 0x3ff82000, kind: 'ram', totalBytes: 8192 },
  { name: 'RTC SLOW', start: 0x50000000, end: 0x50002000, kind: 'ram', totalBytes: 8192 },
]

// AVR (e.g. Arduino Uno): program memory from 0, data space mapped at 0x800000,
// EEPROM at 0x810000. Sizes depend on the exact MCU, so the user enters them once.
const AVR_TABLE: RegionDef[] = [
  { name: 'Flash', kind: 'flash', start: 0x0, end: 0x800000 },
  { name: 'RAM', kind: 'ram', start: 0x800000, end: 0x810000 },
  { name: 'EEPROM', kind: 'flash', start: 0x810000, end: 0x820000 },
]

const CORTEX_M_TABLE: RegionDef[] = [
  { name: 'Flash', start: 0x00000000, end: 0x20000000, kind: 'flash' },
  { name: 'SRAM', start: 0x20000000, end: 0x40000000, kind: 'ram' },
]

// ---------------------------------------------------------------------------
// Classification helpers
// ---------------------------------------------------------------------------

function findRegion(addr: number, table: RegionDef[]): RegionDef | undefined {
  return table.find((r) => addr >= r.start && addr < r.end)
}

function classifyByFlags(type: number, flags: number): { kind: 'flash' | 'ram'; regionName: string } {
  const alloc = (flags & 0x2) !== 0
  if (!alloc) return { kind: 'ram', regionName: '' }

  const write = (flags & 0x1) !== 0
  const isNobits = type === 8 // SHT_NOBITS

  if (isNobits) {
    return { kind: 'ram', regionName: 'RAM' }
  }
  if (write && type === 1) {
    // writable PROGBITS -> RAM (initial values also in flash, handled via LMA)
    return { kind: 'ram', regionName: 'RAM' }
  }
  // code / read-only -> Flash
  return { kind: 'flash', regionName: 'Flash' }
}

function classifySection(
  addr: number,
  type: number,
  flags: number,
  arch: string
): { regionName: string; kind: 'flash' | 'ram'; totalBytes?: number; approximate?: boolean } {
  let table: RegionDef[] | undefined
  if (arch === 'ESP8266') table = ESP8266_TABLE
  else if (arch === 'ESP32') table = ESP32_TABLE
  else if (arch === 'ARM Cortex-M') table = CORTEX_M_TABLE
  else if (arch === 'AVR') table = AVR_TABLE

  if (table) {
    const r = findRegion(addr, table)
    if (r) {
      return { regionName: r.name, kind: r.kind, totalBytes: r.totalBytes, approximate: r.approximate }
    }
  }

  const fb = classifyByFlags(type, flags)
  return { regionName: fb.regionName, kind: fb.kind }
}

// ---------------------------------------------------------------------------
// Main analysis
// ---------------------------------------------------------------------------

export function analyzeMemory(buf: ArrayBuffer): MemmapResult {
  const dv = new DataView(buf)
  const warnings: string[] = []

  if (dv.byteLength < 4) {
    throw new Error('not an ELF file')
  }
  const magic = [0x7f, 0x45, 0x4c, 0x46]
  for (let i = 0; i < 4; i++) {
    if (dv.getUint8(i) !== magic[i]) throw new Error('not an ELF file')
  }

  const eiClass = dv.getUint8(4)
  const eiData = dv.getUint8(5)
  const little = eiData === 1
  if (eiData !== 1 && eiData !== 2) throw new Error('unknown ELF endianness')
  const is32 = eiClass === 1
  const is64 = eiClass === 2
  if (!is32 && !is64) throw new Error('unknown ELF class')

  const e_type = readU16(dv, 16, little)
  const e_machine = readU16(dv, 18, little)

  let e_shoff: number
  let e_shnum: number
  let e_shstrndx: number
  let e_phoff: number
  let e_phnum: number

  if (is32) {
    if (dv.byteLength < 40) throw new Error('ELF header too short')
    e_phoff = readU32(dv, 28, little)
    e_phnum = readU16(dv, 44, little)
    e_shoff = readU32(dv, 32, little)
    e_shnum = readU16(dv, 48, little)
    e_shstrndx = readU16(dv, 50, little)
  } else {
    if (dv.byteLength < 64) throw new Error('ELF header too short')
    e_phoff = readU64(dv, 32, little)
    e_phnum = readU16(dv, 54, little)
    e_shoff = readU64(dv, 40, little)
    e_shnum = readU16(dv, 60, little)
    e_shstrndx = readU16(dv, 62, little)
  }

  // --- Architecture detection ---
  let arch: string
  if (e_machine === 94) {
    arch = 'Xtensa'
  } else if (e_machine === 40) {
    arch = 'ARM Cortex-M'
  } else if (e_machine === 243) {
    arch = 'RISC-V'
  } else if (e_machine === 83) {
    arch = 'AVR'
  } else {
    arch = `Unknown (machine ${e_machine})`
  }

  if (e_type === 1) {
    warnings.push('Relocatable object (.o): addresses are not final, link the firmware first')
  }

  // --- Section headers ---
  const shSize = is32 ? 40 : 64
  if (e_shoff === 0 || e_shnum === 0) {
    throw new Error('no section headers')
  }
  if (dv.byteLength < e_shoff + e_shnum * shSize) {
    throw new Error('section headers truncated')
  }
  if (e_shstrndx >= e_shnum) {
    throw new Error('invalid section string table index')
  }

  // Read raw section headers
  const rawSections: {
    nameIdx: number
    type: number
    flags: number
    addr: number
    offset: number
    size: number
    link: number
  }[] = []

  for (let i = 0; i < e_shnum; i++) {
    const off = e_shoff + i * shSize
    const type = readU32(dv, off + 4, little)
    const flags = is32 ? readU32(dv, off + 8, little) : Number(readU64(dv, off + 8, little))
    const addr = is32 ? readU32(dv, off + 12, little) : readU64(dv, off + 16, little)
    const offset = is32 ? readU32(dv, off + 16, little) : readU64(dv, off + 24, little)
    const size = is32 ? readU32(dv, off + 20, little) : readU64(dv, off + 32, little)
    const link = readU32(dv, off + (is32 ? 24 : 40), little)
    rawSections.push({ nameIdx: readU32(dv, off, little), type, flags, addr, offset, size, link })
  }

  // Read shstrtab
  const shstr = rawSections[e_shstrndx]
  const shstrData = new Uint8Array(buf, shstr.offset, shstr.size)
  // Helper to read name from shstrtab
  const readShName = (idx: number): string => {
    let s = ''
    for (let i = idx; i < shstrData.length && shstrData[i] !== 0; i++) {
      s += String.fromCharCode(shstrData[i])
    }
    return s
  }

  // Determine exact arch for Xtensa after reading section names
  if (e_machine === 94) {
    const names = rawSections.map((s) => readShName(s.nameIdx))
    if (names.includes('.irom0.text')) {
      arch = 'ESP8266'
    } else if (names.includes('.flash.text') || names.includes('.iram0.text')) {
      arch = 'ESP32'
    } else {
      arch = `Unknown (machine ${e_machine})`
    }
  }

  // Filter ALLOC sections with size > 0
  const allocSections = rawSections
    .map((s, idx) => ({ ...s, idx, name: readShName(s.nameIdx) }))
    .filter((s) => (s.flags & 0x2) !== 0 && s.size > 0)
    .filter((s) => !s.name.startsWith('.debug') && !s.name.startsWith('.comment') && !s.name.startsWith('.xt.'))

  // Classify into regions
  const regionMap = new Map<string, MemmapRegion>()
  const sectionRegion = new Map<number, string>() // section index -> region name

  for (const sec of allocSections) {
    const cls = classifySection(sec.addr, sec.type, sec.flags, arch)
    sectionRegion.set(sec.idx, cls.regionName)
    let region = regionMap.get(cls.regionName)
    if (!region) {
      region = {
        name: cls.regionName,
        kind: cls.kind,
        usedBytes: 0,
        totalBytes: cls.totalBytes,
        approximate: cls.approximate,
        sections: [],
      }
      regionMap.set(cls.regionName, region)
    }
    region.usedBytes += sec.size
    region.sections.push({ name: sec.name, size: sec.size, addr: sec.addr })
  }

  // Sort sections inside each region by size desc
  for (const r of regionMap.values()) {
    r.sections.sort((a, b) => b.size - a.size)
  }

  // --- Program headers (LMA double counting) ---
  if (e_phoff !== 0 && e_phnum > 0) {
    const phSize = is32 ? 32 : 56
    for (let i = 0; i < e_phnum; i++) {
      const off = e_phoff + i * phSize
      const p_type = readU32(dv, off, little)
      if (p_type !== 1) continue // PT_LOAD
      let p_vaddr: number
      let p_paddr: number
      let p_memsz: number
      if (is32) {
        p_vaddr = readU32(dv, off + 8, little)
        p_paddr = readU32(dv, off + 12, little)
        p_memsz = readU32(dv, off + 20, little)
      } else {
        p_vaddr = readU64(dv, off + 16, little)
        p_paddr = readU64(dv, off + 24, little)
        p_memsz = Number(readU64(dv, off + 40, little))
      }
      if (p_paddr === p_vaddr) continue
      if (p_memsz === 0) continue

      for (const sec of allocSections) {
        // Only writable PROGBITS in RAM get LMA flash copies
        const isWritableProgbitsInRam = sec.type === 1 && (sec.flags & 0x1) !== 0
        if (!isWritableProgbitsInRam) continue
        // Check if section addr falls within this PT_LOAD segment
        if (sec.addr >= p_vaddr && sec.addr < p_vaddr + p_memsz) {
          const lma = p_paddr + (sec.addr - p_vaddr)
          let lmaCls = classifySection(lma, sec.type, sec.flags, arch)
          // The load address of initialised data is by definition non-volatile storage.
          // If no region table covers it (generic fallback), count it under 'Flash'.
          if (lmaCls.kind !== 'flash') lmaCls = { regionName: 'Flash', kind: 'flash' }
          {
            let flashRegion = regionMap.get(lmaCls.regionName)
            if (!flashRegion) {
              flashRegion = {
                name: lmaCls.regionName,
                kind: 'flash',
                usedBytes: 0,
                totalBytes: lmaCls.totalBytes,
                approximate: lmaCls.approximate,
                sections: [],
              }
              regionMap.set(lmaCls.regionName, flashRegion)
            }
            flashRegion.usedBytes += sec.size
          }
        }
      }
    }
  }
  // --- ESP8266 / ESP32 flash image: RAM-resident PROGBITS sections are also stored in flash ---
  // IRAM code and initialised DRAM data are copied from flash by the bootloader; their ELFs
  // carry no separate load address, so the LMA step above cannot see them.
  if (arch === 'ESP8266' || arch === 'ESP32') {
    const copies = allocSections.filter(
      (sec) =>
        sec.type === 1 &&
        !sec.name.includes('noinit') && // left uninitialised on purpose: not part of the image
        regionMap.get(sectionRegion.get(sec.idx) ?? '')?.kind === 'ram'
    )
    if (copies.length > 0) {
      const name = 'Flash (copied to RAM at boot)'
      regionMap.set(name, {
        name,
        kind: 'flash',
        noTotal: true,
        usedBytes: copies.reduce((n, sec) => n + sec.size, 0),
        sections: copies.map((sec) => ({ name: sec.name, size: sec.size, addr: sec.addr })).sort((a, b) => b.size - a.size),
      })
    }
  }


  // --- Symbols ---
  let symtabIdx = -1
  let symtabLink = 0
  let dynsymIdx = -1
  let dynsymLink = 0

  for (let i = 0; i < e_shnum; i++) {
    const s = rawSections[i]
    if (s.type === 2) {
      symtabIdx = i
      symtabLink = s.link
    } else if (s.type === 11) {
      dynsymIdx = i
      dynsymLink = s.link
    }
  }

  const useIdx = symtabIdx !== -1 ? symtabIdx : dynsymIdx
  const useLink = symtabIdx !== -1 ? symtabLink : dynsymLink

  const topFunctions: Array<{ name: string; size: number; addr: number }> = []
  const topVariables: Array<{ name: string; size: number; addr: number; region: string }> = []

  if (useIdx === -1) {
    warnings.push('No symbol table (stripped ELF): top functions/variables unavailable')
  } else {
    const symSec = rawSections[useIdx]
    const symEntSize = symSec.size > 0 && symSec.size < buf.byteLength
      ? (is32 ? readU32(dv, e_shoff + useIdx * shSize + 36, little) : Number(readU64(dv, e_shoff + useIdx * shSize + 56, little)))
      : 0
    const effectiveEntSize = symEntSize > 0 ? symEntSize : (is32 ? 16 : 24)
    const symDataOff = symSec.offset
    const strSec = rawSections[useLink]
    const strTabOff = strSec ? strSec.offset : 0
    const numSyms = Math.floor(symSec.size / effectiveEntSize)

    const seenFuncs = new Set<string>()
    const seenVars = new Set<string>()

    for (let i = 0; i < numSyms; i++) {
      const entOff = symDataOff + i * effectiveEntSize
      if (entOff + effectiveEntSize > dv.byteLength) break

      let st_name: number
      let st_value: number
      let st_size: number
      let st_info: number
      let st_shndx: number

      if (is32) {
        st_name = readU32(dv, entOff, little)
        st_value = readU32(dv, entOff + 4, little)
        st_size = readU32(dv, entOff + 8, little)
        st_info = dv.getUint8(entOff + 12)
        st_shndx = readU16(dv, entOff + 14, little)
      } else {
        st_name = readU32(dv, entOff, little)
        st_info = dv.getUint8(entOff + 4)
        st_shndx = readU16(dv, entOff + 6, little)
        st_value = readU64(dv, entOff + 8, little)
        st_size = readU64(dv, entOff + 16, little)
      }

      if (st_shndx === 0) continue // undefined
      if (st_size === 0) continue

      const type = st_info & 0xf
      const name = readString(dv, strTabOff + st_name)
      if (!name) continue

      if (e_machine === 40) {
        st_value &= ~1 // clear Thumb bit for ARM
      }

      const key = `${name}|${st_value}`

      if (type === 2) {
        // STT_FUNC
        if (seenFuncs.has(key)) continue
        seenFuncs.add(key)
        topFunctions.push({ name: demangle(name), size: st_size, addr: st_value })
      } else if (type === 1) {
        // STT_OBJECT
        if (seenVars.has(key)) continue
        seenVars.add(key)
        const region = sectionRegion.get(st_shndx) ?? classifySection(st_value, 1, 0x3, arch).regionName
        topVariables.push({ name: demangle(name), size: st_size, addr: st_value, region })
      }
    }
  }

  topFunctions.sort((a, b) => b.size - a.size)
  topVariables.sort((a, b) => b.size - a.size)

  const regions = Array.from(regionMap.values())
    .filter((r) => r.usedBytes > 0)
    .sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'flash' ? -1 : 1
      return b.usedBytes - a.usedBytes
    })

  let flashBytes = 0
  let ramBytes = 0
  for (const r of regions) {
    if (r.kind === 'flash') flashBytes += r.usedBytes
    else ramBytes += r.usedBytes
  }

  return {
    arch,
    regions,
    totals: { flashBytes, ramBytes },
    topFunctions: topFunctions.slice(0, 20),
    topVariables: topVariables.slice(0, 20),
    warnings,
  }
}
