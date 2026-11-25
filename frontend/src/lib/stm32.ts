export interface ByteTransport {
  write(bytes: Uint8Array): Promise<void>
  /** Must throw if n bytes do not arrive within timeoutMs. */
  read(n: number, timeoutMs: number): Promise<Uint8Array>
}

const ACK = 0x79
const NACK = 0x1f

function xorChecksum(data: Uint8Array): number {
  let sum = 0
  for (let i = 0; i < data.length; i++) sum ^= data[i]
  return sum & 0xff
}

async function expectAck(transport: ByteTransport, timeoutMs: number): Promise<void> {
  const resp = await transport.read(1, timeoutMs)
  if (resp[0] === NACK) throw new Error('STM32 NACK received')
  if (resp[0] !== ACK) throw new Error(`STM32 unexpected response: 0x${resp[0].toString(16)}`)
}

export async function sync(transport: ByteTransport, retries = 5): Promise<void> {
  for (let i = 0; i < retries; i++) {
    await transport.write(new Uint8Array([0x7f]))
    try {
      const resp = await transport.read(1, 200)
      if (resp[0] === ACK) return
    } catch {
      // retry
    }
  }
  throw new Error('No response to 0x7F sync - is the chip in bootloader mode (BOOT0 high)? Is parity set to even?')
}

export interface Stm32Info {
  version: number
  commands: number[]
  productId: number
}

export async function getBootloaderInfo(transport: ByteTransport): Promise<Stm32Info> {
  // GET command 0x00 0xFF
  await transport.write(new Uint8Array([0x00, 0xff]))
  await expectAck(transport, 1000)
  const n = (await transport.read(1, 1000))[0]
  const buf = await transport.read(n + 1, 1000)
  const version = buf[0]
  const commands: number[] = []
  for (let i = 1; i <= n; i++) commands.push(buf[i])
  await expectAck(transport, 1000)

  // GET ID command 0x02 0xFD
  await transport.write(new Uint8Array([0x02, 0xfd]))
  await expectAck(transport, 1000)
  const idN = (await transport.read(1, 1000))[0]
  const idBuf = await transport.read(idN + 1, 1000)
  await expectAck(transport, 1000)
  let productId = 0
  if (idN >= 1) productId = (idBuf[0] << 8) | idBuf[1]

  return { version, commands, productId }
}

export async function eraseAll(transport: ByteTransport, useExtendedErase: boolean): Promise<void> {
  if (useExtendedErase) {
    await transport.write(new Uint8Array([0x44, 0xbb]))
    await expectAck(transport, 1000)
    await transport.write(new Uint8Array([0xff, 0xff, 0x00]))
    await expectAck(transport, 30000)
  } else {
    await transport.write(new Uint8Array([0x43, 0xbc]))
    await expectAck(transport, 1000)
    await transport.write(new Uint8Array([0xff, 0x00]))
    await expectAck(transport, 30000)
  }
}

export async function writeMemory(transport: ByteTransport, address: number, data: Uint8Array): Promise<void> {
  await transport.write(new Uint8Array([0x31, 0xce]))
  await expectAck(transport, 1000)

  const addrBytes = new Uint8Array([
    (address >> 24) & 0xff,
    (address >> 16) & 0xff,
    (address >> 8) & 0xff,
    address & 0xff,
  ])
  await transport.write(addrBytes)
  await transport.write(new Uint8Array([xorChecksum(addrBytes)]))
  await expectAck(transport, 1000)

  const chunkSize = data.length > 256 ? 256 : data.length
  const chunk = data.subarray(0, chunkSize)
  const padded = new Uint8Array(Math.ceil(chunkSize / 4) * 4)
  padded.set(chunk)
  for (let i = chunkSize; i < padded.length; i++) padded[i] = 0xff

  const lenByte = (padded.length - 1) & 0xff
  await transport.write(new Uint8Array([lenByte]))
  await transport.write(padded)
  await transport.write(new Uint8Array([xorChecksum(new Uint8Array([lenByte, ...Array.from(padded)]))]))
  await expectAck(transport, 5000)
}

export async function readMemory(transport: ByteTransport, address: number, length: number): Promise<Uint8Array> {
  await transport.write(new Uint8Array([0x11, 0xee]))
  await expectAck(transport, 1000)

  const addrBytes = new Uint8Array([
    (address >> 24) & 0xff,
    (address >> 16) & 0xff,
    (address >> 8) & 0xff,
    address & 0xff,
  ])
  await transport.write(addrBytes)
  await transport.write(new Uint8Array([xorChecksum(addrBytes)]))
  await expectAck(transport, 1000)

  const lenByte = ((length - 1) & 0xff)
  await transport.write(new Uint8Array([lenByte]))
  await transport.write(new Uint8Array([lenByte ^ 0xff]))
  await expectAck(transport, 1000)

  const buf = await transport.read(length, 5000)
  return buf
}

export async function go(transport: ByteTransport, address: number): Promise<void> {
  await transport.write(new Uint8Array([0x21, 0xde]))
  await expectAck(transport, 1000)

  const addrBytes = new Uint8Array([
    (address >> 24) & 0xff,
    (address >> 16) & 0xff,
    (address >> 8) & 0xff,
    address & 0xff,
  ])
  await transport.write(addrBytes)
  await transport.write(new Uint8Array([xorChecksum(addrBytes)]))
  await expectAck(transport, 1000)
}

export async function flashImage(
  transport: ByteTransport,
  image: Uint8Array,
  startAddress: number,
  opts: {
    eraseAll?: boolean
    verify?: boolean
    runAfter?: boolean
    onProgress?: (phase: 'write' | 'verify', done: number, total: number) => void
    onLog?: (msg: string) => void
  }
): Promise<{ written: number; verified: boolean }> {
  await sync(transport)
  const info = await getBootloaderInfo(transport)
  const hasExtendedErase = info.commands.includes(0x44)
  opts.onLog?.(
    `Bootloader v${info.version >> 4}.${info.version & 0xf}, product ID 0x${info.productId.toString(16).padStart(3, '0')}`
  )

  if (opts.eraseAll) {
    opts.onLog?.(`Erasing flash (${hasExtendedErase ? 'extended erase' : 'legacy erase'})...`)
    await eraseAll(transport, hasExtendedErase)
  }
  opts.onLog?.('Writing...')

  let offset = 0
  let addr = startAddress
  while (offset < image.length) {
    const chunk = image.subarray(offset, offset + 256)
    await writeMemory(transport, addr, chunk)
    offset += chunk.length
    addr += chunk.length
    opts.onProgress?.('write', offset, image.length)
  }

  let verified = false
  if (opts.verify) {
    offset = 0
    addr = startAddress
    while (offset < image.length) {
      const chunkLen = Math.min(256, image.length - offset)
      const read = await readMemory(transport, addr, chunkLen)
      for (let i = 0; i < chunkLen; i++) {
        if (read[i] !== image[offset + i]) {
          throw new Error(`Verify failed at address 0x${(addr + i).toString(16)}`)
        }
      }
      offset += chunkLen
      addr += chunkLen
      opts.onProgress?.('verify', offset, image.length)
    }
    verified = true
  }

  if (opts.runAfter) {
    await go(transport, startAddress)
  }

  return { written: offset, verified }
}
