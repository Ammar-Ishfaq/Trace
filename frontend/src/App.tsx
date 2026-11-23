import React, { useState } from 'react'
import { SerialMonitor } from './components/SerialMonitor'
import { DeviceFleet } from './components/DeviceFleet'
import { AuthPage } from './components/AuthPage'
import { useAuthStore } from './store/authStore'

const App: React.FC = () => {
  const { token, logout } = useAuthStore()
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login')

  if (!token) {
    return (
      <div style={{ 
        minHeight: '100vh', 
        background: '#121212', 
        color: '#eee', 
        fontFamily: 'system-ui, sans-serif',
        padding: 24 
      }}>
        <header style={{ textAlign: 'center', marginBottom: 48 }}>
          <h1 style={{ fontSize: 32, margin: 0 }}>Trace</h1>
          <p style={{ color: '#888' }}>Secure embedded observability</p>
        </header>
        <AuthPage 
          mode={authMode} 
          onSuccess={() => {}} 
        />
        <div style={{ textAlign: 'center', marginTop: 16 }}>
          <button 
            onClick={() => setAuthMode(authMode === 'login' ? 'signup' : 'login')} 
            style={{ background: 'none', border: 'none', color: '#888', cursor: 'pointer', textDecoration: 'underline' }}
          >
            {authMode === 'login' ? 'Need an account? Sign up' : 'Already have an account? Login'}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        background: '#121212',
        color: '#eee',
        padding: 24,
        fontFamily: 'system-ui, -apple-system, sans-serif',
      }}
    >
      <header style={{ marginBottom: 32, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 28 }}>Trace</h1>
          <p style={{ margin: '4px 0 0', color: '#888', fontSize: 14 }}>
            Browser-native serial workbench for embedded development
          </p>
        </div>
        <button 
          onClick={logout} 
          style={{ background: '#333', color: '#fff', border: 'none', padding: '6px 12px', borderRadius: 4, cursor: 'pointer' }}
        >
          Logout
        </button>
      </header>
      
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 350px', gap: 24 }}>
        <main>
          <SerialMonitor />
        </main>
        <aside>
          <DeviceFleet />
        </aside>
      </div>
    </div>
  )
}

export default App
