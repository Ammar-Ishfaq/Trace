import React, { useState, useEffect } from 'react'

interface Device {
  id: number
  name: string
  port: string
  status: string
}

interface Props {
  onDeviceSelect: (id: number) => void
}

export const DeviceFleet: React.FC<Props> = ({ onDeviceSelect }) => {
  const [devices, setDevices] = useState<Device[]>([])
  const [name, setName] = useState('')
  const [port, setPort] = useState('')


  const fetchDevices = async () => {
    const res = await fetch('/api/devices')
    const data = await res.json()
    setDevices(data.devices)
  }

  useEffect(() => { fetchDevices() }, [])

  const addDevice = async () => {
    await fetch('/api/devices', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, port })
    })
    setName('')
    setPort('')
    fetchDevices()
  }

  return (
    <div style={{ marginBottom: 24 }}>
      <h2>Device Fleet</h2>
      <div style={{ display: 'flex', gap: 10, marginBottom: 16 }}>
        <input
          placeholder="Device Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          style={{ background: '#1a1a1a', color: '#eee', border: '1px solid #555', padding: 8, borderRadius: 4 }}
        />
        <input
          placeholder="Port (e.g. COM3)"
          value={port}
          onChange={(e) => setPort(e.target.value)}
          style={{ background: '#1a1a1a', color: '#eee', border: '1px solid #555', padding: 8, borderRadius: 4 }}
        />
        <button 
          onClick={addDevice}
          style={{ background: '#2980b9', color: '#fff', border: 'none', padding: '8px 16px', borderRadius: 4, cursor: 'pointer' }}
        >
          Add Device
        </button>
      </div>

      <table style={{ width: '100%', borderCollapse: 'collapse', background: '#1a1a1a', borderRadius: 8, overflow: 'hidden' }}>
        <thead>
          <tr style={{ background: '#333', textAlign: 'left', color: '#888', fontSize: 13 }}>
            <th style={{ padding: 12 }}>Name</th>
            <th style={{ padding: 12 }}>Port</th>
            <th style={{ padding: 12 }}>Status</th>
          </tr>
        </thead>
        <tbody>
          {devices.map((d) => (
            <tr 
              key={d.id} 
              style={{ 
                borderBottom: '1px solid #333', 
                cursor: 'pointer',
                background: 'transparent'
              }}
              onClick={() => onDeviceSelect(d.id)}
            >
              <td style={{ padding: 12 }}>{d.name}</td>
              <td style={{ padding: 12 }}>{d.port}</td>
              <td style={{ padding: 12 }}>
                <span style={{ 
                  color: d.status === 'online' ? '#2ecc71' : '#e74c3c', 
                  fontSize: 12, 
                  fontWeight: 'bold' 
                }}>
                  {d.status.toUpperCase()}
                </span>
              </td>
            </tr>
          ))}
          {devices.length === 0 && (
            <tr>
              <td colSpan={3} style={{ padding: 24, textAlign: 'center', color: '#666' }}>No devices registered.</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}
