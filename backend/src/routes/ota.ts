import { Router } from 'express'
import fs from 'fs'
import path from 'path'
import db from '../db'

const router = Router()
const OTA_STORAGE = path.join(__dirname, '../../storage/ota')
if (!fs.existsSync(OTA_STORAGE)) {
  fs.mkdirSync(OTA_STORAGE, { recursive: true })
}

// POST /api/ota/upload — Upload a firmware binary
router.post('/upload', (req, res) => {
  const { deviceId, filename, file } = req.body // file as base64
  if (!file || !filename) {
    res.status(400).json({ error: 'File and filename are required' })
    return
  }

  const fullPath = path.join(OTA_STORAGE, `${deviceId}_${filename}`)
  fs.writeFileSync(fullPath, Buffer.from(file, 'base64'))
  
  res.json({ message: 'Firmware uploaded', path: fullPath })
})

// POST /api/ota/deploy — Signal device to update
router.post('/deploy', (req, res) => {
  const { deviceId, version } = req.body
  if (!deviceId || !version) {
    res.status(400).json({ error: 'deviceId and version are required' })
    return
  }

  // In a real app, we'd send a WebSocket message to the agent
  // For MVP, we update the device record
  db.prepare('UPDATE devices SET firmware_version = ? WHERE id = ?').run(version, deviceId)
  res.json({ message: `Update to ${version} scheduled for device ${deviceId}` })
})

export default router
