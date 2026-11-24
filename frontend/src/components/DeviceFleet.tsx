import React, { useState, useEffect } from 'react'
import { getDevices, addDevice, deleteDevice, type Device } from '../storage/db'

interface Props {
  onDeviceSelect: (id: number) => void
}

export const DeviceFleet: React.FC<Props> = ({ onDeviceSelect }) => {
  const [devices, setDevices] = useState<Device[]>([])
  const [name, setName] = useState('')
  const [port, setPort] = useState('')

  const fetchDevices = async () => {
    try {
      const rows = await getDevices()
      setDevices(rows)
    } catch (e) {
      console.error('Failed to fetch devices:', e)
    }
  }

  useEffect(() => { fetchDevices() }, [])

  const handleAddDevice = async () => {
    if (!name || !port) return
    try {
      await addDevice({ name, port, status: 'offline' })
      setName('')
      setPort('')
      fetchDevices()
    } catch (e) {
      console.error('Failed to add device:', e)
    }
  }

  const handleDelete = async (e: React.MouseEvent, id: number) => {
    e.stopPropagation()
    try {
      await deleteDevice(id)
      fetchDevices()
    } catch (err) {
      console.error('Failed to delete device:', err)
    }
  }

  return (
    <div style={{ marginBottom: 24 }}>
      <h2 style={{ marginBottom: 12 }}>Device Fleet</h2>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
        <input
          placeholder="Device Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          style={{
            width: '100%',
            boxSizing: 'border-box',
            padding: 8,
            background: '#000',
            color: '#eee',
            border: '1px solid #444',
            borderRadius: 4,
            fontSize: 13
          }}
        />
        <div style={{ display: 'flex', gap: 8 }}>
          <input
            placeholder="Port (e.g. COM3)"
            value={port}
            onChange={(e) => setPort(e.target.value)}
            style={{
              flex: 1,
              minWidth: 0,
              boxSizing: 'border-box',
              padding: 8,
              background: '#000',
              color: '#eee',
              border: '1px solid #444',
              borderRadius: 4,
              fontSize: 13
            }}
          />
          <button
            onClick={handleAddDevice}
            style={{
              background: '#2980b9',
              color: '#fff',
              border: 'none',
              padding: '8px 14px',
              borderRadius: 4,
              cursor: 'pointer',
              fontSize: 13,
              whiteSpace: 'nowrap',
              flexShrink: 0
            }}
          >
            Add
          </button>
        </div>
      </div>

      <div style={{
        overflowX: 'auto',
        borderRadius: 8,
        border: '1px solid #333'
      }}>
        <table style={{
          width: '100%',
          borderCollapse: 'collapse',
          background: '#1a1a1a'
        }}>
          <thead>
            <tr style={{ background: '#2a2a2a', textAlign: 'left', color: '#888', fontSize: 12 }}>
              <th style={{ padding: '10px 12px' }}>Name</th>
              <th style={{ padding: '10px 12px' }}>Port</th>
              <th style={{ padding: '10px 12px' }}>Status</th>
              <th style={{ padding: '10px 12px' }}></th>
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
                onClick={() => onDeviceSelect(d.id!)}
              >
                <td style={{ padding: '10px 12px', fontSize: 13 }}>{d.name}</td>
                <td style={{ padding: '10px 12px', fontSize: 13, fontFamily: 'monospace' }}>{d.port}</td>
                <td style={{ padding: '10px 12px' }}>
                  <span style={{
                    color: d.status === 'online' ? '#2ecc71' : '#e74c3c',
                    fontSize: 11,
                    fontWeight: 'bold'
                  }}>
                    {d.status.toUpperCase()}
                  </span>
                </td>
                <td style={{ padding: '10px 12px' }}>
                  <button
                    onClick={(e) => handleDelete(e, d.id!)}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#e74c3c',
                      cursor: 'pointer',
                      fontSize: 12
                    }}
                  >
                    Del
                  </button>
                </td>
              </tr>
            ))}
            {devices.length === 0 && (
              <tr>
                <td colSpan={4} style={{ padding: 20, textAlign: 'center', color: '#666', fontSize: 13 }}>No devices registered.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
