import { create } from 'zustand'
import { useLogStore } from './logStore'

interface SerialState {
  port: SerialPort | null
  isConnected: boolean
  baudRate: number
  error: string | null
  busy: string | null
}

type LineCallback = (line: string) => void

interface SerialActions {
  connect: (baudRate: number) => Promise<void>
  disconnect: () => Promise<void>
  send: (text: string) => Promise<void>
  subscribeLines: (cb: LineCallback) => () => void
  acquireExclusive: (label: string) => Promise<SerialPort>
  releaseExclusive: () => Promise<void>
}

const subscribers = new Set<LineCallback>()
let readLoopRunning = false
let readerRef: ReadableStreamDefaultReader<Uint8Array> | null = null
let readLoopDone: Promise<void> | null = null
let textBuffer = ''
let prevConnected = false
let prevBaudRate = 115200

function addRxLog(data: string) {
  const addLog = useLogStore.getState().addLog
  addLog({
    timestamp: new Date().toISOString(),
    data,
    direction: 'rx',
    port: 'WebSerial',
  })
}

function emitLines(text: string) {
  textBuffer += text
  const parts = textBuffer.split('\n')
  textBuffer = parts.pop() ?? ''
  for (const part of parts) {
    const line = part.replace(/\r$/, '')
    for (const cb of subscribers) {
      try { cb(line) } catch {}
    }
  }
}

function startReadLoop(port: SerialPort) {
  if (!port.readable) return
  const decoder = new TextDecoder()
  const reader = port.readable.getReader()
  readerRef = reader
  readLoopRunning = true
  textBuffer = ''
  readLoopDone = (async () => {
    try {
      while (readLoopRunning) {
        const { value, done } = await reader.read()
        if (done) break
        if (value) {
          const text = decoder.decode(value, { stream: true })
          addRxLog(text)
          emitLines(text)
        }
      }
    } catch (err: any) {
      // Device unplugged or port error while we still wanted to read
      if (readLoopRunning) {
        useSerialStore.setState({ isConnected: false, error: err?.message ?? 'Serial read failed' })
      }
    } finally {
      // Must release the lock, otherwise port.close() fails and the port stays open
      reader.releaseLock()
      if (readerRef === reader) readerRef = null
    }
  })()
}

/** Stops reading and waits until the stream lock is released, so the port can be closed. */
async function stopReadLoop() {
  readLoopRunning = false
  const reader = readerRef
  if (reader) {
    try { await reader.cancel() } catch {}
  }
  if (readLoopDone) {
    await readLoopDone
    readLoopDone = null
  }
}

export const useSerialStore = create<SerialState & SerialActions>((set, get) => ({
  port: null,
  isConnected: false,
  baudRate: 115200,
  error: null,
  busy: null,

  connect: async (baudRate) => {
    try {
      if (!('serial' in navigator)) {
        throw new Error('WebSerial API not supported in this browser. Use Chrome/Edge.')
      }
      const port = await (navigator as any).serial.requestPort()
      await port.open({ baudRate })
      prevConnected = true
      prevBaudRate = baudRate
      set({ port, isConnected: true, baudRate, error: null })
      startReadLoop(port)
    } catch (err: any) {
      set({ error: err.message })
    }
  },

  disconnect: async () => {
    const { port } = get()
    await stopReadLoop()
    if (port) {
      try { await port.close() } catch {}
    }
    prevConnected = false
    set({ port: null, isConnected: false, error: null })
  },

  send: async (text) => {
    const { port, isConnected } = get()
    if (!port || !isConnected || !port.writable) return
    const writer = port.writable.getWriter()
    const encoder = new TextEncoder()
    await writer.write(encoder.encode(text))
    writer.releaseLock()
    const addLog = useLogStore.getState().addLog
    addLog({
      timestamp: new Date().toISOString(),
      data: text,
      direction: 'tx',
      port: 'WebSerial',
    })
  },

  subscribeLines: (cb) => {
    subscribers.add(cb)
    return () => { subscribers.delete(cb) }
  },

  acquireExclusive: async (label) => {
    const { port, isConnected } = get()
    if (port && isConnected) {
      await stopReadLoop()
      await port.close() // fail loudly: a flasher cannot use a port we failed to close
      set({ isConnected: false, busy: label })
      return port
    }
    if (!port) {
      if (!('serial' in navigator)) {
        throw new Error('WebSerial API not supported in this browser. Use Chrome/Edge.')
      }
      const newPort = await (navigator as any).serial.requestPort()
      set({ busy: label })
      return newPort
    }
    set({ busy: label })
    return port
  },

  releaseExclusive: async () => {
    const { port, busy } = get()
    if (!busy) return
    set({ busy: null })
    if (prevConnected && port) {
      try {
        await port.open({ baudRate: prevBaudRate })
        set({ isConnected: true })
        startReadLoop(port)
      } catch (err: any) {
        set({ error: err.message, isConnected: false })
      }
    }
  },
}))
