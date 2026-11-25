import { describe, it, expect } from 'vitest'
import { createSerialByteTransport, SerialTimeoutError } from '../byteTransport'
import { flashImage } from '../stm32'
import { sendXmodem, crc16Xmodem } from '../xmodem'

type Reply = (chunk: number[]) => void

/**
 * A fake SerialPort backed by real web streams. `onWrite` sees every write from the host
 * and replies via `reply`, in whatever chunking it chooses (like a real USB-serial adapter
 * that batches bytes). `push` lets the device send bytes unprompted.
 */
function fakePort(onWrite: (bytes: Uint8Array, reply: Reply) => void) {
  let controller!: ReadableStreamDefaultController<Uint8Array>
  const readable = new ReadableStream<Uint8Array>({ start: (c) => { controller = c } })
  const reply: Reply = (chunk) => setTimeout(() => controller.enqueue(new Uint8Array(chunk)), 1)
  const writable = new WritableStream<Uint8Array>({ write: (bytes) => onWrite(bytes, reply) })
  return { port: { readable, writable } as unknown as SerialPort, push: reply }
}

describe('createSerialByteTransport', () => {
  it('keeps bytes that arrive together instead of dropping them', async () => {
    const { port } = fakePort((_b, reply) => reply([1, 2, 3, 4, 5]))
    const t = createSerialByteTransport(port)
    await t.write(new Uint8Array([0]))
    expect(Array.from(await t.read(1, 500))).toEqual([1])
    expect(Array.from(await t.read(3, 500))).toEqual([2, 3, 4])
    expect(Array.from(await t.read(1, 500))).toEqual([5])
    await t.close()
  })

  it('throws on timeout when the device stays silent', async () => {
    const { port } = fakePort(() => {})
    const t = createSerialByteTransport(port)
    const started = Date.now()
    await expect(t.read(1, 80)).rejects.toBeInstanceOf(SerialTimeoutError)
    expect(Date.now() - started).toBeLessThan(1000)
    await t.close()
  })

  it('drain discards pending bytes', async () => {
    const { port, push } = fakePort(() => {})
    const t = createSerialByteTransport(port)
    push([0x43]); push([0x43, 0x43])
    await new Promise((r) => setTimeout(r, 20))
    expect(await t.drain(30)).toBe(3)
    await expect(t.read(1, 50)).rejects.toBeInstanceOf(SerialTimeoutError)
    await t.close()
  })
})

describe('STM32 flash through the real transport (batched replies)', () => {
  it('erases, writes, verifies and runs a 301-byte image on a simulated AN3155 bootloader', async () => {
    const ACK = 0x79
    const flash = new Map<number, number>()
    let state = 'cmd'
    let addr = 0
    let goAddr = -1
    let wLen = -1
    const rx: number[] = []

    const { port } = fakePort((bytes, reply) => {
      rx.push(...bytes)
      for (;;) {
        if (state === 'cmd') {
          if (rx[0] === 0x7f) { rx.shift(); reply([ACK]); continue }
          if (rx.length < 2) return
          const [c, nc] = rx.splice(0, 2)
          expect(nc).toBe(c ^ 0xff)
          // Multi-byte replies are delivered as ONE chunk (this broke the original reader).
          // GET: N = 7 -> version + 7 command codes follow
          if (c === 0x00) reply([ACK, 7, 0x31, 0x00, 0x01, 0x02, 0x11, 0x21, 0x31, 0x44, ACK])
          else if (c === 0x02) reply([ACK, 1, 0x04, 0x13, ACK])
          else if (c === 0x44) { reply([ACK]); state = 'erase' }
          else if (c === 0x31) { reply([ACK]); state = 'waddr' }
          else if (c === 0x11) { reply([ACK]); state = 'raddr' }
          else if (c === 0x21) { reply([ACK]); state = 'gaddr' }
          else throw new Error('unexpected command 0x' + c.toString(16))
          continue
        }
        if (state === 'erase') {
          if (rx.length < 3) return
          expect(rx.splice(0, 3)).toEqual([0xff, 0xff, 0x00]) // global mass erase
          flash.clear(); reply([ACK]); state = 'cmd'; continue
        }
        if (state === 'waddr' || state === 'raddr' || state === 'gaddr') {
          if (rx.length < 5) return
          const a = rx.splice(0, 5)
          expect(a[4]).toBe(a[0] ^ a[1] ^ a[2] ^ a[3])
          addr = ((a[0] << 24) | (a[1] << 16) | (a[2] << 8) | a[3]) >>> 0
          reply([ACK])
          if (state === 'gaddr') goAddr = addr
          state = state === 'waddr' ? 'wdata' : state === 'raddr' ? 'rlen' : 'cmd'
          continue
        }
        if (state === 'wdata') {
          if (wLen < 0) { if (!rx.length) return; wLen = rx[0] + 1 }
          if (rx.length < wLen + 2) return
          const frame = rx.splice(0, wLen + 2) // N-1, data..., checksum
          const data = frame.slice(1, -1)
          expect(data.length % 4).toBe(0)
          expect(data.length).toBeLessThanOrEqual(256)
          expect(frame[frame.length - 1]).toBe(frame.slice(0, -1).reduce((x, y) => x ^ y, 0))
          data.forEach((b, i) => flash.set(addr + i, b))
          wLen = -1
          reply([ACK]); state = 'cmd'; continue
        }
        if (state === 'rlen') {
          if (rx.length < 2) return
          const [n, chk] = rx.splice(0, 2)
          expect(chk).toBe(n ^ 0xff)
          const out = [ACK]
          for (let i = 0; i <= n; i++) out.push(flash.get(addr + i) ?? 0xff)
          reply(out); state = 'cmd'; continue
        }
        return
      }
    })

    const image = new Uint8Array(301).map((_, i) => (i * 7) & 0xff)
    const t = createSerialByteTransport(port)
    const progress: number[] = []
    const res = await flashImage(t, image, 0x08000000, {
      eraseAll: true, verify: true, runAfter: true,
      onProgress: (_phase, done) => progress.push(done),
    })
    await t.close()

    expect(res.verified).toBe(true)
    for (let i = 0; i < 301; i++) expect(flash.get(0x08000000 + i)).toBe(image[i])
    // last chunk is 45 bytes -> padded to 48 with 0xFF
    expect([301, 302, 303].map((i) => flash.get(0x08000000 + i))).toEqual([0xff, 0xff, 0xff])
    expect(goAddr).toBe(0x08000000)
    expect(progress[progress.length - 1]).toBe(301)
  })

  it('fails with a clear error instead of hanging when the chip never answers sync', async () => {
    const { port } = fakePort(() => {})
    const t = createSerialByteTransport(port)
    await expect(flashImage(t, new Uint8Array(4), 0x08000000, {})).rejects.toThrow(/bootloader mode/)
    await t.close()
  })
})

describe('XMODEM through the real transport', () => {
  function receiver(startByte: number, repeats: number) {
    const packets: number[][] = []
    let eot = false
    const fp = fakePort((bytes, reply) => {
      if (bytes.length === 1 && bytes[0] === 0x04) { eot = true; return reply([0x06]) }
      packets.push(Array.from(bytes))
      reply([0x06])
    })
    // receiver repeats its start byte while waiting, like real bootloaders
    for (let i = 0; i < repeats; i++) fp.push([startByte])
    return { ...fp, packets, isDone: () => eot }
  }

  it('CRC mode with 1K blocks; extra repeated C bytes are not mistaken for ACKs', async () => {
    const r = receiver(0x43, 4)
    const t = createSerialByteTransport(r.port)
    const data = new Uint8Array(1500).map((_, i) => i & 0xff)
    const progress: number[] = []
    await sendXmodem(t, data, 1024, (sent) => progress.push(sent))
    await t.close()

    expect(r.packets.length).toBe(2)
    const [p1, p2] = r.packets
    expect(p1.length).toBe(3 + 1024 + 2)
    expect(p1.slice(0, 3)).toEqual([0x02, 1, 254])
    expect(p2.slice(0, 3)).toEqual([0x02, 2, 253])
    const payload2 = p2.slice(3, 3 + 1024)
    expect(payload2.slice(1500 - 1024)).toEqual(new Array(1024 - (1500 - 1024)).fill(0x1a))
    const crc = crc16Xmodem(new Uint8Array(payload2))
    expect(p2.slice(-2)).toEqual([crc >> 8, crc & 0xff])
    expect(r.isDone()).toBe(true)
    expect(progress[progress.length - 1]).toBe(1500)
  })

  it('falls back to 128-byte SOH blocks with a 1-byte checksum when the receiver sends NAK', async () => {
    const r = receiver(0x15, 3)
    const t = createSerialByteTransport(r.port)
    const data = new Uint8Array(200).fill(0x41)
    await sendXmodem(t, data, 1024)
    await t.close()

    expect(r.packets.length).toBe(2)
    for (const p of r.packets) {
      expect(p[0]).toBe(0x01)
      expect(p.length).toBe(3 + 128 + 1)
      const sum = p.slice(3, 131).reduce((a, b) => a + b, 0) & 0xff
      expect(p[131]).toBe(sum)
    }
  })
})
