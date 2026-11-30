<p align="center">
  <img src="frontend/public/favicon.svg" width="72" alt="Trace logo" />
</p>

# Trace

A browser-based serial workbench for embedded developers. Local-first: your data stays in your browser via IndexedDB. No accounts, no cloud lock-in.

**▶ Try it live: [ammar-ishfaq.github.io/Trace](https://ammar-ishfaq.github.io/Trace/)** (Chrome or Edge, nothing to install)

## Features

- **Memory Map** - Static flash and RAM usage analysis from your device .elf file. Works for any board with no firmware change and no hardware connection. Shows per-region breakdowns, largest functions and variables, and build-time memory totals.
- **Serial Monitor** - Connect to USB-UART devices via WebSerial (Chrome/Edge). Live RX/TX log viewer with timestamps and filtering.
- **Device Fleet** - Register and manage devices locally.
- **Protocol Decoder** - Decode raw hex bytes for Modbus RTU, CAN Bus, and BLE GATT frames. Runs entirely client-side.
- **Protocol Playground** - Build command sequences and auto-generate C code. Saved locally.
- **Memory Profiler** - View live and historical RAM/heap metrics per device from `@trace` lines on the serial stream, plus CPU load when your firmware sends a `cpu=` value (TraceMonitor does not; see [Metrics](#metrics-manual--generic-firmware)). Stored in IndexedDB.
- **Firmware Flash** - Flash ESP32 family and ESP8266/NodeMCU (esptool-js), STM32 (AN3155 UART bootloader), or generic XMODEM devices directly over WebSerial.
- **Crash Symbolization** - Load your device .elf to resolve backtrace addresses to function names automatically from serial output.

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

## Device integration

### TraceMonitor library

[TraceMonitor](https://github.com/Ammar-Ishfaq/TraceMonitor) is a separate, Apache-2.0 licensed Arduino / PlatformIO library for ESP8266 and ESP32 (so it can be used in closed-source firmware, while the Trace app itself is GPL-3.0). Add it to your firmware and Trace shows live RAM, heap, stack, loop timing and uptime.

**PlatformIO (zero code)**
```ini
lib_deps = https://github.com/Ammar-Ishfaq/TraceMonitor.git#v0.1.0
build_flags = -D TRACE_MONITOR_AUTO=1
```
No source changes: the library starts itself and stays silent until your sketch calls `Serial.begin()`.

**Arduino IDE (2-line manual)**
Download the ZIP from the [TraceMonitor releases](https://github.com/Ammar-Ishfaq/TraceMonitor/releases), add it via *Sketch → Include Library → Add .ZIP Library*, then add:
```cpp
#include <TraceMonitor.h>
void setup() {
  Serial.begin(115200);
  TraceMonitor.begin();
}
```

**Disable for release builds**
Compile the library away to empty no-ops with zero flash/RAM cost:
```ini
build_flags = -D TRACE_MONITOR=0
```

The Trace app (frontend + backend) remains licensed under GPL-3.0-only. TraceMonitor is Apache-2.0 so you can embed it in proprietary firmware without GPL obligations.

### Metrics (manual / generic firmware)

Send lines like `@trace ram=48.2 heap=31.0 cpu=12.5` over serial. Trace parses them automatically and updates the live chart. All keys are optional; `cpu` is only charted if your firmware measures and sends it.

C snippets:
```c
// ESP-IDF / FreeRTOS
printf("@trace heap_free=%u heap_total=%u cpu=%.1f\n",
  (unsigned)esp_get_free_heap_size(),
  (unsigned)heap_caps_get_total_size(MALLOC_CAP_DEFAULT),
  cpu_percent);

// Generic bare-metal
printf("@trace ram=%.1f heap=%.1f cpu=%.1f\n",
  ram_pct, heap_pct, cpu_pct);
```

### Crash symbolization
Load the device .elf in the Debug Symbols card. Trace automatically resolves addresses in backtraces and register dumps for:
- ESP32: `Backtrace: 0x400d1a2b:0x3ffb1234 ...`
- Generic: `PC : 0x...`, `LR : 0x...`, and any `0xXXXXXXXX` token in panic lines.

### Memory Map
Load the device .elf in the Debug Symbols card to see a static memory breakdown. It reads section headers and symbols from the ELF and shows:
- **Flash and RAM usage by region** - how much each region (e.g. DRAM, IRAM, Flash IROM/DROM) is used, with progress bars for known-size regions.
- **Largest functions and variables** - top symbols sorted by size, with C++ demangling.
- **Architecture detection** - ESP8266, ESP32, ARM Cortex-M, and RISC-V are supported. Region sizes are known for ESP8266 and ESP32 (approximate); for ARM Cortex-M you can enter flash / SRAM sizes once per device and they are saved in localStorage.

No firmware change or hardware connection is required - the analysis is entirely from the .elf file.

### Firmware flashing

**ESP32 family**
- Uses esptool-js under the hood.
- Default offsets: app `0x10000`, bootloader `0x1000` (ESP32/ESP32-S2) or `0x0` (S3/C2/C3/C6/H2), partitions `0x8000`.
- ESP8266 / NodeMCU: flash the single firmware `.bin` at `0x0` (use the "ESP8266 (0x0)" preset). Trace refuses to write an ESP8266 image anywhere else.
- Select baud 460800 (default) or 921600.

**STM32**
- Uses the built-in ROM UART bootloader (AN3155).
- Requires even parity (`8E1`).
- Hold BOOT0 high and press RESET before flashing, or enable Auto-enter bootloader if your board wires DTR/RTS to BOOT0/RESET.
- Input must be a `.bin` file; convert `.hex`/`.elf` to `.bin` first.
- Default start address: `0x08000000`.

**Generic XMODEM**
- Supports XMODEM-CRC (128-byte blocks) and XMODEM-1K (1024-byte blocks).
- Send an optional bootloader command (e.g. `update`) before waiting for the receiver's `C`.

## Project Structure

```
trace/
├── frontend/          # React + Vite + TypeScript (port 5173)
│   └── src/
│       ├── components/
│       │   ├── SerialMonitor.tsx
│       │   ├── LogViewer.tsx
│       │   ├── DeviceFleet.tsx
│       │   ├── MemoryMap.tsx         # Static memory analysis UI
│       │   ├── MemoryProfiler.tsx
│       │   ├── FirmwareFlash.tsx
│       │   ├── ProtocolDecoder.tsx
│       │   ├── ProtocolPlayground.tsx
│       ├── storage/
│       │   └── db.ts              # Dexie IndexedDB layer
│       ├── lib/
│       │   ├── decoders.ts        # Modbus/CAN/BLE decoders
│       │   ├── metrics.ts         # @trace metrics parser
│       │   ├── elf.ts             # ELF32/64 symbol reader
│       │   ├── memmap.ts          # ELF memory map analysis
│       │   ├── stm32.ts           # STM32 ROM bootloader protocol
│       │   └── xmodem.ts          # XMODEM-CRC/1K sender
│       ├── hooks/
│       │   ├── useSerial.ts
│       │   └── useLogger.ts
│       ├── store/
│       │   ├── logStore.ts
│       │   ├── serialStore.ts     # Shared WebSerial state (Zustand)
│       │   └── appStore.ts        # Selected device state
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
