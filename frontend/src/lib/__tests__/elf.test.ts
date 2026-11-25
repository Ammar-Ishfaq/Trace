import { describe, it, expect } from 'vitest'
import { parseElf, lookup, demangle } from '../elf'

function buildElf32Arm(): ArrayBuffer {
  // ELF32 little-endian ARM with:
  // - 3 sections: .shstrtab, .symtab, .strtab
  // - 2 FUNC symbols: main (addr 0x1000), _start (addr 0x1005 with Thumb bit)
  const shSize = 40
  const symSize = 16
  const shnum = 4 // null + .shstrtab + .symtab + .strtab
  const strTab = '\x00main\x00_start\x00'
  const shStrTab = '\x00.shstrtab\x00.symtab\x00.strtab\x00'
  const numSyms = 3 // null + main + _start

  const symDataOff = 52
  const strDataOff = symDataOff + numSyms * symSize
  const shstrDataOff = strDataOff + strTab.length
  const shOff = shstrDataOff + shStrTab.length
  const totalSize = shOff + shnum * shSize

  const buf = new ArrayBuffer(totalSize)
  const u8 = new Uint8Array(buf)
  const dv = new DataView(buf)

  // ELF header (52 bytes)
  u8[0] = 0x7f; u8[1] = 0x45; u8[2] = 0x4c; u8[3] = 0x46
  u8[4] = 1 // 32-bit
  u8[5] = 1 // little-endian
  u8[6] = 1 // ELF version
  u8[7] = 0 // OS/ABI
  dv.setUint16(16, 2, true) // e_type = EXEC
  dv.setUint16(18, 40, true) // e_machine = ARM
  dv.setUint32(20, 1, true) // e_version
  dv.setUint32(24, 0x1000, true) // e_entry
  dv.setUint32(28, 0, true) // e_phoff
  dv.setUint32(32, shOff, true) // e_shoff
  dv.setUint32(36, 0, true) // e_flags
  dv.setUint16(40, 52, true) // e_ehsize
  dv.setUint16(42, 32, true) // e_phentsize
  dv.setUint16(44, 0, true) // e_phnum
  dv.setUint16(46, shSize, true) // e_shentsize
  dv.setUint16(48, shnum, true) // e_shnum
  dv.setUint16(50, 1, true) // e_shstrndx = .shstrtab

  // Symbol table entries at symDataOff
  let off = symDataOff
  // null symbol
  dv.setUint32(off, 0, true)
  dv.setUint32(off + 4, 0, true)
  dv.setUint32(off + 8, 0, true)
  u8[off + 12] = 0
  u8[off + 13] = 0
  dv.setUint16(off + 14, 0, true)
  off += symSize

  // main symbol (st_name = 1)
  dv.setUint32(off, 1, true)
  dv.setUint32(off + 4, 0x1000, true)
  dv.setUint32(off + 8, 0x20, true)
  u8[off + 12] = 0x12
  u8[off + 13] = 0
  dv.setUint16(off + 14, 1, true)
  off += symSize

  // _start symbol (st_name = 6)
  dv.setUint32(off, 6, true)
  dv.setUint32(off + 4, 0x1005, true)
  dv.setUint32(off + 8, 0x10, true)
  u8[off + 12] = 0x12
  u8[off + 13] = 0
  dv.setUint16(off + 14, 1, true)
  off += symSize

  // String table
  for (let i = 0; i < strTab.length; i++) u8[strDataOff + i] = strTab.charCodeAt(i)

  // Section header string table
  for (let i = 0; i < shStrTab.length; i++) u8[shstrDataOff + i] = shStrTab.charCodeAt(i)

  // Section headers
  off = shOff
  // 0: null
  dv.setUint32(off, 0, true)
  dv.setUint32(off + 4, 0, true)
  off += shSize

  // 1: .shstrtab
  dv.setUint32(off, 1, true)
  dv.setUint32(off + 4, 3, true) // STRTAB
  dv.setUint32(off + 8, 0, true)
  dv.setUint32(off + 12, 0, true)
  dv.setUint32(off + 16, shstrDataOff, true)
  dv.setUint32(off + 20, shStrTab.length, true)
  dv.setUint32(off + 24, 0, true)
  dv.setUint32(off + 28, 0, true)
  dv.setUint32(off + 32, 1, true)
  dv.setUint32(off + 36, 0, true)
  off += shSize

  // 2: .symtab
  dv.setUint32(off, 11, true)
  dv.setUint32(off + 4, 2, true) // SYMTAB
  dv.setUint32(off + 8, 0, true)
  dv.setUint32(off + 12, 0, true)
  dv.setUint32(off + 16, symDataOff, true)
  dv.setUint32(off + 20, numSyms * symSize, true)
  dv.setUint32(off + 24, 3, true) // sh_link = .strtab
  dv.setUint32(off + 28, 1, true)
  dv.setUint32(off + 32, 1, true)
  dv.setUint32(off + 36, symSize, true)
  off += shSize

  // 3: .strtab
  dv.setUint32(off, 19, true)
  dv.setUint32(off + 4, 3, true) // STRTAB
  dv.setUint32(off + 8, 0, true)
  dv.setUint32(off + 12, 0, true)
  dv.setUint32(off + 16, strDataOff, true)
  dv.setUint32(off + 20, strTab.length, true)
  dv.setUint32(off + 24, 0, true)
  dv.setUint32(off + 28, 0, true)
  dv.setUint32(off + 32, 1, true)
  dv.setUint32(off + 36, 0, true)

  return buf
}

describe('parseElf', () => {
  it('parses a synthetic ELF32 ARM buffer', () => {
    const buf = buildElf32Arm()
    const result = parseElf(buf)
    expect(result.machine).toBe('ARM')
    expect(result.symbols.length).toBe(2)
    expect(result.symbols[0].name).toBe('main')
    expect(result.symbols[0].address).toBe(0x1000)
    expect(result.symbols[0].size).toBe(0x20)
    expect(result.symbols[1].name).toBe('_start')
    expect(result.symbols[1].address).toBe(0x1004) // Thumb bit cleared
    expect(result.symbols[1].size).toBe(0x10)
  })

  it('throws for non-ELF', () => {
    expect(() => parseElf(new Uint8Array([1, 2, 3]).buffer)).toThrow('not an ELF file')
  })
})

describe('lookup', () => {
  it('finds symbol and offset', () => {
    const symbols = [
      { name: 'main', address: 0x1000, size: 0x20 },
      { name: 'foo', address: 0x2000, size: 0x10 },
    ]
    expect(lookup(symbols, 0x1005)).toEqual({ name: 'main', offset: 5 })
    expect(lookup(symbols, 0x2008)).toEqual({ name: 'foo', offset: 8 })
  })

  it('returns null for address outside symbol size', () => {
    const symbols = [{ name: 'main', address: 0x1000, size: 0x20 }]
    expect(lookup(symbols, 0x3000)).toBeNull()
  })
})

describe('demangle', () => {
  it('handles common C++ names and leaves others untouched', () => {
    expect(demangle('_Z18trigger_test_crashv')).toBe('trigger_test_crash()')
    expect(demangle('_ZN6Sensor4readEv')).toBe('Sensor::read()')
    expect(demangle('_ZNK6Sensor4readEv')).toBe('Sensor::read()')
    expect(demangle('_ZN7MyClassC2Ev')).toBe('MyClass::MyClass()')
    expect(demangle('_ZN7MyClassD2Ev')).toBe('MyClass::~MyClass()')
    expect(demangle('spi_transfer')).toBe('spi_transfer')
    expect(demangle('_ZL10big_buffer')).toBe('big_buffer') // static variable
    expect(demangle('_ZN6Sensor5countE')).toBe('Sensor::count') // static member variable
    expect(demangle('_ZL8wvfState')).toBe('wvfState')
    expect(demangle('_ZTV14HardwareSerial')).toBe('vtable for HardwareSerial')
    expect(demangle('_ZTVN3foo3BarE')).toBe('vtable for foo::Bar')
    expect(demangle('_ZStlsRSo')).toBe('_ZStlsRSo') // not understood -> unchanged
  })
})
