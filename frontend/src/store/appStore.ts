import { create } from 'zustand'

interface AppState {
  selectedDeviceId: number | null
  setSelectedDeviceId: (id: number | null) => void
}

export const useAppStore = create<AppState>((set) => ({
  selectedDeviceId: null,
  setSelectedDeviceId: (id) => set({ selectedDeviceId: id }),
}))
