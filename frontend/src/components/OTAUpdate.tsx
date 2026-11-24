import React, { useState } from 'react'
import { addFirmware, updateDevice } from '../storage/db'

export const OTAUpdate: React.FC<{ deviceId: number }> = ({ deviceId }) => {
  const [file, setFile] = useState<File | null>(null)
  const [version, setVersion] = useState('')
  const [status, setStatus] = useState('')

  const handleUpload = async () => {
    if (!file || !version) return
    setStatus('Uploading...')
    try {
      const reader = new FileReader()
      reader.onload = async () => {
        const arrayBuffer = reader.result as ArrayBuffer
        await addFirmware({
          deviceId,
          filename: file.name,
          data: new Uint8Array(arrayBuffer),
          version,
        })
        await updateDevice(deviceId, { firmwareVersion: version })
        setStatus(`Simulated deploy scheduled: ${version}`)
      }
      reader.readAsArrayBuffer(file)
    } catch (e) {
      setStatus('Error occurred.')
    }
  }

  return (
    <div className="card">
      <div className="card-header">
        <div className="card-title">
          Firmware Update
          <span className="badge badge-muted">Simulated</span>
        </div>
      </div>
      <div className="flex flex-col" style={{ gap: 10 }}>
        <input
          type="file"
          onChange={e => setFile(e.target.files?.[0] || null)}
          className="input"
          style={{ padding: '4px 8px', fontSize: 12 }}
        />
        <input
          className="input"
          placeholder="Version (e.g. v1.0.1)"
          value={version}
          onChange={e => setVersion(e.target.value)}
        />
        <button
          onClick={handleUpload}
          disabled={!file || !version}
          className="btn btn-primary"
        >
          Push Update
        </button>
        {status && <div className="muted" style={{ fontSize: 12, textAlign: 'center' }}>{status}</div>}
      </div>
    </div>
  )
}
