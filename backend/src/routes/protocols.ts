import { Router } from 'express'
import db from '../db'

const router = Router()

// Ensure protocol_sequences table exists
db.exec(`
  CREATE TABLE IF NOT EXISTS protocol_sequences (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    userId INTEGER NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    commands TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(userId) REFERENCES users(id)
  );
`)

// GET /api/protocols — List saved sequences
router.get('/', (req, res) => {
  const userId = (req as any).userId
  const rows = db.prepare('SELECT * FROM protocol_sequences WHERE userId = ?').all(userId)
  res.json({ sequences: rows })
})

// POST /api/protocols — Save a command sequence
router.post('/', (req, res) => {
  const userId = (req as any).userId
  const { name, description, commands } = req.body
  if (!name || !commands) {
    res.status(400).json({ error: 'Name and commands are required' })
    return
  }

  try {
    const stmt = db.prepare('INSERT INTO protocol_sequences (userId, name, description, commands) VALUES (?, ?, ?, ?)')
    const result = stmt.run(userId, name, description || '', JSON.stringify(commands))
    res.status(201).json({ id: result.lastInsertRowid })
  } catch (e: any) {
    res.status(500).json({ error: 'Failed to save sequence' })
  }
})

// POST /api/protocols/decode — Decode raw hex bytes into protocol frames
router.post('/decode', (req, res) => {
  const { protocol, data } = req.body
  if (!protocol || !data) {
    res.status(400).json({ error: 'Protocol and data are required' })
    return
  }

  let frames: any[] = []

  try {
    if (protocol === 'modbus') {
      frames = decodeModbus(data)
    } else if (protocol === 'can') {
      frames = decodeCAN(data)
    } else if (protocol === 'ble') {
      frames = decodeBLE(data)
    } else {
      res.status(400).json({ error: 'Unsupported protocol. Use: modbus, can, ble' })
      return
    }

    res.json({ protocol, frameCount: frames.length, frames })
  } catch (e: any) {
    res.status(500).json({ error: 'Decoding failed: ' + e.message })
  }
})

// --- Modbus RTU Decoder ---
// Format: [Slave ID][Function][Start Addr Hi][Lo][Qty Hi][Lo][CRC Lo][Hi]
function decodeModbus(hexStr: string): any[] {
  const bytes = hexStr.replace(/[^0-9a-fA-F]/g, '').match(/.{1,2}/g) || []
  const frames: any[] = []
  let i = 0

  while (i + 7 < bytes.length) {
    const slaveId = parseInt(bytes[i], 16)
    const funcCode = parseInt(bytes[i + 1], 16)
    
    const funcNames: Record<number, string> = {
      1: 'Read Coils',
      2: 'Read Discrete Inputs',
      3: 'Read Holding Registers',
      4: 'Read Input Registers',
      5: 'Write Single Coil',
      6: 'Write Single Register',
      15: 'Write Multiple Coils',
      16: 'Write Multiple Registers',
    }

    const startAddr = (parseInt(bytes[i + 2], 16) << 8) | parseInt(bytes[i + 3], 16)
    const quantity = (parseInt(bytes[i + 4], 16) << 8) | parseInt(bytes[i + 5], 16)
    const crc = bytes[i + 6] + bytes[i + 7]

    frames.push({
      type: 'Modbus RTU',
      slaveId,
      function: funcNames[funcCode] || `Unknown (0x${funcCode.toString(16)})`,
      functionCode: funcCode,
      startAddress: `0x${startAddr.toString(16).padStart(4, '0')}`,
      quantity,
      crc,
      raw: bytes.slice(i, i + 8).join(' '),
    })
    i += 8
  }

  return frames
}

// --- CAN Frame Decoder ---
// Format: [ID(4 bytes)][DLC(1 byte)][Data(0-8 bytes)]
function decodeCAN(hexStr: string): any[] {
  const bytes = hexStr.replace(/[^0-9a-fA-F]/g, '').match(/.{1,2}/g) || []
  const frames: any[] = []
  let i = 0

  while (i + 4 < bytes.length) {
    const canId = (parseInt(bytes[i], 16) << 24) | (parseInt(bytes[i + 1], 16) << 16) | 
                   (parseInt(bytes[i + 2], 16) << 8) | parseInt(bytes[i + 3], 16)
    const dlc = parseInt(bytes[i + 4], 16)
    
    if (dlc > 8 || i + 5 + dlc > bytes.length) break

    const dataBytes = bytes.slice(i + 5, i + 5 + dlc)
    
    const frameTypes: Record<number, string> = {
      0: 'Data Frame',
      1: 'Remote Frame',
      2: 'Error Frame',
      3: 'Overload Frame',
    }

    frames.push({
      type: frameTypes[canId & 0x3] || 'Data Frame',
      canId: `0x${canId.toString(16).toUpperCase()}`,
      dlc,
      data: dataBytes.join(' '),
      raw: bytes.slice(i, i + 5 + dlc).join(' '),
    })
    i += 5 + dlc
  }

  return frames
}

// --- BLE GATT Decoder ---
// Format: [Opcode(1 byte)][Handle Hi][Lo][Value...]
function decodeBLE(hexStr: string): any[] {
  const bytes = hexStr.replace(/[^0-9a-fA-F]/g, '').match(/.{1,2}/g) || []
  const frames: any[] = []
  let i = 0

  const opcodes: Record<number, string> = {
    0x01: 'Discover Request',
    0x02: 'Discover Response',
    0x03: 'Read Request',
    0x04: 'Read Response',
    0x05: 'Read Blob Request',
    0x06: 'Read Blob Response',
    0x07: 'Write Request',
    0x08: 'Write Response',
    0x09: 'Prepare Write Request',
    0x0A: 'Prepare Write Response',
    0x0B: 'Execute Write Request',
    0x0C: 'Execute Write Response',
    0x0D: 'Handle Value Notification',
    0x0E: 'Handle Value Indication',
  }

  while (i + 2 < bytes.length) {
    const opcode = parseInt(bytes[i], 16)
    const handle = (parseInt(bytes[i + 1], 16) << 8) | parseInt(bytes[i + 2], 16)
    
    // Try to determine value length (rest of packet until next opcode or end)
    let valueEnd = i + 3
    while (valueEnd < bytes.length && parseInt(bytes[valueEnd], 16) in opcodes) {
      // Check if this looks like a new frame
      if (valueEnd + 2 < bytes.length) break
      valueEnd++
    }
    
    const value = bytes.slice(i + 3, Math.min(valueEnd, i + 23)).join(' ')

    frames.push({
      type: 'BLE GATT',
      opcode: `0x${opcode.toString(16).padStart(2, '0')}`,
      operation: opcodes[opcode] || `Unknown (0x${opcode.toString(16)})`,
      handle: `0x${handle.toString(16).padStart(4, '0')}`,
      value,
      raw: bytes.slice(i, Math.min(valueEnd, i + 23)).join(' '),
    })
    i = Math.min(valueEnd, i + 23)
  }

  return frames
}

export default router
