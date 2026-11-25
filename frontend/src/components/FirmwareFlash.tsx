import React, { useState, useRef, useCallback, useEffect } from 'react'
import { ESPLoader, Transport } from 'esptool-js'
import { useSerialStore } from '../store/serialStore'
import { useAppStore } from '../store/appStore'
import { addFirmware, updateDevice } from '../storage/db'
import { flashImage as flashStm32 } from '../lib/stm32'
import { sendXmodem } from '../lib/xmodem'
import { createSerialByteTransport } from '../lib/byteTransport'

interface FlashFile {
  id: number
  file: File | null
  offset: string
}

const PRESETS = {
  app: [{ offset: '0x10000' }],
  merged: [{ offset: '0x0' }],
  esp8266: [{ offset: '0x0' }],
  full: [
    { offset: '0x1000' },
    { offset: '0x8000' },
    { offset: '0x10000' },
  ],
}

export const FirmwareFlash: React.FC = () => {
  const [method, setMethod] = useState<'esp32' | 'stm32' | 'xmodem'>('esp32')
  const [files, setFiles] = useState<FlashFile[]>([{ id: 1, file: null, offset: '0x10000' }])
  const [baud, setBaud] = useState(460800)
  const [version, setVersion] = useState('')
  const [progress, setProgress] = useState(0)
  const [log, setLog] = useState('')
  const [running, setRunning] = useState(false)
  const [eraseAll, setEraseAll] = useState(false)
  const [stm32AutoBoot, setStm32AutoBoot] = useState(false)
  const [stm32StartAddr, setStm32StartAddr] = useState('0x08000000')
  const [stm32Verify, setStm32Verify] = useState(true)
  const [stm32Run, setStm32Run] = useState(true)
  const [xmodemBlockSize, setXmodemBlockSize] = useState<128 | 1024>(1024)
  const [xmodemCmd, setXmodemCmd] = useState('')

  // Each method has its own safe default baud rate
  useEffect(() => {
    setBaud(method === 'esp32' ? 460800 : 115200)
  }, [method])
  const logRef = useRef<HTMLPreElement>(null)

  const selectedDeviceId = useAppStore((s) => s.selectedDeviceId)
  const acquireExclusive = useSerialStore((s) => s.acquireExclusive)
  const releaseExclusive = useSerialStore((s) => s.releaseExclusive)

  const appendLog = useCallback((msg: string) => {
    setLog((prev) => prev + msg + '\n')
    setTimeout(() => {
      if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight
    }, 10)
  }, [])

  const handleAddFile = () => {
    setFiles((prev) => [...prev, { id: Date.now(), file: null, offset: '0x0' }])
  }

  const handleRemoveFile = (id: number) => {
    setFiles((prev) => prev.filter((f) => f.id !== id))
  }

  const updateFile = (id: number, patch: Partial<FlashFile>) => {
    setFiles((prev) => prev.map((f) => (f.id === id ? { ...f, ...patch } : f)))
  }

  const applyPreset = (key: keyof typeof PRESETS) => {
    const offsets = PRESETS[key]
    setFiles(offsets.map((o, i) => ({ id: i === 0 ? files[0]?.id ?? Date.now() : Date.now() + i, file: null, offset: o.offset })))
  }

  const validateHexOffset = (s: string): boolean => {
    return /^0x[0-9a-fA-F]+$/.test(s)
  }

  const doFlash = async () => {
    if (running) return
    setRunning(true)
    setProgress(0)
    setLog('')

    const label = method === 'esp32' ? 'Flashing ESP32' : method === 'stm32' ? 'Flashing STM32' : 'Flashing XMODEM'
    let port: SerialPort | null = null
    try {
      port = await acquireExclusive(label)
      if (method === 'esp32') {
        await flashEsp32(port)
      } else if (method === 'stm32') {
        await flashStm32Device(port)
      } else {
        await flashXmodemDevice(port)
      }
    } catch (err: any) {
      appendLog(`Error: ${err.message}`)
    } finally {
      await releaseExclusive()
      setRunning(false)
    }
  }

  const flashEsp32 = async (port: SerialPort) => {
    if (files.length === 0 || files.some((f) => !f.file || !validateHexOffset(f.offset))) {
      throw new Error('All files must have valid hex offsets')
    }

    for (const f of files) {
      const off = parseInt(f.offset, 16)
      if (off % 0x1000 !== 0) throw new Error(`Offset ${f.offset} must be 4 KiB aligned (multiple of 0x1000)`)
      if (f.file!.size === 0) throw new Error(`${f.file!.name} is empty`)
    }

    const terminal = {
      clean: () => {},
      writeLine: (data: string) => appendLog(data),
      write: (data: string) => appendLog(data),
    }

    // esptool-js opens the port itself (loader.main -> transport.connect at romBaudrate),
    // so the port must be handed over closed. It then switches to `baud` for the transfer.
    const transport = new Transport(port, true)
    try {
      const loader = new ESPLoader({ transport, baudrate: baud, romBaudrate: 115200, terminal })
      appendLog('Detecting chip...')
      const chipName = await loader.main()
      appendLog(`Detected: ${chipName}`)

      // ESP8266 images (Arduino / NodeMCU) are a single .bin flashed at 0x0.
      // Writing one at the ESP32 app offset 0x10000 leaves the board unbootable, so stop first.
      if (chipName.toUpperCase().includes('ESP8266') && !files.some((f) => parseInt(f.offset, 16) === 0)) {
        throw new Error(
          'ESP8266 detected: its firmware .bin must be flashed at 0x0, not ' +
            files.map((f) => f.offset).join(', ') + '. Click the "ESP8266 (0x0)" preset and try again. Nothing was written.'
        )
      }

      // Second-stage bootloader offset: ESP32 and ESP32-S2 use 0x1000, newer chips use 0x0
      const usesOffset0 = ['ESP32-S3', 'ESP32-C2', 'ESP32-C3', 'ESP32-C5', 'ESP32-C6', 'ESP32-C61', 'ESP32-H2', 'ESP32-P4']
        .some((n) => chipName.toUpperCase().includes(n))
      const hasBootAt1000 = files.some((f) => parseInt(f.offset, 16) === 0x1000)
      if (usesOffset0 && hasBootAt1000) {
        appendLog(`Warning: ${chipName} expects the bootloader at 0x0, not 0x1000`)
      }

      const fileArray = await Promise.all(
        files.map(async (f) => ({
          data: new Uint8Array(await f.file!.arrayBuffer()),
          address: parseInt(f.offset, 16),
        }))
      )

      appendLog(eraseAll ? 'Erasing entire flash, then writing...' : 'Writing flash...')
      await loader.writeFlash({
        fileArray,
        // 'keep' leaves the image header exactly as your build produced it
        flashMode: 'keep',
        flashFreq: 'keep',
        flashSize: 'keep',
        eraseAll,
        compress: true,
        reportProgress: (fileIndex, written, total) => {
          const perFile = 100 / fileArray.length
          setProgress(Math.round(fileIndex * perFile + (written / total) * perFile))
        },
      })

      appendLog('Hard reset...')
      await loader.after('hard_reset')
      appendLog('Done.')
    } finally {
      // Always close the port, even on failure, so it can be reused
      try { await transport.disconnect() } catch {}
    }

    await recordFirmware()
  }

  const flashStm32Device = async (port: SerialPort) => {
    const file = files[0]?.file
    if (!file) throw new Error('Select a .bin file')
    if (!stm32StartAddr.startsWith('0x')) throw new Error('Start address must be hex')
    const startAddr = parseInt(stm32StartAddr, 16)

    const buf = await file.arrayBuffer()
    const image = new Uint8Array(buf)

    await port.open({ baudRate: baud, dataBits: 8, parity: 'even', stopBits: 1 })

    if (stm32AutoBoot) {
      const p = port as any
      await p.setSignals({ dataTerminalReady: false, requestToSend: true })
      await new Promise((r) => setTimeout(r, 50))
      await p.setSignals({ dataTerminalReady: true, requestToSend: true })
      await new Promise((r) => setTimeout(r, 200))
      await p.setSignals({ dataTerminalReady: true, requestToSend: false })
      await new Promise((r) => setTimeout(r, 2000))
    }

    const byteTransport = createSerialByteTransport(port)

    try {
      appendLog('Syncing with bootloader...')
      const result = await flashStm32(byteTransport, image, startAddr, {
        eraseAll: true,
        verify: stm32Verify,
        runAfter: stm32Run,
        onLog: appendLog,
        // writing is the first 70% of the bar when verifying, 100% otherwise
        onProgress: (phase, done, total) => {
          const w = stm32Verify ? 70 : 100
          setProgress(Math.round(phase === 'write' ? (done / total) * w : w + (done / total) * (100 - w)))
        },
      })
      appendLog(`Written ${result.written} bytes. Verified: ${result.verified}`)
    } finally {
      await byteTransport.close()
      try { await port.close() } catch {}
    }

    await recordFirmware()
  }

  const flashXmodemDevice = async (port: SerialPort) => {
    const file = files[0]?.file
    if (!file) throw new Error('Select a file')

    const buf = await file.arrayBuffer()
    const image = new Uint8Array(buf)

    await port.open({ baudRate: baud })

    const byteTransport = createSerialByteTransport(port)

    try {
      if (xmodemCmd) {
        appendLog(`Sending command: ${xmodemCmd.trim()}`)
        const enc = new TextEncoder()
        await byteTransport.write(enc.encode(xmodemCmd.trim() + '\n'))
        await new Promise((r) => setTimeout(r, 1000))
      }

      appendLog('Starting XMODEM transfer...')
      await sendXmodem(byteTransport, image, xmodemBlockSize, (sent, total) =>
        setProgress(Math.round((sent / total) * 100))
      )
      appendLog('XMODEM complete.')
    } finally {
      await byteTransport.close()
      try { await port.close() } catch {}
    }

    await recordFirmware()
  }

  const recordFirmware = async () => {
    if (!version) return
    const file = files[0]?.file
    if (!file) return
    const data = new Uint8Array(await file.arrayBuffer())
    await addFirmware({
      deviceId: selectedDeviceId ?? 0,
      filename: file.name,
      data,
      version,
    })
    if (selectedDeviceId) {
      await updateDevice(selectedDeviceId, { firmwareVersion: version })
    }
  }

  return (
    <div className="card" style={{ flex: 1 }}>
      <div className="card-header">
        <div className="card-title">Firmware Flash</div>
      </div>

      <div className="flex flex-col" style={{ gap: 10 }}>
        <select className="select" value={method} onChange={(e) => setMethod(e.target.value as any)}>
          <option value="esp32">ESP32 / ESP8266 (esptool-js)</option>
          <option value="stm32">STM32 (AN3155)</option>
          <option value="xmodem">Generic XMODEM</option>
        </select>

        {method === 'esp32' && (
          <>
            <div className="flex flex-wrap" style={{ gap: 8 }}>
              <button className="btn btn-sm btn-secondary" onClick={() => applyPreset('app')}>App only (0x10000)</button>
              <button className="btn btn-sm btn-secondary" onClick={() => applyPreset('merged')}>Merged (0x0)</button>
              <button className="btn btn-sm btn-secondary" onClick={() => applyPreset('esp8266')}>ESP8266 (0x0)</button>
              <button className="btn btn-sm btn-secondary" onClick={() => applyPreset('full')}>Full</button>
            </div>
            {files.map((f) => (
              <div className="flex" key={f.id} style={{ gap: 8, alignItems: 'center' }}>
                <input
                  type="file"
                  className="input"
                  style={{ padding: '4px 8px', fontSize: 12 }}
                  onChange={(e) => updateFile(f.id, { file: e.target.files?.[0] || null })}
                />
                <input
                  className="input mono"
                  style={{ width: 120 }}
                  placeholder="Offset"
                  value={f.offset}
                  onChange={(e) => updateFile(f.id, { offset: e.target.value })}
                />
                {files.length > 1 && (
                  <button className="btn btn-danger btn-sm" onClick={() => handleRemoveFile(f.id)}>×</button>
                )}
              </div>
            ))}
            <button className="btn btn-sm btn-secondary" onClick={handleAddFile}>+ Add file</button>
            <div className="flex" style={{ gap: 8, alignItems: 'center' }}>
              <select className="select" value={baud} onChange={(e) => setBaud(Number(e.target.value))} style={{ width: 'auto' }}>
                <option value={115200}>115200</option>
                <option value={460800}>460800</option>
                <option value={921600}>921600</option>
              </select>
              <label className="muted" style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}>
                <input type="checkbox" checked={eraseAll} onChange={(e) => setEraseAll(e.target.checked)} />
                Erase entire flash first
              </label>
            </div>
          </>
        )}

        {method === 'stm32' && (
          <>
            <input
              type="file"
              className="input"
              style={{ padding: '4px 8px', fontSize: 12 }}
              accept=".bin"
              onChange={(e) => updateFile(files[0].id, { file: e.target.files?.[0] || null })}
            />
            <input
              className="input mono"
              placeholder="Start address (default 0x08000000)"
              value={stm32StartAddr}
              onChange={(e) => setStm32StartAddr(e.target.value)}
            />
            <select className="select" value={baud} onChange={(e) => setBaud(Number(e.target.value))} style={{ width: 'auto' }}>
              <option value={57600}>57600</option>
              <option value={115200}>115200</option>
            </select>
            <label className="muted" style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}>
              <input type="checkbox" checked={stm32AutoBoot} onChange={(e) => setStm32AutoBoot(e.target.checked)} />
              Auto-enter bootloader via DTR/RTS
            </label>
            <p className="muted" style={{ fontSize: 11 }}>
              Hold BOOT0 high and press RESET. Parity must be even.
            </p>
            <div className="flex" style={{ gap: 8 }}>
              <label className="muted" style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}>
                <input type="checkbox" checked={stm32Verify} onChange={(e) => setStm32Verify(e.target.checked)} />
                Verify after write
              </label>
              <label className="muted" style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}>
                <input type="checkbox" checked={stm32Run} onChange={(e) => setStm32Run(e.target.checked)} />
                Run after flashing
              </label>
            </div>
          </>
        )}

        {method === 'xmodem' && (
          <>
            <input
              type="file"
              className="input"
              style={{ padding: '4px 8px', fontSize: 12 }}
              onChange={(e) => updateFile(files[0].id, { file: e.target.files?.[0] || null })}
            />
            <select className="select" value={xmodemBlockSize} onChange={(e) => setXmodemBlockSize(Number(e.target.value) as 128 | 1024)} style={{ width: 'auto' }}>
              <option value={128}>128-byte blocks</option>
              <option value={1024}>1K blocks</option>
            </select>
            <select className="select" value={baud} onChange={(e) => setBaud(Number(e.target.value))} style={{ width: 'auto' }}>
              <option value={115200}>115200</option>
              <option value={460800}>460800</option>
              <option value={921600}>921600</option>
            </select>
            <input
              className="input mono"
              placeholder="Bootloader command (e.g. update)"
              value={xmodemCmd}
              onChange={(e) => setXmodemCmd(e.target.value)}
            />
          </>
        )}

        <input
          className="input"
          placeholder="Version label (optional)"
          value={version}
          onChange={(e) => setVersion(e.target.value)}
        />

        {running && (
          <div className="progress">
            <div className="progress-bar" style={{ width: `${progress}%` }} />
          </div>
        )}

        <pre
          ref={logRef}
          className="mono"
          style={{
            background: 'var(--bg)',
            border: '1px solid var(--border)',
            borderRadius: 6,
            padding: 8,
            fontSize: 12,
            maxHeight: 160,
            overflowY: 'auto',
            whiteSpace: 'pre-wrap',
            minHeight: 40,
          }}
        >
          {log}
        </pre>

        <button
          onClick={doFlash}
          disabled={running || files.some((f) => !f.file)}
          className="btn btn-primary"
        >
          {running ? 'Flashing...' : 'Flash'}
        </button>
      </div>
    </div>
  )
}
