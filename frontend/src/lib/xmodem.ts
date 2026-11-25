export interface ByteTransport {
  write(bytes: Uint8Array): Promise<void>
  /** Must throw if n bytes do not arrive within timeoutMs. */
  read(n: number, timeoutMs: number): Promise<Uint8Array>
  /** Optional: discard pending input until the line is quiet for quietMs. */
  drain?(quietMs: number): Promise<number>
}

const SOH = 0x01
const STX = 0x02
const EOT = 0x04
const ACK = 0x06
const NAK = 0x15
const CAN = 0x18
const SUB = 0x1a
const C = 0x43

export function crc16Xmodem(data: Uint8Array): number {
  let crc = 0x0000
  for (let i = 0; i < data.length; i++) {
    crc ^= data[i] << 8
    for (let j = 0; j < 8; j++) {
      if (crc & 0x8000) {
        crc = (crc << 1) ^ 0x1021
      } else {
        crc = crc << 1
      }
    }
  }
  return crc & 0xffff
}

export async function sendXmodem(
  transport: ByteTransport,
  data: Uint8Array,
  requestedBlockSize: 128 | 1024 = 1024,
  onProgress?: (sent: number, total: number) => void
): Promise<void> {
  let blockNum = 1
  let offset = 0

  // Wait for receiver initiation
  const startByte = await transport.read(1, 30000)
  if (startByte[0] !== C && startByte[0] !== NAK) {
    throw new Error(`Expected C or NAK to start XMODEM, got 0x${startByte[0].toString(16)}`)
  }
  // NAK = receiver wants classic checksum mode, which only supports 128-byte blocks
  const useChecksum = startByte[0] === NAK
  const blockSize = useChecksum ? 128 : requestedBlockSize
  const header = blockSize === 1024 ? STX : SOH

  // Receivers repeat 'C'/NAK while waiting; discard the extras so they are not
  // mistaken for the reply to block 1
  if (transport.drain) await transport.drain(100)

  while (offset < data.length) {
    const chunk = data.subarray(offset, offset + blockSize)
    const padded = new Uint8Array(blockSize)
    padded.set(chunk)
    for (let i = chunk.length; i < blockSize; i++) padded[i] = SUB

    let retries = 0
    let acked = false
    while (retries < 10 && !acked) {
      // header(1) + block#(1) + ~block#(1) + data + checksum(1) or CRC(2)
      const packet = new Uint8Array(3 + blockSize + (useChecksum ? 1 : 2))
      packet[0] = header
      packet[1] = blockNum & 0xff
      packet[2] = 255 - (blockNum & 0xff)
      packet.set(padded, 3)

      if (useChecksum) {
        let sum = 0
        for (let i = 0; i < blockSize; i++) sum += padded[i]
        packet[packet.length - 1] = sum & 0xff
      } else {
        const crc = crc16Xmodem(padded)
        packet[packet.length - 2] = (crc >> 8) & 0xff
        packet[packet.length - 1] = crc & 0xff
      }

      await transport.write(packet)

      let resp: Uint8Array
      try {
        resp = await transport.read(1, 5000)
      } catch {
        retries++ // no reply in time: resend the block
        continue
      }
      if (resp[0] === ACK) {
        acked = true
      } else if (resp[0] === NAK) {
        retries++
      } else if (resp[0] === CAN) {
        const resp2 = await transport.read(1, 1000)
        if (resp2[0] === CAN) {
          throw new Error('XMODEM transfer cancelled by receiver')
        }
        retries++
      } else {
        retries++
      }
    }

    if (!acked) {
      throw new Error(`XMODEM block ${blockNum} failed after 10 retries`)
    }

    blockNum = (blockNum + 1) & 0xff
    offset += blockSize
    onProgress?.(Math.min(offset, data.length), data.length)
  }

  // Send EOT
  let eotRetries = 0
  while (eotRetries < 10) {
    await transport.write(new Uint8Array([EOT]))
    try {
      const resp = await transport.read(1, 5000)
      if (resp[0] === ACK) return
    } catch {
      // no reply: send EOT again
    }
    eotRetries++
  }
  throw new Error('XMODEM EOT not acknowledged')
}
