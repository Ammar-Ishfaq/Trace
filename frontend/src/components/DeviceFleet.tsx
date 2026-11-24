import React, { useState, useEffect } from 'react'
import { getDevices, addDevice, deleteDevice, type Device } from '../storage/db'

interface Props {
  onDeviceSelect: (id: number) => void
  selectedDeviceId?: number | null
}

export const DeviceFleet: React.FC<Props> = ({ onDeviceSelect, selectedDeviceId }) => {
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
    <div className="card">
      <div className="card-header">
        <div className="card-title">Device Fleet</div>
      </div>

      <div className="flex flex-col mb-3" style={{ gap: 8 }}>
        <input
          className="input"
          placeholder="Device Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <div className="flex" style={{ gap: 8 }}>
          <input
            className="input"
            placeholder="Port (e.g. COM3)"
            value={port}
            onChange={(e) => setPort(e.target.value)}
          />
          <button onClick={handleAddDevice} className="btn btn-primary">
            Add
          </button>
        </div>
      </div>

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Port</th>
              <th>Status</th>
              <th style={{ width: 40 }}></th>
            </tr>
          </thead>
          <tbody>
            {devices.map((d) => (
              <tr
                key={d.id}
                className={selectedDeviceId === d.id ? 'selected' : ''}
                onClick={() => onDeviceSelect(d.id!)}
              >
                <td>{d.name}</td>
                <td className="mono">{d.port}</td>
                <td>
                  <span className={`badge ${d.status === 'online' ? 'badge-success' : 'badge-danger'}`}>
                    {d.status.toUpperCase()}
                  </span>
                </td>
                <td>
                  <button
                    onClick={(e) => handleDelete(e, d.id!)}
                    className="btn btn-danger btn-sm"
                  >
                    Del
                  </button>
                </td>
              </tr>
            ))}
            {devices.length === 0 && (
              <tr>
                <td colSpan={4} className="empty-state">No devices registered.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
