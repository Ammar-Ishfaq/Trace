import React, { useState } from 'react'
import { SerialMonitor } from './components/SerialMonitor'
import { DeviceFleet } from './components/DeviceFleet'
import { MemoryProfiler } from './components/MemoryProfiler'
import { OTAUpdate } from './components/OTAUpdate'
import { ProtocolDecoder } from './components/ProtocolDecoder'
import { ProtocolPlayground } from './components/ProtocolPlayground'
import { Logo } from './components/Logo'

const REPO_URL = 'https://github.com/Ammar-Ishfaq/Trace'

const App: React.FC = () => {
  const [selectedDeviceId, setSelectedDeviceId] = useState<number | null>(null)

  return (
    <div className="app-shell">
      <header className="app-topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Logo size={24} />
          <span style={{ fontWeight: 700, fontSize: 16, letterSpacing: '-0.01em' }}>Trace</span>
          <span className="muted" style={{ fontSize: 13 }}>Serial workbench</span>
        </div>
        <div className="pill">Local-first · data stays in your browser</div>
      </header>

      <main className="app-main">
        <div className="app-grid">
          <div className="flex flex-col min-w-0" style={{ gap: 16 }}>
            <SerialMonitor />
            {selectedDeviceId && (
              <div className="flex" style={{ gap: 16 }}>
                <MemoryProfiler deviceId={selectedDeviceId} />
                <OTAUpdate deviceId={selectedDeviceId} />
              </div>
            )}
            <ProtocolDecoder />
          </div>
          <aside className="flex flex-col min-w-0" style={{ gap: 16 }}>
            <DeviceFleet onDeviceSelect={(id) => setSelectedDeviceId(id)} selectedDeviceId={selectedDeviceId} />
            <ProtocolPlayground />
          </aside>
        </div>
      </main>

      <footer className="app-footer">
        <span>
          Built by{' '}
          <a href="https://github.com/Ammar-Ishfaq" target="_blank" rel="noreferrer">Ammar Ishfaq</a>
        </span>
        <span className="dot">·</span>
        <span>Powered by WebSerial, IndexedDB &amp; React</span>
        <span className="dot">·</span>
        <span>
          Open source under{' '}
          <a href={`${REPO_URL}/blob/main/LICENSE`} target="_blank" rel="noreferrer">GPL-3.0</a>
        </span>
        <span className="dot">·</span>
        <a href={REPO_URL} target="_blank" rel="noreferrer">GitHub</a>
      </footer>
    </div>
  )
}

export default App
