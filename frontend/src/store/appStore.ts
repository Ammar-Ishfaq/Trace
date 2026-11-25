import { create } from 'zustand'

interface AppState {
  selectedDeviceId: number | null
  setSelectedDeviceId: (id: number | null) => void
  elfVersion: number
  bumpElfVersion: () => void
}

export const useAppStore = create<AppState>((set) => ({
  selectedDeviceId: null,
  setSelectedDeviceId: (id) => set({ selectedDeviceId: id }),
  elfVersion: 0,
  bumpElfVersion: () => set((state) => ({ elfVersion: state.elfVersion + 1 })),
}))
