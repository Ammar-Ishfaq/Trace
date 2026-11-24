import React, { useState, useCallback, useEffect } from 'react'
import { useSerial } from '../hooks/useSerial'
import { useLogger } from '../hooks/useLogger'
import { LogViewer } from './LogViewer'

interface SymbolInfo {
  address: string
  location: string
}

const simulatedLines = [
  'main.c:42',
  'spi_driver.c:112',
  'interrupt_handler.c:15',
  'sys_init.c:204',
  'hal_gpio.c:88'
]

export const SerialMonitor: React.FC = () => {
  const savedBaud = localStorage.getItem('trace_baud')
  const [baudRate, setBaudRate] = useState(savedBaud ? Number(savedBaud) : 115200)
  const [sendText, setSendText] = useState('')
  const [activeSymbol, setActiveSymbol] = useState<SymbolInfo | null>(null)
  const { logRx, logTx } = useLogger('WebSerial')

  useEffect(() => {
    localStorage.setItem('trace_baud', String(baudRate))
  }, [baudRate])

  const handleData = useCallback(
    async (data: string) => {
      logRx(data)

      if (data.includes('HardFault') || data.includes('PANIC') || data.includes('Exception')) {
        const addrMatch = data.match(/0x[0-9a-fA-F]{8}/)
        if (addrMatch) {
          const address = addrMatch[0]
          const location = simulatedLines[Math.floor(Math.random() * simulatedLines.length)]
          setActiveSymbol({ address, location })
        }
      }
    },
    [logRx]
  )

  const { isConnected, error, connect, disconnect, send } = useSerial(handleData)

  const handleSend = async () => {
    if (!sendText) return
    await send(sendText + '\n')
    logTx(sendText + '\n')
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
        </div>
        <div className="card-actions">
          <select
            className="select"
            value={baudRate}
            onChange={(e) => setBaudRate(Number(e.target.value))}
            disabled={isConnected}
            style={{ width: 'auto' }}
          >
            {[9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600].map((b) => (
              <option key={b} value={b}>
                {b} baud
              </option>
            ))}
          </select>

          {!isConnected ? (
            <button className="btn btn-primary" onClick={() => connect({ baudRate })}>
              Connect Port
            </button>
          ) : (
            <button className="btn btn-danger" onClick={disconnect}>
              Disconnect
            </button>
          )}
        </div>
      </div>

      {activeSymbol && (
        <div className="alert alert-warning mb-3">
          <span>
            CRASH DETECTED: {activeSymbol.address} → {activeSymbol.location}{' '}
            <span className="muted" style={{ fontWeight: 400 }}>(Simulated)</span>
          </span>
          <button
            onClick={() => setActiveSymbol(null)}
            className="btn btn-sm"
            style={{ color: 'var(--warning)' }}
          >
            ✕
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
          disabled={!isConnected}
        />
        <button
          onClick={handleSend}
          disabled={!isConnected || !sendText}
          className="btn btn-primary"
        >
          Send
        </button>
      </div>
    </div>
  )
}
