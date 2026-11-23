# EmbedOps — MVP

A working proof-of-concept for a cloud-native serial workbench for embedded developers.

## What Works Right Now

- **Frontend** — React + WebSerial API. Connect to a USB-UART device from Chrome/Edge, view live RX/TX logs with timestamps, filter, and clear.
- **Backend** — Express + SQLite. REST API for log persistence (`POST/GET /api/logs`), health check, and a WebSocket relay for real-time streaming.
- **Agent** — Python daemon (`pyserial` + `websockets`) that bridges a local serial port to the backend WebSocket when browser WebSerial is unavailable.
- **Type-checking** — Both frontend and backend compile with zero TypeScript errors.

## Project Structure

```
our_project_name_and_stuff/
├── frontend/          # React + Vite + TypeScript (port 5173)
│   └── src/
│       ├── components/
│       │   ├── SerialMonitor.tsx   # Main serial UI
│       │   └── LogViewer.tsx       # Filterable log table
│       ├── hooks/
│       │   ├── useSerial.ts        # WebSerial API hook
│       │   └── useLogger.ts        # Log store helper
│       ├── store/
│       │   └── logStore.ts         # Zustand state
│       ├── types/
│       │   └── webserial.d.ts      # WebSerial type declarations
│       ├── App.tsx
│       └── main.tsx
├── backend/           # Express + SQLite (port 3000)
│   └── src/
│       ├── index.ts                # Server + WS relay
│       ├── db.ts                   # SQLite schema
│       └── routes/
│           └── logs.ts             # Log CRUD
├── agent/             # Python serial bridge
│   ├── src/agent.py
│   └── requirements.txt
├── infra/
│   └── docker-compose.dev.yml      # Postgres, Redis, MinIO
└── docs/
    └── EmbedOps_Product_Overview.pdf
```

## Prerequisites

- Node.js 20+ and npm
- Python 3.11+ (for agent only)
- Chrome or Edge (WebSerial is not in Firefox/Safari)
- A USB-UART adapter or dev board (optional — UI works without hardware)

## Quick Start

### 1. Start the backend

```bash
cd backend
npm install
npm run dev
```

Backend runs on http://localhost:3000

### 2. Start the frontend (new terminal)

```bash
cd frontend
npm install
npm run dev
```

Frontend runs on http://localhost:5173

### 3. (Optional) Start the Python agent

For boards that cannot use WebSerial, or headless servers:

```bash
cd agent
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python src/agent.py --port /dev/ttyUSB0 --baud 115200
```

## Using the Serial Workbench

1. Open http://localhost:5173 in Chrome/Edge.
2. Select baud rate (default 115200).
3. Click **Connect Port** — Chrome will prompt you to select a USB serial device.
4. RX data appears in green, TX data in blue.
5. Type commands in the input box and press Enter or **Send**.

## What Is NOT Built Yet

- Cloud sync (logs are in-memory only on frontend; backend SQLite is ready)
- Authentication / user accounts
- Crash detection & symbolization
- Fleet dashboard
- OTA updates
- Protocol decoders (Modbus, etc.)
- AI Copilot
- Team/sharing features

These are Phase 2–4 features per the business plan.

## License

MIT
