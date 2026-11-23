import { Router } from 'express'
import db from '../db'

const router = Router()

// POST /api/logs — store a log entry
router.post('/', (req, res) => {
  const { timestamp, data, direction, port } = req.body
  if (!timestamp || !data || !direction || !port) {
    res.status(400).json({ error: 'Missing fields' })
    return
  }

  const stmt = db.prepare(
    'INSERT INTO logs (timestamp, data, direction, port) VALUES (?, ?, ?, ?)'
  )
  const result = stmt.run(timestamp, data, direction, port)

  res.status(201).json({ id: result.lastInsertRowid })
})

// GET /api/logs — fetch logs (paginated)
router.get('/', (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 100, 1000)
  const offset = Number(req.query.offset) || 0

  const rows = db
    .prepare('SELECT * FROM logs ORDER BY timestamp DESC LIMIT ? OFFSET ?')
    .all(limit, offset)

  res.json({ logs: rows, count: rows.length })
})

export default router
