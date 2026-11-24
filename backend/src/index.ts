import express from 'express'
import { createServer } from 'http'
import { WebSocketServer } from 'ws'

const app = express()
const server = createServer(app)
// Browsers always send an Origin header; reject pages from other sites so a random
// website can't talk to your local relay (cross-site WebSocket hijacking).
// Non-browser clients like the Python agent send no Origin and are allowed.
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173')
  .split(',')
  .map((o) => o.trim())

const wss = new WebSocketServer({
  server,
  path: '/ws',
  maxPayload: 1024 * 1024,
  verifyClient: ({ origin }: { origin?: string }) => !origin || ALLOWED_ORIGINS.includes(origin),
})

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' })
})

// WebSocket relay for Python agent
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
const HOST = process.env.HOST || '127.0.0.1'
server.listen(Number(PORT), HOST, () => {
  console.log(`Trace relay listening on http://${HOST}:${PORT}`)
})
