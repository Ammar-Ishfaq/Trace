<p align="center">
  <img src="frontend/public/favicon.svg" width="72" alt="Trace logo" />
</p>

# Trace

A browser-based serial workbench for embedded developers. Local-first: your data stays in your browser via IndexedDB. No accounts, no cloud lock-in.

## Features

- **Serial Monitor** - Connect to USB-UART devices via WebSerial (Chrome/Edge). Live RX/TX log viewer with timestamps and filtering.
- **Device Fleet** - Register and manage devices locally.
- **Protocol Decoder** - Decode raw hex bytes for Modbus RTU, CAN Bus, and BLE GATT frames. Runs entirely client-side.
- **Protocol Playground** - Build command sequences and auto-generate C code. Saved locally.
- **Memory Profiler** - View historical RAM/heap/CPU metrics per device, stored locally. (Agent-to-UI streaming is not wired up yet.)
- **OTA Update** - Store firmware binaries locally; deploy simulation for UI testing (Simulated).
- **ELF Symbolization** - Simulated address-to-source-line lookup for crash debugging (Simulated).

## Browser Support

- **Chrome / Edge** (required for WebSerial API)
- Firefox and Safari can use the non-serial tools (Protocol Decoder, Playground) but cannot connect to devices.

## Quick Start

### Frontend only (recommended)

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173 in Chrome/Edge.

### Optional: Agent + Relay

Experimental: the agent bridges a local serial port to a WebSocket relay that listens on `127.0.0.1:3000` only. The web UI does not consume the relay yet; this is groundwork for headless/remote setups. Set `ALLOWED_ORIGINS` to control which browser origins may connect.

```bash
# Terminal 1 - Start the WebSocket relay
cd backend
npm install
npm run dev

# Terminal 2 - Start the Python serial bridge
cd agent
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python src/agent.py --port /dev/ttyUSB0 --baud 115200
```

## Project Structure

```
trace/
├── frontend/          # React + Vite + TypeScript (port 5173)
│   └── src/
│       ├── components/
│       │   ├── SerialMonitor.tsx
│       │   ├── LogViewer.tsx
│       │   ├── DeviceFleet.tsx
│       │   ├── MemoryProfiler.tsx
│       │   ├── OTAUpdate.tsx
│       │   ├── ProtocolDecoder.tsx
│       │   ├── ProtocolPlayground.tsx
│       ├── storage/
│       │   └── db.ts              # Dexie IndexedDB layer
│       ├── lib/
│       │   └── decoders.ts        # Modbus/CAN/BLE decoders
│       ├── hooks/
│       │   ├── useSerial.ts
│       │   └── useLogger.ts
│       ├── store/
│       │   └── logStore.ts
│       └── App.tsx
├── backend/           # Optional Express WebSocket relay (port 3000)
│   └── src/
│       └── index.ts
├── agent/             # Python serial bridge
│   ├── src/agent.py
│   └── requirements.txt
└── LICENSE
```

## Contributing

1. Fork the repository
2. Create a feature branch: `git checkout -b feature/my-feature`
3. Commit your changes
4. Push to the branch and open a Pull Request

Please keep the frontend local-first: avoid adding server-side state requirements.

## License

Trace is licensed under the [GNU General Public License v3.0](LICENSE) (GPL-3.0-only).
You may use, modify and redistribute it, but distributed modified versions must also be released under GPL-3.0 with their source code.
