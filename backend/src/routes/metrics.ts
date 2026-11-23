import { Router } from 'express'
import db from '../db'

const router = Router()

// POST /api/metrics — Store device memory/cpu metrics
router.post('/', (req, res) => {
  const { deviceId, ramUsage, heapUsage, cpuLoad } = req.body
  if (!deviceId) {
    res.status(400).json({ error: 'deviceId is required' })
    return
  }

  // We'll store metrics in a simple table or log file
  // For MVP, we create a metrics table on the fly
  db.exec(`
    CREATE TABLE IF NOT EXISTS metrics (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      deviceId INTEGER,
      ramUsage REAL,
      heapUsage REAL,
      cpuLoad REAL,
      timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `)

  const stmt = db.prepare('INSERT INTO metrics (deviceId, ramUsage, heapUsage, cpuLoad) VALUES (?, ?, ?, ?)')
  stmt.run(deviceId, ramUsage, heapUsage, cpuLoad)
  
  res.status(201).json({ status: 'ok' })
})

// GET /api/metrics/:deviceId — Get historical metrics for charting
router.get('/:deviceId', (req, res) => {
  const { deviceId } = req.params
  const rows = db.prepare('SELECT * FROM metrics WHERE deviceId = ? ORDER BY timestamp ASC LIMIT 100').all(deviceId)
  res.json({ metrics: rows })
})

export default router
