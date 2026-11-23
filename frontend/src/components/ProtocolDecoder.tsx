import React, { useState } from 'react'

interface DecodedFrame {
  type: string
  [key: string]: any
}

export const ProtocolDecoder: React.FC = () => {
  const [protocol, setProtocol] = useState('modbus')
  const [hexInput, setHexInput] = useState('')
  const [frames, setFrames] = useState<DecodedFrame[]>([])
  const [error, setError] = useState('')

  const decode = async () => {
    if (!hexInput.trim()) return
    setError('')
    try {
      const token = localStorage.getItem('trace_token')
      const res = await fetch('/api/protocols/decode', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ protocol, data: hexInput })
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Decode failed')
      setFrames(data.frames || [])
    } catch (e: any) {
      setError(e.message)
      setFrames([])
    }
  }

  const sampleData: Record<string, string> = {
    modbus: '01 03 00 0A 00 02 2C 0B',
    can: '1A 2B 3C 4D 08 11 22 33 44 55 66 77 88',
    ble: '03 00 0A 2A 1B'
  }

  return (
    <div style={{ background: '#1a1a1a', padding: 16, borderRadius: 8, border: '1px solid #333' }}>
      <h3 style={{ margin: '0 0 12px 0', fontSize: 16 }}>Protocol Decoder</h3>

      {/* Protocol selector + sample button */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
        <select
          value={protocol}
          onChange={(e) => setProtocol(e.target.value)}
          style={{ 
            padding: '6px 10px', 
            background: '#000', 
            color: '#eee', 
            border: '1px solid #555', 
            borderRadius: 4,
            fontSize: 13,
            flexShrink: 0
          }}
        >
          <option value="modbus">Modbus RTU</option>
          <option value="can">CAN Bus</option>
          <option value="ble">BLE GATT</option>
        </select>
        <button
          onClick={() => setHexInput(sampleData[protocol])}
          style={{ 
            background: '#333', 
            color: '#ccc', 
            border: 'none', 
            padding: '6px 10px', 
            borderRadius: 4, 
            cursor: 'pointer', 
            fontSize: 12,
            flexShrink: 0
          }}
        >
          Load Sample
        </button>
      </div>

      {/* Hex input - full width */}
      <textarea
        value={hexInput}
        onChange={(e) => setHexInput(e.target.value)}
        placeholder="Paste raw hex bytes (e.g. 01 03 00 0A 00 02 2C 0B)..."
        style={{
          width: '100%',
          boxSizing: 'border-box',
          minHeight: 60,
          padding: 10,
          background: '#000',
          color: '#2ecc71',
          border: '1px solid #555',
          borderRadius: 4,
          fontFamily: 'monospace',
          fontSize: 13,
          resize: 'vertical'
        }}
      />

      <button
        onClick={decode}
        disabled={!hexInput.trim()}
        style={{
          background: '#27ae60',
          color: '#fff',
          border: 'none',
          padding: '8px 16px',
          borderRadius: 4,
          cursor: 'pointer',
          fontWeight: 'bold',
          marginTop: 8,
          fontSize: 13
        }}
      >
        Decode
      </button>

      {error && (
        <div style={{ color: '#e74c3c', fontSize: 12, marginTop: 8 }}>{error}</div>
      )}

      {/* Decoded frames */}
      {frames.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <div style={{ color: '#888', fontSize: 12, marginBottom: 8 }}>
            {frames.length} frame(s) decoded
          </div>
          {frames.map((frame, idx) => (
            <div
              key={idx}
              style={{
                background: '#0d0d0d',
                border: '1px solid #333',
                borderRadius: 4,
                padding: 10,
                marginBottom: 8,
                fontFamily: 'monospace',
                fontSize: 12,
                overflowX: 'auto'
              }}
            >
              <div style={{ color: '#f39c12', fontWeight: 'bold', marginBottom: 4 }}>
                Frame {idx + 1} - {frame.type}
              </div>
              {Object.entries(frame)
                .filter(([k]) => k !== 'type' && k !== 'raw')
                .map(([key, val]) => (
                  <div key={key} style={{ color: '#aaa' }}>
                    <span style={{ color: '#3498db' }}>{key}:</span>{' '}
                    <span style={{ color: '#eee' }}>{String(val)}</span>
                  </div>
                ))}
              {frame.raw && (
                <div style={{ color: '#666', marginTop: 4, fontSize: 11 }}>
                  raw: {frame.raw}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
