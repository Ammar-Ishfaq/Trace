import Dexie, { type Table } from 'dexie'

export interface Device {
  id?: number
  name: string
  port: string
  firmwareVersion?: string
  elfPath?: string
  status: string
  lastSeen?: Date
  createdAt?: Date
}

export interface LogEntry {
  id?: number
  timestamp: string
  data: string
  direction: 'rx' | 'tx'
  port: string
  createdAt?: Date
}

export interface Metric {
  id?: number
  deviceId: number
  // undefined = the device did not report this value
  ramUsage?: number
  heapUsage?: number
  cpuLoad?: number
  timestamp: Date
}

export interface ProtocolSequence {
  id?: number
  name: string
  description?: string
  commands: string
  createdAt?: Date
}

export interface FirmwareBlob {
  id?: number
  deviceId: number
  filename: string
  data: Uint8Array
  version: string
  createdAt?: Date
}

export interface ElfBlob {
  id?: number
  deviceId: number
  filename: string
  data: Uint8Array
  createdAt?: Date
}

class TraceDB extends Dexie {
  devices!: Table<Device, number>
  logs!: Table<LogEntry, number>
  metrics!: Table<Metric, number>
  protocolSequences!: Table<ProtocolSequence, number>
  firmware!: Table<FirmwareBlob, number>
  elfs!: Table<ElfBlob, number>

  constructor() {
    super('trace')
    this.version(1).stores({
      devices: '++id, name, port, status',
      logs: '++id, timestamp, direction, port',
      metrics: '++id, deviceId, timestamp',
      protocolSequences: '++id, name',
      firmware: '++id, deviceId, filename',
      elfs: '++id, deviceId, filename',
    })
  }
}

export const db = new TraceDB()

// Device CRUD
export async function getDevices(): Promise<Device[]> {
  return db.devices.toArray() // primary-key (insertion) order
}

export async function addDevice(device: Omit<Device, 'id'>): Promise<number> {
  return db.devices.add({ createdAt: new Date(), ...device } as Device)
}

export async function updateDevice(id: number, changes: Partial<Device>): Promise<void> {
  await db.devices.update(id, changes)
}

export async function deleteDevice(id: number): Promise<void> {
  await db.devices.delete(id)
}

// Log CRUD
export async function getLogs(limit = 100, offset = 0): Promise<LogEntry[]> {
  return db.logs.orderBy('timestamp').reverse().offset(offset).limit(limit).toArray()
}

export async function addLog(entry: Omit<LogEntry, 'id'>): Promise<number> {
  return db.logs.add(entry as LogEntry)
}

export async function clearLogs(): Promise<void> {
  await db.logs.clear()
}

// Metrics CRUD
export async function getMetrics(deviceId: number, limit = 100): Promise<Metric[]> {
  return db.metrics.where('deviceId').equals(deviceId).reverse().limit(limit).toArray()
}

export async function addMetric(metric: Omit<Metric, 'id'>): Promise<number> {
  return db.metrics.add(metric as Metric)
}

export async function deleteMetrics(deviceId: number): Promise<void> {
  await db.metrics.where('deviceId').equals(deviceId).delete()
}

// Protocol Sequences CRUD
export async function getProtocolSequences(): Promise<ProtocolSequence[]> {
  return db.protocolSequences.toArray() // primary-key (insertion) order
}

export async function addProtocolSequence(seq: Omit<ProtocolSequence, 'id'>): Promise<number> {
  return db.protocolSequences.add({ createdAt: new Date(), ...seq } as ProtocolSequence)
}

export async function deleteProtocolSequence(id: number): Promise<void> {
  await db.protocolSequences.delete(id)
}

// Firmware CRUD
export async function getFirmware(deviceId: number): Promise<FirmwareBlob[]> {
  return db.firmware.where('deviceId').equals(deviceId).reverse().sortBy('createdAt')
}

export async function addFirmware(fw: Omit<FirmwareBlob, 'id'>): Promise<number> {
  return db.firmware.add({ createdAt: new Date(), ...fw } as FirmwareBlob)
}

// ELF CRUD
export async function getElfs(deviceId: number): Promise<ElfBlob[]> {
  return db.elfs.where('deviceId').equals(deviceId).toArray()
}

export async function getElfForDevice(deviceId: number): Promise<ElfBlob | undefined> {
  return db.elfs.where('deviceId').equals(deviceId).first()
}

export async function addElf(elf: Omit<ElfBlob, 'id'>): Promise<number> {
  return db.elfs.add(elf as ElfBlob)
}

export async function deleteElf(id: number): Promise<void> {
  await db.elfs.delete(id)
}

export async function deleteElfByDevice(deviceId: number): Promise<void> {
  await db.elfs.where('deviceId').equals(deviceId).delete()
}

export async function replaceElfForDevice(elf: Omit<ElfBlob, 'id'>): Promise<number> {
  await db.elfs.where('deviceId').equals(elf.deviceId).delete()
  return db.elfs.add(elf as ElfBlob)
}
