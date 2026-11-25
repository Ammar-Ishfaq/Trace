import { describe, it, expect } from 'vitest'
import { analyzeMemory } from '../memmap'

// ---------------------------------------------------------------------------
// Test helpers: synthetic ELF32 little-endian builder
// ---------------------------------------------------------------------------

function writeElf32LE(dv: DataView, u8: Uint8Array, opts: {
  machine: number
  e_type?: number
  sections: Array<{ name: string; type: number; flags: number; addr: number; size: number }>
  phdrs?: Array<{ type: number; offset: number; vaddr: number; paddr: number; filesz: number; memsz: number }>
  symbols?: Array<{ name: string; value: number; size: number; info: number; shndx: number }>
}): void {
  const e_type = opts.e_type ?? 2
  const sections = opts.sections
  const phdrs = opts.phdrs ?? []
  const symbols = opts.symbols ?? []

  const shSize = 40
  const phSize = 32
  const symSize = 16

  // Build shstrtab
  const shstrNames = ['', '.shstrtab', '.symtab', '.strtab', ...sections.map((s) => s.name)]
  let shstrOff = 0
  const shstrMap = new Map<string, number>()
  const shstrParts: number[] = []
  for (const name of shstrNames) {
    shstrMap.set(name, shstrOff)
    for (let i = 0; i < name.length; i++) shstrParts.push(name.charCodeAt(i))
    shstrParts.push(0)
    shstrOff += name.length + 1
  }
  const shstrTab = new Uint8Array(shstrParts)

  // Build strtab for symbols
  const strNames = ['', ...symbols.map((s) => s.name)]
  let strOff = 0
  const strMap = new Map<string, number>()
  const strParts: number[] = []
  for (const name of strNames) {
    strMap.set(name, strOff)
    for (let i = 0; i < name.length; i++) strParts.push(name.charCodeAt(i))
    strParts.push(0)
    strOff += name.length + 1
  }
  const strTab = new Uint8Array(strParts)

  // Layout
  const elfHdrSize = 52
  const phdrAreaSize = phdrs.length * phSize
  const symDataSize = (symbols.length + 1) * symSize // +1 for null symbol
  const strDataSize = strTab.length
  const shstrDataSize = shstrTab.length
  const shnum = 4 + sections.length // null + shstrtab + symtab + strtab + user sections
  const shOff = elfHdrSize + phdrAreaSize + symDataSize + strDataSize + shstrDataSize
  const totalSize = shOff + shnum * shSize

  if (u8.length < totalSize) throw new Error('buffer too small')

  // ELF header
  u8[0] = 0x7f; u8[1] = 0x45; u8[2] = 0x4c; u8[3] = 0x46
  u8[4] = 1 // 32-bit
  u8[5] = 1 // little-endian
  u8[6] = 1 // version
  u8[7] = 0 // OS/ABI
  dv.setUint16(16, e_type, true) // e_type
  dv.setUint16(18, opts.machine, true) // e_machine
  dv.setUint32(20, 1, true) // e_version
  dv.setUint32(24, 0, true) // e_entry
  dv.setUint32(28, phdrs.length > 0 ? elfHdrSize : 0, true) // e_phoff
  dv.setUint32(32, shOff, true) // e_shoff
  dv.setUint32(36, 0, true) // e_flags
  dv.setUint16(40, 52, true) // e_ehsize
  dv.setUint16(42, 32, true) // e_phentsize
  dv.setUint16(44, phdrs.length, true) // e_phnum
  dv.setUint16(46, shSize, true) // e_shentsize
  dv.setUint16(48, shnum, true) // e_shnum
  dv.setUint16(50, 1, true) // e_shstrndx

  // Program headers
  for (let i = 0; i < phdrs.length; i++) {
    const p = phdrs[i]
    const off = elfHdrSize + i * phSize
    dv.setUint32(off, p.type, true)
    dv.setUint32(off + 4, p.offset, true)
    dv.setUint32(off + 8, p.vaddr, true)
    dv.setUint32(off + 12, p.paddr, true)
    dv.setUint32(off + 16, p.filesz, true)
    dv.setUint32(off + 20, p.memsz, true)
    dv.setUint32(off + 24, 0x7, true) // RWX flags
    dv.setUint32(off + 28, 1, true) // align
  }

  // Symbol data (null + symbols)
  let symDataOff = elfHdrSize + phdrAreaSize
  // null symbol
  for (let k = 0; k < symSize; k++) u8[symDataOff + k] = 0
  symDataOff += symSize
  for (const s of symbols) {
    dv.setUint32(symDataOff, strMap.get(s.name)!, true) // st_name
    dv.setUint32(symDataOff + 4, s.value, true) // st_value
    dv.setUint32(symDataOff + 8, s.size, true) // st_size
    u8[symDataOff + 12] = s.info // st_info
    u8[symDataOff + 13] = 0 // st_other
    dv.setUint16(symDataOff + 14, s.shndx, true) // st_shndx
    symDataOff += symSize
  }

  // String table
  const strDataOff = elfHdrSize + phdrAreaSize + symDataSize
  u8.set(strTab, strDataOff)

  // Section string table
  const shstrDataOff = strDataOff + strDataSize
  u8.set(shstrTab, shstrDataOff)

  // Section headers
  let shOffCur = shOff
  // 0: null
  dv.setUint32(shOffCur, 0, true)
  for (let k = 4; k < shSize; k += 4) dv.setUint32(shOffCur + k, 0, true)
  shOffCur += shSize

  // 1: .shstrtab
  dv.setUint32(shOffCur, shstrMap.get('.shstrtab')!, true)
  dv.setUint32(shOffCur + 4, 3, true) // STRTAB
  dv.setUint32(shOffCur + 8, 0, true) // flags
  dv.setUint32(shOffCur + 12, 0, true) // addr
  dv.setUint32(shOffCur + 16, shstrDataOff, true) // offset
  dv.setUint32(shOffCur + 20, shstrDataSize, true) // size
  dv.setUint32(shOffCur + 24, 0, true) // link
  dv.setUint32(shOffCur + 28, 0, true) // info
  dv.setUint32(shOffCur + 32, 1, true) // addralign
  dv.setUint32(shOffCur + 36, 0, true) // entsize
  shOffCur += shSize

  // 2: .symtab
  dv.setUint32(shOffCur, shstrMap.get('.symtab')!, true)
  dv.setUint32(shOffCur + 4, 2, true) // SYMTAB
  dv.setUint32(shOffCur + 8, 0, true)
  dv.setUint32(shOffCur + 12, 0, true)
  dv.setUint32(shOffCur + 16, elfHdrSize + phdrAreaSize, true) // offset to sym data
  dv.setUint32(shOffCur + 20, (symbols.length + 1) * symSize, true)
  dv.setUint32(shOffCur + 24, 3, true) // link to .strtab
  dv.setUint32(shOffCur + 28, 1, true) // info
  dv.setUint32(shOffCur + 32, 1, true)
  dv.setUint32(shOffCur + 36, symSize, true)
  shOffCur += shSize

  // 3: .strtab
  dv.setUint32(shOffCur, shstrMap.get('.strtab')!, true)
  dv.setUint32(shOffCur + 4, 3, true) // STRTAB
  dv.setUint32(shOffCur + 8, 0, true)
  dv.setUint32(shOffCur + 12, 0, true)
  dv.setUint32(shOffCur + 16, strDataOff, true)
  dv.setUint32(shOffCur + 20, strDataSize, true)
  dv.setUint32(shOffCur + 24, 0, true)
  dv.setUint32(shOffCur + 28, 0, true)
  dv.setUint32(shOffCur + 32, 1, true)
  dv.setUint32(shOffCur + 36, 0, true)
  shOffCur += shSize

  // User sections
  for (const s of sections) {
    dv.setUint32(shOffCur, shstrMap.get(s.name)!, true)
    dv.setUint32(shOffCur + 4, s.type, true)
    dv.setUint32(shOffCur + 8, s.flags, true)
    dv.setUint32(shOffCur + 12, s.addr, true)
    dv.setUint32(shOffCur + 16, 0, true) // offset (not needed for headers-only analysis)
    dv.setUint32(shOffCur + 20, s.size, true)
    dv.setUint32(shOffCur + 24, 0, true)
    dv.setUint32(shOffCur + 28, 0, true)
    dv.setUint32(shOffCur + 32, 1, true)
    dv.setUint32(shOffCur + 36, 0, true)
    shOffCur += shSize
  }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('analyzeMemory', () => {
  it('a) classifies ESP8266-like sections correctly', () => {
    const sections = [
      { name: '.data', type: 1, flags: 0x3, addr: 0x3ffe8000, size: 1496 },
      { name: '.noinit', type: 8, flags: 0x3, addr: 0x3ffe85d8, size: 56 },
      { name: '.rodata', type: 1, flags: 0x2, addr: 0x3ffe8610, size: 1212 },
      { name: '.bss', type: 8, flags: 0x3, addr: 0x3ffe8ad0, size: 25872 },
      { name: '.text', type: 1, flags: 0x6, addr: 0x40100000, size: 230 },
      { name: '.text1', type: 1, flags: 0x6, addr: 0x401000e8, size: 26749 },
      { name: '.irom0.text', type: 1, flags: 0x6, addr: 0x40201010, size: 237428 },
      { name: '.comment', type: 1, flags: 0, addr: 0, size: 123 },
    ]

    const buf = new ArrayBuffer(2048)
    writeElf32LE(new DataView(buf), new Uint8Array(buf), {
      machine: 94,
      sections,
    })

    const result = analyzeMemory(buf)
    expect(result.arch).toBe('ESP8266')

    const dram = result.regions.find((r) => r.name === 'DRAM')
    const iram = result.regions.find((r) => r.name === 'IRAM')
    const flash = result.regions.find((r) => r.name === 'Flash (IROM)')

    expect(dram).toBeDefined()
    expect(iram).toBeDefined()
    expect(flash).toBeDefined()

    expect(dram!.usedBytes).toBe(1496 + 56 + 1212 + 25872)
    expect(dram!.totalBytes).toBe(81920)

    expect(iram!.usedBytes).toBe(230 + 26749)
    expect(iram!.totalBytes).toBe(32768)

    expect(flash!.usedBytes).toBe(237428)
    expect(flash!.totalBytes).toBe(1048576)

    // flash image = IROM code + IRAM code + initialised DRAM data (copied to RAM at boot)
    // 237428 + (230 + 26749) + (1496 + 1212) = 267115
    expect(result.totals.flashBytes).toBe(267115)
    const copies = result.regions.find((r) => r.name === 'Flash (copied to RAM at boot)')
    expect(copies?.usedBytes).toBe(29687)
    expect(result.totals.ramBytes).toBe(1496 + 56 + 1212 + 25872 + 230 + 26749)
  })

  it('b) counts Cortex-M flash correctly including LMA via PT_LOAD', () => {
    const sections = [
      { name: '.isr_vector', type: 1, flags: 0x6, addr: 0x08000000, size: 2048 },
      { name: '.text', type: 1, flags: 0x6, addr: 0x08000800, size: 2048 },
      { name: '.rodata', type: 1, flags: 0x2, addr: 0x08001000, size: 512 },
      { name: '.data', type: 1, flags: 0x3, addr: 0x20000000, size: 128 },
      { name: '.bss', type: 8, flags: 0x3, addr: 0x20000080, size: 1024 },
    ]

    const buf = new ArrayBuffer(2048)
    writeElf32LE(new DataView(buf), new Uint8Array(buf), {
      machine: 40,
      sections,
      phdrs: [
        { type: 1, offset: 0, vaddr: 0x20000000, paddr: 0x08001200, filesz: 128, memsz: 128 },
      ],
    })

    const result = analyzeMemory(buf)
    expect(result.arch).toBe('ARM Cortex-M')

    const flash = result.regions.find((r) => r.name === 'Flash')
    const sram = result.regions.find((r) => r.name === 'SRAM')

    expect(flash).toBeDefined()
    expect(sram).toBeDefined()

    // 2048 + 2048 + 512 + 128 (LMA)
    expect(flash!.usedBytes).toBe(4736)
    expect(flash!.totalBytes).toBeUndefined()

    // 128 + 1024
    expect(sram!.usedBytes).toBe(1152)
    expect(sram!.totalBytes).toBeUndefined()

    expect(result.totals.flashBytes).toBe(4736)
    expect(result.totals.ramBytes).toBe(1152)
  })

  it('c) returns demangled top functions and variables sorted by size', () => {
    const sections = [
      { name: '.mydata', type: 1, flags: 0x3, addr: 0x20000000, size: 128 },
      { name: '.mytext', type: 1, flags: 0x6, addr: 0x08000000, size: 512 },
    ]

    const symbols = [
      { name: 'sensorValue', value: 0x20000000, size: 32, info: 0x11, shndx: 4 },
      { name: 'configData', value: 0x20000020, size: 64, info: 0x11, shndx: 4 },
      { name: '_ZN6Sensor4readEv', value: 0x08000100, size: 200, info: 0x12, shndx: 5 },
      { name: 'main', value: 0x08000200, size: 150, info: 0x12, shndx: 5 },
    ]

    const buf = new ArrayBuffer(2048)
    writeElf32LE(new DataView(buf), new Uint8Array(buf), {
      machine: 40,
      sections,
      symbols,
    })

    const result = analyzeMemory(buf)
    expect(result.arch).toBe('ARM Cortex-M')

    expect(result.topFunctions.length).toBe(2)
    expect(result.topFunctions[0].name).toBe('Sensor::read()')
    expect(result.topFunctions[0].size).toBe(200)
    expect(result.topFunctions[1].name).toBe('main')
    expect(result.topFunctions[1].size).toBe(150)

    expect(result.topVariables.length).toBe(2)
    expect(result.topVariables[0].name).toBe('configData')
    expect(result.topVariables[0].size).toBe(64)
    expect(result.topVariables[0].region).toBe('SRAM')
    expect(result.topVariables[1].name).toBe('sensorValue')
    expect(result.topVariables[1].size).toBe(32)
    expect(result.topVariables[1].region).toBe('SRAM')
  })

  it('d) warns on ET_REL relocatable objects', () => {
    const sections = [
      { name: '.text', type: 1, flags: 0x6, addr: 0x1000, size: 256 },
      { name: '.bss', type: 8, flags: 0x3, addr: 0x20000000, size: 64 },
    ]

    const buf = new ArrayBuffer(2048)
    writeElf32LE(new DataView(buf), new Uint8Array(buf), {
      machine: 40,
      e_type: 1,
      sections,
    })

    const result = analyzeMemory(buf)
    expect(result.warnings.some((w) => w.includes('Relocatable object'))).toBe(true)
    expect(result.totals.flashBytes).toBe(256)
    expect(result.totals.ramBytes).toBe(64)
  })
})
