import React from 'react'
import { SerialMonitor } from './components/SerialMonitor'
import { DeviceFleet } from './components/DeviceFleet'
import { MemoryProfiler } from './components/MemoryProfiler'
import { FirmwareFlash } from './components/FirmwareFlash'
import { ProtocolDecoder } from './components/ProtocolDecoder'
import { ProtocolPlayground } from './components/ProtocolPlayground'
import { Logo } from './components/Logo'
import { useAppStore } from './store/appStore'

import { MemoryMap } from './components/MemoryMap'

const REPO_URL = 'https://github.com/Ammar-Ishfaq/Trace'

const App: React.FC = () => {
  const selectedDeviceId = useAppStore((s) => s.selectedDeviceId)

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
                <MemoryProfiler />
                <FirmwareFlash />
              </div>
            )}
            <ProtocolDecoder />
          </div>
          <aside className="flex flex-col min-w-0" style={{ gap: 16 }}>
            <DeviceFleet />
            {selectedDeviceId && <MemoryMap />}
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
        <span>Powered by WebSerial, IndexedDB & React</span>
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
