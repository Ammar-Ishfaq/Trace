import { useState, useRef, useCallback } from 'react'

interface SerialState {
  isConnected: boolean
  port: SerialPort | null
  error: string | null
}

export function useSerial(
  onData: (data: string) => void
) {
  const [state, setState] = useState<SerialState>({
    isConnected: false,
    port: null,
    error: null,
  })
  const readerRef = useRef<ReadableStreamDefaultReader | null>(null)
  const readLoopRef = useRef<boolean>(false)

  const connect = useCallback(async (options: SerialOptions = { baudRate: 115200 }) => {
    try {
      if (!('serial' in navigator)) {
        throw new Error('WebSerial API not supported in this browser. Use Chrome/Edge.')
      }

      const port = await (navigator as any).serial.requestPort()
      await port.open(options)

      setState({ isConnected: true, port, error: null })

      const textDecoder = new TextDecoderStream()
      port.readable.pipeTo(textDecoder.writable).catch(() => {})
      const reader = textDecoder.readable.getReader()
      readerRef.current = reader
      readLoopRef.current = true

      while (readLoopRef.current) {
        try {
          const { value, done } = await reader.read()
          if (done) break
          if (value) onData(value)
        } catch (e) {
          break
        }
      }
    } catch (err: any) {
      setState((s) => ({ ...s, error: err.message }))
    }
  }, [onData])

  const disconnect = useCallback(async () => {
    readLoopRef.current = false
    if (readerRef.current) {
      await readerRef.current.cancel()
      readerRef.current = null
    }
    if (state.port) {
      await state.port.close()
    }
    setState({ isConnected: false, port: null, error: null })
  }, [state.port])

  const send = useCallback(async (data: string) => {
    if (!state.port || !state.port.writable) return
    const writer = state.port.writable.getWriter()
    const encoder = new TextEncoder()
    await writer.write(encoder.encode(data))
    writer.releaseLock()
  }, [state.port])

  return { ...state, connect, disconnect, send }
}
