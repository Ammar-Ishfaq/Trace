import { describe, it, expect } from 'vitest'
import { flashImage, type ByteTransport } from '../stm32'

describe('stm32 protocol', () => {
  it('sync + GET + write of a 300-byte image against a fake transport', async () => {
    const commands: number[] = []
    const writes: Uint8Array[] = []

    // Pre-built response queue; each read() pops one entry
    const responses: Uint8Array[] = []
    const queue = (bytes: Uint8Array) => responses.push(bytes)

    const transport: ByteTransport = {
      write: async (bytes) => {
        writes.push(new Uint8Array(bytes))
        if (bytes.length === 1 && bytes[0] === 0x7f) {
          commands.push(0x7f)
          queue(new Uint8Array([0x79]))
        } else if (bytes.length === 2 && bytes[0] === 0x00) {
          commands.push(0x00)
          queue(new Uint8Array([0x79])) // ACK command
          queue(new Uint8Array([0x08])) // N = 8
          queue(new Uint8Array([0x08, 0x00, 0x01, 0x02, 0x11, 0x21, 0x31, 0x43, 0x44, 0x79])) // payload + ACK
          queue(new Uint8Array([0x79])) // final ACK
        } else if (bytes.length === 2 && bytes[0] === 0x02) {
          commands.push(0x02)
          queue(new Uint8Array([0x79]))
          queue(new Uint8Array([0x01]))
          queue(new Uint8Array([0x04, 0x12, 0x79]))
          queue(new Uint8Array([0x79]))
        } else if (bytes.length === 2 && bytes[0] === 0x43) {
          commands.push(0x43)
          queue(new Uint8Array([0x79]))
          queue(new Uint8Array([0x79]))
        } else if (bytes.length === 2 && bytes[0] === 0x44) {
          commands.push(0x44)
          queue(new Uint8Array([0x79]))
          queue(new Uint8Array([0x79]))
        } else if (bytes.length === 2 && bytes[0] === 0x31) {
          commands.push(0x31)
          queue(new Uint8Array([0x79])) // ACK command
          queue(new Uint8Array([0x79])) // ACK addr
          queue(new Uint8Array([0x79])) // ACK data
        } else if (bytes.length === 2 && bytes[0] === 0x11) {
          commands.push(0x11)
          queue(new Uint8Array([0x79]))
          queue(new Uint8Array([0x79]))
          queue(new Uint8Array([0x79]))
          // read memory data: 300 bytes total, split into 256 + 44
          queue(new Uint8Array(256).fill(0xab))
        } else if (bytes.length === 2 && bytes[0] === 0x21) {
          commands.push(0x21)
          queue(new Uint8Array([0x79]))
          queue(new Uint8Array([0x79]))
        }
      },
      read: async (n: number, _timeoutMs: number) => {
        const resp = responses.shift()
        if (!resp) throw new Error('No response queued')
        // Return exactly n bytes (truncate or pad)
        const out = new Uint8Array(n)
        for (let i = 0; i < Math.min(n, resp.length); i++) out[i] = resp[i]
        return out
      },
    }

    const image = new Uint8Array(300)
    image.fill(0xab)

    const result = await flashImage(transport, image, 0x08000000, {
      eraseAll: true,
      verify: true,
      runAfter: true,
    })

    expect(result.written).toBe(300)
    expect(result.verified).toBe(true)

    // Assert exact command bytes for sync, GET, erase, write, read, go
    expect(commands).toContain(0x7f)
    expect(commands).toContain(0x00)
    expect(commands).toContain(0x44)
    expect(commands).toContain(0x31)
    expect(commands).toContain(0x11)
    expect(commands).toContain(0x21)

    // Find the write-memory command sequence and inspect address+checksum
    const writeCmdIdx = writes.findIndex((w) => w.length === 2 && w[0] === 0x31)
    expect(writeCmdIdx).toBeGreaterThan(-1)

    // Next write after 0x31 0xCE should be address bytes
    const addrPacket = writes[writeCmdIdx + 1]
    expect(addrPacket.length).toBe(4)
    expect(addrPacket[0]).toBe(0x08)
    expect(addrPacket[1]).toBe(0x00)
    expect(addrPacket[2]).toBe(0x00)
    expect(addrPacket[3]).toBe(0x00)

    // Next write is address checksum
    const addrChecksumByte = writes[writeCmdIdx + 2]
    expect(addrChecksumByte.length).toBe(1)
    const addrChecksum = addrPacket[0] ^ addrPacket[1] ^ addrPacket[2] ^ addrPacket[3]
    expect(addrChecksumByte[0]).toBe(addrChecksum)

    // Next write should be length byte (N-1), data, checksum
    const dataPacket = writes[writeCmdIdx + 3]
    // First chunk is 256 bytes
    expect(dataPacket[0]).toBe(255) // N-1
    const dataChecksum = dataPacket[0] ^ Array.from(dataPacket.subarray(1)).reduce((a, b) => a ^ b, 0)
    expect(dataPacket[dataPacket.length - 1]).toBe(dataChecksum)

    // Second chunk is 44 bytes, padded to 48 (multiple of 4)
    const secondWriteIdx = writes.findIndex((w, i) => i > writeCmdIdx + 3 && w.length > 2 && w[0] === 0x31)
    if (secondWriteIdx > -1) {
      const secondDataPacket = writes[secondWriteIdx + 3]
      expect(secondDataPacket[0]).toBe(47) // 48-1
      // Check padding
      expect(secondDataPacket[secondDataPacket.length - 2]).toBe(0xff)
      expect(secondDataPacket[secondDataPacket.length - 3]).toBe(0xff)
      expect(secondDataPacket[secondDataPacket.length - 4]).toBe(0xff)
      expect(secondDataPacket[secondDataPacket.length - 5]).toBe(0xff)
    }
  })
})
