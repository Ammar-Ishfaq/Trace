import React, { useState, useCallback } from 'react'
import { useSerial } from '../hooks/useSerial'
import { useLogger } from '../hooks/useLogger'
import { LogViewer } from './LogViewer'
import { useAuthStore } from '../store/authStore'

interface SymbolInfo {
  address: string
  location: string
}

export const SerialMonitor: React.FC = () => {
  const [baudRate, setBaudRate] = useState(115200)
  const [sendText, setSendText] = useState('')
  const [activeSymbol, setActiveSymbol] = useState<SymbolInfo | null>(null)
  const { logRx, logTx } = useLogger('WebSerial')
  const { token } = useAuthStore()

  const handleData = useCallback(
    async (data: string) => {
      logRx(data)
      
      if (data.includes('HardFault') || data.includes('PANIC') || data.includes('Exception')) {
        const addrMatch = data.match(/0x[0-9a-fA-F]{8}/)
        if (addrMatch) {
          const address = addrMatch[0]
          try {
            const res = await fetch('/api/symbolize', {
              method: 'POST',
              headers: { 
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
              },
              body: JSON.stringify({ deviceId: 1, address }) 
            })
            const sym = await res.json()
            setActiveSymbol({ address, location: sym.location })
          } catch (e) {
            console.error('Symbolization failed', e)
          }
        }
      }
    },
    [logRx, token]
  )

  const { isConnected, error, connect, disconnect, send } = useSerial(handleData)

  const handleSend = async () => {
    if (!sendText) return
    await send(sendText + '\\n')
    logTx(sendText + '\\n')
    setSendText('')
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      <h2 style={{ marginBottom: 16 }}>Serial Workbench</h2>

      {activeSymbol && (
        <div style={{ 
          background: '#f39c12', 
          color: '#000', 
          padding: 12, 
          borderRadius: 6, 
          marginBottom: 16, 
          fontWeight: 'bold',
          borderLeft: '5px solid #d35400',
          display: 'flex',
          justifyContent: 'space-between'
        }}>
          <span>⚠️ CRASH DETECTED: {activeSymbol.address} → {activeSymbol.location}</span>
          <button onClick={() => setActiveSymbol(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontWeight: 'bold' }}>✕</button>
        </div>
      )}

      {error && (
        <div style={{ background: '#c0392b', color: '#fff', padding: 10, borderRadius: 4, marginBottom: 12 }}>
          {error}
        </div>
      )}

      <div style={{ display: 'flex', gap: 10, marginBottom: 16, alignItems: 'center' }}>
        <select
          value={baudRate}
          onChange={(e) => setBaudRate(Number(e.target.value))}
          disabled={isConnected}
          style={{ padding: '6px 10px', background: '#1a1a1a', color: '#eee', border: '1px solid #555', borderRadius: 4 }}
        >
          {[9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600].map((b) => (
            <option key={b} value={b}>
              {b} baud
            </option>
          ))}
        </select>

        {!isConnected ? (
          <button
            onClick={() => connect({ baudRate })}
            style={{
              background: '#27ae60',
              color: '#fff',
              border: 'none',
              padding: '8px 18px',
              borderRadius: 4,
              cursor: 'pointer',
              fontWeight: 'bold',
            }}
          >
            Connect Port
          </button>
        ) : (
          <button
            onClick={disconnect}
            style={{
              background: '#c0392b',
              color: '#fff',
              border: 'none',
              padding: '8px 18px',
              borderRadius: 4,
              cursor: 'pointer',
              fontWeight: 'bold',
            }}
          >
            Disconnect
          </button>
        )}

        <div style={{ color: isConnected ? '#2ecc71' : '#e74c3c', fontWeight: 'bold' }}>
          {isConnected ? '● Connected' : '● Disconnected'}
        </div>
      </div>

      <LogViewer />

      <div style={{ marginTop: 12, display: 'flex', gap: 8 }}>
        <input
          type="text"
          value={sendText}
          onChange={(e) => setSendText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleSend()}
          placeholder="Type command and press Enter..."
          disabled={!isConnected}
          style={{
            flex: 1,
            padding: '8px 12px',
            background: '#1a1a1a',
            color: '#eee',
            border: '1px solid #555',
            borderRadius: 4,
          }}
        />
        <button
          onClick={handleSend}
          disabled={!isConnected || !sendText}
          style={{
            background: isConnected ? '#2980b9' : '#555',
            color: '#fff',
            border: 'none',
            padding: '8px 18px',
            borderRadius: '4px',
            cursor: isConnected ? 'pointer' : 'not-allowed',
            fontWeight: 'bold',
          }}
        >
          Send
        </button>
      </div>
    </div>
  )
}
