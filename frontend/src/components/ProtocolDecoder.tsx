import React, { useState } from 'react'
import { decodeModbus, decodeCAN, decodeBLE, type DecodedFrame } from '../lib/decoders'

export const ProtocolDecoder: React.FC = () => {
  const [protocol, setProtocol] = useState('modbus')
  const [hexInput, setHexInput] = useState('')
  const [frames, setFrames] = useState<DecodedFrame[]>([])
  const [error, setError] = useState('')

  const decode = () => {
    if (!hexInput.trim()) return
    setError('')
    try {
      let result: DecodedFrame[] = []
      if (protocol === 'modbus') {
        result = decodeModbus(hexInput)
      } else if (protocol === 'can') {
        result = decodeCAN(hexInput)
      } else if (protocol === 'ble') {
        result = decodeBLE(hexInput)
      } else {
        setError('Unsupported protocol. Use: modbus, can, ble')
        setFrames([])
        return
      }
      setFrames(result)
    } catch (e: any) {
      setError(e.message || 'Decoding failed')
      setFrames([])
    }
  }

  const sampleData: Record<string, string> = {
    modbus: '01 03 00 0A 00 02 2C 0B',
    can: '1A 2B 3C 4D 08 11 22 33 44 55 66 77 88',
    ble: '03 00 0A 2A 1B'
  }

  return (
    <div className="card">
      <div className="card-header">
        <div className="card-title">Protocol Decoder</div>
      </div>

      <div className="flex flex-wrap mb-3" style={{ gap: 8 }}>
        <select
          className="select"
          value={protocol}
          onChange={(e) => setProtocol(e.target.value)}
          style={{ width: 'auto' }}
        >
          <option value="modbus">Modbus RTU</option>
          <option value="can">CAN Bus</option>
          <option value="ble">BLE GATT</option>
        </select>
        <button onClick={() => setHexInput(sampleData[protocol])} className="btn btn-secondary btn-sm">
          Load Sample
        </button>
      </div>

      <textarea
        className="textarea mono"
        value={hexInput}
        onChange={(e) => setHexInput(e.target.value)}
        placeholder="Paste raw hex bytes (e.g. 01 03 00 0A 00 02 2C 0B)..."
        style={{ color: 'var(--success)' }}
      />

      <div className="mt-3">
        <button
          onClick={decode}
          disabled={!hexInput.trim()}
          className="btn btn-primary"
        >
          Decode
        </button>
      </div>

      {error && (
        <div className="mt-3" style={{ color: 'var(--danger)', fontSize: 12 }}>{error}</div>
      )}

      {frames.length > 0 && (
        <div className="mt-3">
          <div className="muted mb-2" style={{ fontSize: 12 }}>
            {frames.length} frame(s) decoded
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Type</th>
                  <th>Fields</th>
                </tr>
              </thead>
              <tbody>
                {frames.map((frame, idx) => (
                  <tr key={idx}>
                    <td className="mono" style={{ color: 'var(--warning)' }}>{idx + 1}</td>
                    <td className="mono" style={{ fontWeight: 600 }}>{frame.type}</td>
                    <td>
                      <div className="mono" style={{ fontSize: 12 }}>
                        {Object.entries(frame)
                          .filter(([k]) => k !== 'type' && k !== 'raw')
                          .map(([key, val]) => (
                            <div key={key}>
                              <span style={{ color: 'var(--accent)' }}>{key}:</span>{' '}
                              <span>{String(val)}</span>
                            </div>
                          ))}
                        {frame.raw && (
                          <div className="muted" style={{ fontSize: 11, marginTop: 4 }}>
                            raw: {frame.raw}
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
