import { useLogStore } from '../store/logStore'
import { addLog } from '../storage/db'

export function useLogger(portName: string) {
  const addLogToStore = useLogStore((s) => s.addLog)

  const logRx = (data: string) => {
    const entry = {
      timestamp: new Date().toISOString(),
      data,
      direction: 'rx' as const,
      port: portName,
    }
    addLogToStore(entry)
    addLog(entry).catch(() => {})
  }

  const logTx = (data: string) => {
    const entry = {
      timestamp: new Date().toISOString(),
      data,
      direction: 'tx' as const,
      port: portName,
    }
    addLogToStore(entry)
    addLog(entry).catch(() => {})
  }

  return { logRx, logTx }
}
