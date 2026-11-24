import React, { useState } from 'react'
import { SerialMonitor } from './components/SerialMonitor'
import { DeviceFleet } from './components/DeviceFleet'
import { MemoryProfiler } from './components/MemoryProfiler'
import { OTAUpdate } from './components/OTAUpdate'
import { ProtocolDecoder } from './components/ProtocolDecoder'
import { ProtocolPlayground } from './components/ProtocolPlayground'
import { AICopilot } from './components/AICopilot'

const App: React.FC = () => {
  const [selectedDeviceId, setSelectedDeviceId] = useState<number | null>(null)

  return (
    <div style={{ minHeight: '100vh', background: '#121212', color: '#eee', padding: 24, fontFamily: 'system-ui, sans-serif' }}>
      <header style={{ marginBottom: 32, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 28 }}>Trace</h1>
          <p style={{ margin: '4px 0 0', color: '#888', fontSize: 14 }}>Browser-native serial workbench</p>
        </div>
      </header>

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
          <AICopilot />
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
