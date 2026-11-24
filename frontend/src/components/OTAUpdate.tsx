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
    <div style={{ background: '#1a1a1a', padding: 16, borderRadius: 8, border: '1px solid #333', marginTop: 16 }}>
      <h3 style={{ margin: '0 0 12px 0', fontSize: 16 }}>Firmware Update <span style={{ fontSize: 12, color: '#888', fontWeight: 'normal' }}>(Simulated)</span></h3>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <input
          type="file"
          onChange={e => setFile(e.target.files?.[0] || null)}
          style={{ fontSize: 12, color: '#888' }}
        />
        <input
          placeholder="Version (e.g. v1.0.1)"
          value={version}
          onChange={e => setVersion(e.target.value)}
          style={{ padding: 8, background: '#000', color: '#fff', border: '1px solid #444', borderRadius: 4 }}
        />
        <button
          onClick={handleUpload}
          disabled={!file || !version}
          style={{ background: '#2980b9', color: '#fff', border: 'none', padding: '8px', borderRadius: 4, cursor: 'pointer' }}
        >
          Push Update
        </button>
        {status && <div style={{ fontSize: 12, color: '#aaa', textAlign: 'center' }}>{status}</div>}
      </div>
    </div>
  )
}
