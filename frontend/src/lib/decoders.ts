export interface DecodedFrame {
  type: string
  [key: string]: any
}

export function decodeModbus(hexStr: string): DecodedFrame[] {
  const bytes = hexStr.replace(/[^0-9a-fA-F]/g, '').match(/.{1,2}/g) || []
  const frames: DecodedFrame[] = []
  let i = 0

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

  while (i + 7 < bytes.length) {
    const slaveId = parseInt(bytes[i], 16)
    const funcCode = parseInt(bytes[i + 1], 16)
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

export function decodeCAN(hexStr: string): DecodedFrame[] {
  const bytes = hexStr.replace(/[^0-9a-fA-F]/g, '').match(/.{1,2}/g) || []
  const frames: DecodedFrame[] = []
  let i = 0

  const frameTypes: Record<number, string> = {
    0: 'Data Frame',
    1: 'Remote Frame',
    2: 'Error Frame',
    3: 'Overload Frame',
  }

  while (i + 4 < bytes.length) {
    const canId = (parseInt(bytes[i], 16) << 24) | (parseInt(bytes[i + 1], 16) << 16) |
                   (parseInt(bytes[i + 2], 16) << 8) | parseInt(bytes[i + 3], 16)
    const dlc = parseInt(bytes[i + 4], 16)

    if (dlc > 8 || i + 5 + dlc > bytes.length) break

    const dataBytes = bytes.slice(i + 5, i + 5 + dlc)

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

export function decodeBLE(hexStr: string): DecodedFrame[] {
  const bytes = hexStr.replace(/[^0-9a-fA-F]/g, '').match(/.{1,2}/g) || []
  const frames: DecodedFrame[] = []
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

    let valueEnd = i + 3
    while (valueEnd < bytes.length && parseInt(bytes[valueEnd], 16) in opcodes) {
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
