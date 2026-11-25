import { describe, it, expect } from 'vitest'
import { crc16Xmodem, sendXmodem, type ByteTransport } from '../xmodem'

describe('crc16Xmodem', () => {
  it('CRC-16 of ASCII "123456789" equals 0x31C3', () => {
    const data = new TextEncoder().encode('123456789')
    expect(crc16Xmodem(data)).toBe(0x31c3)
  })
})

describe('sendXmodem', () => {
  it('sends a single block with correct framing', async () => {
    const written: Uint8Array[] = []
    let readCount = 0
    const transport: ByteTransport = {
      write: async (bytes) => { written.push(new Uint8Array(bytes)) },
      read: async (_n: number, _timeoutMs: number) => {
        readCount++
        if (readCount === 1) return new Uint8Array([0x43]) // 'C' for CRC mode
        return new Uint8Array([0x06]) // ACK for everything else
      },
    }

    // Pad to exactly 128 bytes for simplicity
    const payload = new Uint8Array(128)
    payload.fill(0x1a)
    await sendXmodem(transport, payload, 128)

    // First write after start should be the block
    const block = written[0]
    expect(block[0]).toBe(0x01) // SOH
    expect(block.length).toBe(3 + 128 + 2) // header + data + CRC, no stray bytes
    expect(block[1]).toBe(0x01) // block number
    expect(block[2]).toBe(0xfe) // 255 - block number
    // data starts at index 3
    for (let i = 3; i < 3 + 128; i++) {
      expect(block[i]).toBe(0x1a)
    }
    // CRC bytes at end
    const crc = crc16Xmodem(payload)
    expect(block[block.length - 2]).toBe((crc >> 8) & 0xff)
    expect(block[block.length - 1]).toBe(crc & 0xff)

    // EOT
    const eot = written[written.length - 1]
    expect(eot[0]).toBe(0x04)
  })

  it('retries on NAK then succeeds', async () => {
    let readCount = 0
    const written: Uint8Array[] = []
    const transport: ByteTransport = {
      write: async (bytes) => { written.push(new Uint8Array(bytes)) },
      read: async (_n: number, _timeoutMs: number) => {
        readCount++
        if (readCount === 1) return new Uint8Array([0x43]) // 'C'
        if (readCount === 2) return new Uint8Array([0x15]) // NAK on first block response
        return new Uint8Array([0x06]) // ACK
      },
    }

    const payload = new Uint8Array(128)
    payload.fill(0x41) // 'A'
    await sendXmodem(transport, payload, 128)

    // Should have written block twice
    expect(written.filter((w) => w[0] === 0x01).length).toBe(2)
  })
})
