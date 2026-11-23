import { useLogStore } from '../store/logStore'

export function useLogger(portName: string) {
  const addLog = useLogStore((s) => s.addLog)

  const logRx = (data: string) => {
    addLog({
      timestamp: new Date().toISOString(),
      data,
      direction: 'rx',
      port: portName,
    })
  }

  const logTx = (data: string) => {
    addLog({
      timestamp: new Date().toISOString(),
      data,
      direction: 'tx',
      port: portName,
    })
  }

  return { logRx, logTx }
}
