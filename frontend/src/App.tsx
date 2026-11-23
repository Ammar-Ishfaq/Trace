import React from 'react'
import { SerialMonitor } from './components/SerialMonitor'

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
      <header style={{ marginBottom: 24 }}>
        <h1 style={{ margin: 0, fontSize: 28 }}>EmbedOps</h1>
        <p style={{ margin: '4px 0 0', color: '#888', fontSize: 14 }}>
          Cloud-native serial workbench for embedded development
        </p>
      </header>
      <SerialMonitor />
    </div>
  )
}

export default App
