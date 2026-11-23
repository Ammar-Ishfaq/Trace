import express from 'express'
import cors from 'cors'
import { createServer } from 'http'
import { WebSocketServer } from 'ws'
import logRoutes from './routes/logs'
import deviceRoutes from './routes/devices'
import authRoutes from './routes/auth'
import metricsRoutes from './routes/metrics'
import otaRoutes from './routes/ota'
import aiRoutes from './routes/ai'
import protocolRoutes from './routes/protocols'
import { authenticate } from './middleware/auth'
import db from './db'

const app = express()
const server = createServer(app)
const wss = new WebSocketServer({ server, path: '/ws' })

app.use(cors())
app.use(express.json({ limit: '50mb' }))

app.use('/api/auth', authRoutes)
app.use('/api/logs', authenticate, logRoutes)
app.use('/api/devices', authenticate, deviceRoutes)
app.use('/api/metrics', authenticate, metricsRoutes)
app.use('/api/ota', authenticate, otaRoutes)
app.use('/api/ai', authenticate, aiRoutes)
app.use('/api/protocols', authenticate, protocolRoutes)





app.get('/health', (_req, res) => {
  res.json({ status: 'ok', db: db.open })
})

// WebSocket for real-time serial streaming
wss.on('connection', (ws) => {
  console.log('WS client connected')

  ws.on('message', (message) => {
    try {
      const payload = JSON.parse(message.toString())
      // Broadcast to all connected clients
      wss.clients.forEach((client) => {
        if (client !== ws && client.readyState === 1) {
          client.send(JSON.stringify(payload))
        }
      })
    } catch {
      // ignore invalid JSON
    }
  })

  ws.on('close', () => console.log('WS client disconnected'))
})

const PORT = process.env.PORT || 3000
server.listen(PORT, () => {
  console.log(`Trace backend listening on http://localhost:${PORT}`)
})
