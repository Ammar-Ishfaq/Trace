import type { ByteTransport } from './stm32'

export class SerialTimeoutError extends Error {
  constructor(n: number, got: number, timeoutMs: number) {
    super(`Timed out after ${timeoutMs} ms waiting for ${n} byte(s) (got ${got})`)
    this.name = 'SerialTimeoutError'
  }
}

/**
 * Wraps an already-open SerialPort as a ByteTransport for binary protocols
 * (STM32 bootloader, XMODEM).
 *
 * A single background pump reads from the port into a buffer, so:
 * - bytes that arrive together are never dropped (read(n) takes only n, the rest stays buffered)
 * - read() honours its timeout even when the device sends nothing
 */
export function createSerialByteTransport(port: SerialPort): ByteTransport & {
  drain(quietMs: number): Promise<number>
  close(): Promise<void>
} {
  const writer = port.writable!.getWriter()
  const reader = port.readable!.getReader()
  let buffer: number[] = []
  let closed = false
  let pumpError: Error | null = null
  let notify: (() => void) | null = null

  const wake = () => {
    const n = notify
    notify = null
    n?.()
  }

  const pump = (async () => {
    try {
      while (!closed) {
        const { value, done } = await reader.read()
        if (done) break
        if (value) {
          for (let i = 0; i < value.length; i++) buffer.push(value[i])
          wake()
        }
      }
    } catch (e: any) {
      if (!closed) pumpError = e instanceof Error ? e : new Error(String(e))
    } finally {
      wake()
    }
  })()

  /** Resolves when new data arrives or the pump stops, or after ms. */
  const waitForData = (ms: number) =>
    new Promise<void>((resolve) => {
      const t = setTimeout(() => {
        if (notify === done) notify = null
        resolve()
      }, ms)
      const done = () => {
        clearTimeout(t)
        resolve()
      }
      notify = done
    })

  return {
    async write(bytes: Uint8Array) {
      await writer.write(bytes)
    },

    async read(n: number, timeoutMs: number) {
      const deadline = Date.now() + timeoutMs
      while (buffer.length < n) {
        if (pumpError) throw pumpError
        const remaining = deadline - Date.now()
        if (remaining <= 0) throw new SerialTimeoutError(n, buffer.length, timeoutMs)
        await waitForData(remaining)
      }
      return new Uint8Array(buffer.splice(0, n))
    },

    /** Discards incoming bytes until the line has been quiet for quietMs. Returns bytes discarded. */
    async drain(quietMs: number) {
      let discarded = buffer.length
      buffer = []
      for (;;) {
        await waitForData(quietMs)
        if (buffer.length === 0) return discarded
        discarded += buffer.length
        buffer = []
      }
    },

    async close() {
      closed = true
      try { await reader.cancel() } catch {}
      await pump
      reader.releaseLock()
      writer.releaseLock()
    },
  }
}
