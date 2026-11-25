import React, { useState, useEffect, useRef } from 'react'
import { getDevices, addDevice, deleteDevice, getElfForDevice, replaceElfForDevice, deleteElfByDevice, type Device } from '../storage/db'
import { useAppStore } from '../store/appStore'

export const DeviceFleet: React.FC = () => {
  const [devices, setDevices] = useState<Device[]>([])
  const [name, setName] = useState('')
  const [port, setPort] = useState('')
  const [elfInfo, setElfInfo] = useState<{ filename: string; machine: string; count: number } | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const selectedDeviceId = useAppStore((s) => s.selectedDeviceId)
  const setSelectedDeviceId = useAppStore((s) => s.setSelectedDeviceId)
  const bumpElfVersion = useAppStore((s) => s.bumpElfVersion)

  const fetchDevices = async () => {
    try {
      const rows = await getDevices()
      setDevices(rows)
    } catch (e) {
      console.error('Failed to fetch devices:', e)
    }
  }

  useEffect(() => { fetchDevices() }, [])

  useEffect(() => {
    if (!selectedDeviceId) {
      setElfInfo(null)
      return
    }
    getElfForDevice(selectedDeviceId).then((elf) => {
      if (!elf) {
        setElfInfo(null)
        return
      }
      // Parse just the header to get machine name without full symbol parse
      const dv = new DataView(elf.data.buffer, elf.data.byteOffset, Math.min(elf.data.byteLength, 20))
      const magic = [0x7f, 0x45, 0x4c, 0x46]
      let valid = true
      for (let i = 0; i < 4; i++) if (dv.getUint8(i) !== magic[i]) valid = false
      const machine = valid ? dv.getUint16(18, true) : 0
      const names: Record<number, string> = { 40: 'ARM', 62: 'x86-64', 94: 'Xtensa', 183: 'AArch64', 243: 'RISC-V' }
      setElfInfo({
        filename: elf.filename,
        machine: names[machine] || `Machine(${machine})`,
        count: 0, // We don't parse symbols here to keep it light; count shown after full parse in SerialMonitor
      })
    })
  }, [selectedDeviceId])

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
      if (selectedDeviceId === id) setSelectedDeviceId(null)
      fetchDevices()
    } catch (err) {
      console.error('Failed to delete device:', err)
    }
  }

  const handleElfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !selectedDeviceId) return
    const buf = await file.arrayBuffer()
    await replaceElfForDevice({
      deviceId: selectedDeviceId,
      filename: file.name,
      data: new Uint8Array(buf),
    })
    // Refresh info
    const elf = await getElfForDevice(selectedDeviceId)
    if (elf) {
      const dv = new DataView(elf.data.buffer, elf.data.byteOffset, Math.min(elf.data.byteLength, 20))
      const magic = [0x7f, 0x45, 0x4c, 0x46]
      let valid = true
      for (let i = 0; i < 4; i++) if (dv.getUint8(i) !== magic[i]) valid = false
      const machine = valid ? dv.getUint16(18, true) : 0
      const names: Record<number, string> = { 40: 'ARM', 62: 'x86-64', 94: 'Xtensa', 183: 'AArch64', 243: 'RISC-V' }
      setElfInfo({
        filename: elf.filename,
        machine: names[machine] || `Machine(${machine})`,
        count: 0,
      })
    }
    if (fileInputRef.current) fileInputRef.current.value = ''
    bumpElfVersion()
  }

  const handleRemoveElf = async () => {
    if (!selectedDeviceId) return
    await deleteElfByDevice(selectedDeviceId)
    setElfInfo(null)
    bumpElfVersion()
  }

  return (
    <div className="flex flex-col min-w-0" style={{ gap: 16 }}>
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
                  onClick={() => setSelectedDeviceId(d.id!)}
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

      {selectedDeviceId && (
        <div className="card">
          <div className="card-header">
            <div className="card-title">Debug Symbols</div>
          </div>
          <div className="flex flex-col" style={{ gap: 8 }}>
            {!elfInfo ? (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".elf"
                  className="input"
                  style={{ padding: '4px 8px', fontSize: 12 }}
                  onChange={handleElfUpload}
                />
                <p className="muted" style={{ fontSize: 11 }}>Load the device .elf to resolve crash addresses.</p>
              </>
            ) : (
              <div style={{ fontSize: 12 }}>
                <div className="flex justify-between items-center">
                  <span className="mono">{elfInfo.filename}</span>
                  <button className="btn btn-danger btn-sm" onClick={handleRemoveElf}>Remove</button>
                </div>
                <div className="muted">Machine: {elfInfo.machine}</div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
