import React, { useState, useEffect, useCallback } from 'react'
import { useSerial } from '../hooks/useSerial'
import { useAppStore } from '../store/appStore'
import { getElfForDevice } from '../storage/db'
import { parseElf, lookup, type Sym } from '../lib/elf'
import { LogViewer } from './LogViewer'

interface CrashSymbol {
  address: string
  symbol: string | null
}

const CRASH_KEYWORDS = [
  // ESP8266: "Exception (29):" has no addresses; they follow on the "epc1=0x..." line
  'epc1=',
  'HardFault',
  'Guru Meditation',
  'panic',
  'PANIC',
  'Backtrace:',
  'abort()',
  'Exception',
  'MemManage',
  'BusFault',
  'UsageFault',
]

export const SerialMonitor: React.FC = () => {
  const savedBaud = localStorage.getItem('trace_baud')
  const [baudRate, setBaudRate] = useState(savedBaud ? Number(savedBaud) : 115200)
  const [sendText, setSendText] = useState('')
  const [activeCrash, setActiveCrash] = useState<CrashSymbol[] | null>(null)
  const [elfSymbols, setElfSymbols] = useState<Sym[] | null>(null)
  const [hasElf, setHasElf] = useState(false)

  const selectedDeviceId = useAppStore((s) => s.selectedDeviceId)
  const { isConnected, error, busy, connect, disconnect, send, subscribeLines } = useSerial()

  useEffect(() => {
    localStorage.setItem('trace_baud', String(baudRate))
  }, [baudRate])

  // Load ELF symbols when selected device changes
  useEffect(() => {
    let cancelled = false
    setElfSymbols(null)
    setHasElf(false)
    if (!selectedDeviceId) return
    getElfForDevice(selectedDeviceId).then(async (elf) => {
      if (cancelled || !elf) return
      setHasElf(true)
      try {
        const buf = elf.data.buffer.slice(elf.data.byteOffset, elf.data.byteOffset + elf.data.byteLength) as ArrayBuffer
        const parsed = parseElf(buf)
        if (!cancelled) setElfSymbols(parsed.symbols)
      } catch {
        if (!cancelled) setElfSymbols(null)
      }
    })
    return () => { cancelled = true }
  }, [selectedDeviceId])

  const handleLine = useCallback(
    (line: string) => {
      const isCrash = CRASH_KEYWORDS.some((k) => line.includes(k))
      if (!isCrash) return

      const symbols: CrashSymbol[] = []

      // ESP32 backtrace: 0x400d1a2b:0x3ffb1234 ...
      if (line.includes('Backtrace:')) {
        const matches = line.matchAll(/0x([0-9a-fA-F]{8,8}):0x[0-9a-fA-F]{8}/g)
        for (const m of matches) {
          const addr = parseInt(m[1], 16)
          const sym = elfSymbols ? lookup(elfSymbols, addr) : null
          symbols.push({
            address: `0x${m[1]}`,
            symbol: sym ? `${sym.name}+0x${sym.offset.toString(16)}` : null,
          })
        }
      }

      // Generic register dumps
      const regMatches = line.matchAll(/(?:PC|LR)\s*[:=]\s*0x([0-9a-fA-F]{6,8})/g)
      for (const m of regMatches) {
        const addr = parseInt(m[1], 16)
        const sym = elfSymbols ? lookup(elfSymbols, addr) : null
        symbols.push({
          address: `0x${m[1]}`,
          symbol: sym ? `${sym.name}+0x${sym.offset.toString(16)}` : null,
        })
      }

      // Generic hex tokens
      const hexMatches = line.matchAll(/\b0x([0-9a-fA-F]{6,8})\b/g)
      for (const m of hexMatches) {
        // Skip if already captured by backtrace
        const addrStr = `0x${m[1]}`
        if (symbols.some((s) => s.address === addrStr)) continue
        const addr = parseInt(m[1], 16)
        const sym = elfSymbols ? lookup(elfSymbols, addr) : null
        symbols.push({
          address: addrStr,
          symbol: sym ? `${sym.name}+0x${sym.offset.toString(16)}` : null,
        })
      }

      if (symbols.length > 0) {
        setActiveCrash(symbols)
      }
    },
    [elfSymbols]
  )

  useEffect(() => {
    const unsub = subscribeLines(handleLine)
    return unsub
  }, [subscribeLines, handleLine])

  const handleSend = async () => {
    if (!sendText) return
    await send(sendText + '\n')
    setSendText('')
  }

  return (
    <div className="card">
      <div className="card-header">
        <div className="card-title">
          Serial Monitor
          {isConnected ? (
            <span className="badge badge-success">
              <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--success)', display: 'inline-block' }} />
              Connected
            </span>
          ) : (
            <span className="badge badge-muted">
              <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--text-muted)', display: 'inline-block' }} />
              Disconnected
            </span>
          )}
          {busy && (
            <span className="badge badge-danger">{busy}</span>
          )}
        </div>
        <div className="card-actions">
          <select
            className="select"
            value={baudRate}
            onChange={(e) => setBaudRate(Number(e.target.value))}
            disabled={isConnected || !!busy}
            style={{ width: 'auto' }}
          >
            {[9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600].map((b) => (
              <option key={b} value={b}>
                {b} baud
              </option>
            ))}
          </select>

          {!isConnected ? (
            <button className="btn btn-primary" disabled={!!busy} onClick={() => connect(baudRate)}>
              Connect Port
            </button>
          ) : (
            <button className="btn btn-danger" disabled={!!busy} onClick={disconnect}>
              Disconnect
            </button>
          )}
        </div>
      </div>

      {activeCrash && (
        <div className="alert alert-warning mb-3">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span>CRASH DETECTED</span>
            {activeCrash.map((s, i) => (
              <span key={i} className="mono" style={{ fontSize: 12 }}>
                {s.address} → {s.symbol ?? '???'}
              </span>
            ))}
            {!hasElf && (
              <span className="muted" style={{ fontSize: 11 }}>
                Load the device .elf in Debug Symbols to resolve function names.
              </span>
            )}
          </div>
          <button
            onClick={() => setActiveCrash(null)}
            className="btn btn-sm"
            style={{ color: 'var(--warning)', whiteSpace: 'nowrap' }}
          >
            ✕ Dismiss
          </button>
        </div>
      )}

      {error && (
        <div className="alert alert-danger mb-3">
          <span>{error}</span>
        </div>
      )}

      <LogViewer />

      <div className="toolbar mt-3">
        <input
          type="text"
          className="input"
          value={sendText}
          onChange={(e) => setSendText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleSend()}
          placeholder="Type command and press Enter..."
          disabled={!isConnected || !!busy}
        />
        <button
          onClick={handleSend}
          disabled={!isConnected || !sendText || !!busy}
          className="btn btn-primary"
        >
          Send
        </button>
      </div>
    </div>
  )
}
