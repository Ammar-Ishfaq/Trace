import { Router } from 'express'
import db from '../db'
import fs from 'fs'
import path from 'path'
import os from 'os'

const router = Router()
const ELF_STORAGE = path.join(__dirname, '../../storage/elfs')

// --- DEVICE MANAGEMENT ---

// GET /api/devices — List all devices
router.get('/', (req, res) => {
  const userId = (req as any).userId
  const rows = db.prepare('SELECT * FROM devices WHERE userId = ?').all(userId)
  res.json({ devices: rows })
})

// POST /api/devices — Register a new device
router.post('/', (req, res) => {
  const userId = (req as any).userId
  const { name, port } = req.body
  if (!name || !port) {
    res.status(400).json({ error: 'Missing name or port' })
    return
  }

  try {
    const stmt = db.prepare('INSERT INTO devices (userId, name, port) VALUES (?, ?, ?)')
    const result = stmt.run(userId, name, port)
    res.status(201).json({ id: result.lastInsertRowid })
  } catch (e: any) {
    res.status(409).json({ error: 'Device port already registered' })
  }
})

// POST /api/devices/:id/elf — Upload ELF file for symbolization
router.post('/:id/elf', (req, res) => {
  const deviceId = req.params.id
  const elfData = req.body.file // Simplified: expecting base64 or raw in body for MVP
  
  if (!elfData) {
    res.status(400).json({ error: 'No ELF file provided' })
    return
  }

  const filename = `device_${deviceId}.elf`
  const fullPath = path.join(ELF_STORAGE, filename)
  
  // In a real app, use multer. For MVP, we save a placeholder or simple buffer.
  fs.writeFileSync(fullPath, Buffer.from(elfData, 'base64'))
  
  db.prepare('UPDATE devices SET elf_path = ? WHERE id = ?').run(fullPath, deviceId)
  res.json({ message: 'ELF file uploaded successfully', path: fullPath })
})

// --- SYMBOLIZATION ---

// POST /api/symbolize — Convert address to source line
router.post('/symbolize', (req, res) => {
  const { deviceId, address } = req.body
  if (!deviceId || !address) {
    res.status(400).json({ error: 'Missing deviceId or address' })
    return
  }

  const device = db.prepare('SELECT elf_path FROM devices WHERE id = ?').get(deviceId) as any
  if (!device || !device.elf_path) {
    res.status(404).json({ error: 'No ELF file found for this device' })
    return
  }

  // MVP SIMULATION: In a real app, we'd call `addr2line -e <elf_path> <address>`
  // For this MVP, we return a simulated source location to prove the UI works.
  const simulatedLines = [
    "main.c:42",
    "spi_driver.c:112",
    "interrupt_handler.c:15",
    "sys_init.c:204",
    "hal_gpio.c:88"
  ]
  const randomLine = simulatedLines[Math.floor(Math.random() * simulatedLines.length)]
  
  res.json({ 
    address, 
    location: randomLine, 
    symbol: 'unknown_function' 
  })
})

export default router
