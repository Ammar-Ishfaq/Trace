import { create } from 'zustand'

interface UserState {
  token: string | null
  userId: number | null
  setAuth: (token: string, userId: number) => void
  logout: () => void
}

export const useAuthStore = create<UserState>((set) => ({
  token: localStorage.getItem('trace_token'),
  userId: localStorage.getItem('trace_userId') ? Number(localStorage.getItem('trace_userId')) : null,
  setAuth: (token, userId) => {
    localStorage.setItem('trace_token', token)
    localStorage.setItem('trace_userId', userId.toString())
    set({ token, userId })
  },
  logout: () => {
    localStorage.removeItem('trace_token')
    localStorage.removeItem('trace_userId')
    set({ token: null, userId: null })
  },
}))
