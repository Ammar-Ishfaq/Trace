import { describe, it, expect, beforeEach } from 'vitest'
import { useSerialStore } from '../../store/serialStore'

/** Fake WebSerial port: like the real one, close() fails while the readable stream is locked. */
function fakeSerialPort() {
  let controller!: ReadableStreamDefaultController<Uint8Array>
  const port: any = {
    isOpen: false,
    opens: 0,
    readable: null as ReadableStream<Uint8Array> | null,
    writable: null as WritableStream<Uint8Array> | null,
    async open() {
      if (port.isOpen) throw new Error('The port is already open.')
      port.isOpen = true
      port.opens++
      port.readable = new ReadableStream<Uint8Array>({ start: (c) => { controller = c } })
      port.writable = new WritableStream<Uint8Array>()
    },
    async close() {
      if (port.readable?.locked) throw new Error('Cannot close: readable stream is locked')
      port.isOpen = false
      port.readable = null
      port.writable = null
    },
    emit(text: string) { controller.enqueue(new TextEncoder().encode(text)) },
  }
  return port
}

describe('serialStore port handoff', () => {
  let port: any
  beforeEach(async () => {
    port = fakeSerialPort()
    ;(globalThis as any).navigator = { serial: { requestPort: async () => port } }
    await useSerialStore.getState().connect(115200)
  })

  it('delivers complete lines to subscribers', async () => {
    const lines: string[] = []
    const unsub = useSerialStore.getState().subscribeLines((l) => lines.push(l))
    port.emit('@trace cpu=1')
    port.emit('2.5\r\nnext')
    await new Promise((r) => setTimeout(r, 10))
    expect(lines).toEqual(['@trace cpu=12.5'])
    unsub()
    await useSerialStore.getState().disconnect()
  })

  it('really closes the port for a flasher, then reopens and resumes reading', async () => {
    const s = useSerialStore.getState()
    const handed = await s.acquireExclusive('Flashing')
    expect(handed).toBe(port)
    expect(port.isOpen).toBe(false) // closed, so esptool-js / STM32 code can open it
    expect(useSerialStore.getState().busy).toBe('Flashing')

    await port.open() // flasher uses the port...
    await port.close() // ...and closes it when done

    await useSerialStore.getState().releaseExclusive()
    expect(port.isOpen).toBe(true)
    expect(useSerialStore.getState().isConnected).toBe(true)
    expect(useSerialStore.getState().busy).toBe(null)

    const lines: string[] = []
    const unsub = useSerialStore.getState().subscribeLines((l) => lines.push(l))
    port.emit('back\n')
    await new Promise((r) => setTimeout(r, 10))
    expect(lines).toEqual(['back'])
    unsub()
  })

  it('disconnect actually closes the port', async () => {
    await useSerialStore.getState().disconnect()
    expect(port.isOpen).toBe(false)
  })
})
