import React from 'react'
import { SerialMonitor } from './components/SerialMonitor'
import { DeviceFleet } from './components/DeviceFleet'

const App: React.FC = () => {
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
      <header style={{ marginBottom: 32 }}>
        <h1 style={{ margin: 0, fontSize: 28 }}>Trace</h1>
        <p style={{ margin: '4px 0 0', color: '#888', fontSize: 14 }}>
          Browser-native serial workbench for embedded development
        </p>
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
