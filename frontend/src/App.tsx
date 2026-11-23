import React, { useState, useEffect } from 'react'
import { SerialMonitor } from './components/SerialMonitor'
import { DeviceFleet } from './components/DeviceFleet'
import { AuthPage } from './components/AuthPage'
import { MemoryProfiler } from './components/MemoryProfiler'
import { OTAUpdate } from './components/OTAUpdate'
import { ProtocolDecoder } from './components/ProtocolDecoder'
import { ProtocolPlayground } from './components/ProtocolPlayground'
import { useAuthStore } from './store/authStore'

const App: React.FC = () => {
  const { token, logout, setAuth } = useAuthStore()
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login')
  const [selectedDeviceId, setSelectedDeviceId] = useState<number | null>(null)

  useEffect(() => {
    const t = localStorage.getItem('trace_token')
    const id = localStorage.getItem('trace_userId')
    if (t && id) {
      setAuth(t, Number(id))
    }
  }, [setAuth])

  if (!token) {
    return (
      <div style={{ minHeight: '100vh', background: '#121212', color: '#eee', fontFamily: 'system-ui, sans-serif', padding: 24 }}>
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
    <div style={{ minHeight: '100vh', background: '#121212', color: '#eee', padding: 24, fontFamily: 'system-ui, sans-serif' }}>
      <header style={{ marginBottom: 32, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 28 }}>Trace</h1>
          <p style={{ margin: '4px 0 0', color: '#888', fontSize: 14 }}>Browser-native serial workbench</p>
        </div>
        <button 
          onClick={logout} 
          style={{ background: '#333', color: '#fff', border: 'none', padding: '6px 12px', borderRadius: 4, cursor: 'pointer', fontSize: 13 }}
        >
          Logout
        </button>
      </header>
      
      {/* Responsive grid: sidebar collapses on narrow screens */}
      <div style={{ 
        display: 'grid', 
        gridTemplateColumns: 'minmax(0, 1fr) 360px', 
        gap: 24,
        maxWidth: '100%',
        overflow: 'hidden'
      }}>
        <main style={{ display: 'flex', flexDirection: 'column', gap: 24, minWidth: 0 }}>
          <SerialMonitor />
          {selectedDeviceId && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 24 }}>
              <MemoryProfiler deviceId={selectedDeviceId} />
              <OTAUpdate deviceId={selectedDeviceId} />
            </div>
          )}
          <ProtocolDecoder />
        </main>
        <aside style={{ display: 'flex', flexDirection: 'column', gap: 24, minWidth: 0 }}>
          <DeviceFleet onDeviceSelect={(id) => setSelectedDeviceId(id)} />
          <ProtocolPlayground />
        </aside>
      </div>
    </div>
  )
}

export default App
