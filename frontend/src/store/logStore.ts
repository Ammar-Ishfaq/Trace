import { create } from 'zustand'

interface LogEntry {
  id: string
  timestamp: string
  data: string
  direction: 'rx' | 'tx'
  port: string
}

interface LogStore {
  logs: LogEntry[]
  addLog: (entry: Omit<LogEntry, 'id'>) => void
  clearLogs: () => void
}

export const useLogStore = create<LogStore>((set) => ({
  logs: [],
  addLog: (entry) =>
    set((state) => ({
      logs: [
        ...state.logs,
        { ...entry, id: `${Date.now()}-${Math.random().toString(36).slice(2)}` },
      ],
    })),
  clearLogs: () => set({ logs: [] }),
}))
