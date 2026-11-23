#!/usr/bin/env python3
"""
EmbedOps Agent — Local serial bridge

Reads from a USB-UART port and forwards data to the EmbedOps backend
via WebSocket. Can also receive commands from the backend and write
them to the serial port.

Usage:
    python -m agent --port /dev/ttyUSB0 --baud 115200 --backend ws://localhost:3000/ws
"""
import argparse
import asyncio
import json
import sys

import serial
import websockets


async def agent_loop(port: str, baud: int, backend_url: str):
    try:
        ser = serial.Serial(port, baud, timeout=0.1)
        print(f"Opened {port} at {baud} baud")
    except serial.SerialException as e:
        print(f"Failed to open serial port: {e}", file=sys.stderr)
        sys.exit(1)

    async with websockets.connect(backend_url) as ws:
        print(f"Connected to backend {backend_url}")

        async def read_serial():
            while True:
                try:
                    data = ser.read(ser.in_waiting or 1)
                    if data:
                        payload = {
                            "type": "serial",
                            "direction": "rx",
                            "port": port,
                            "data": data.decode("utf-8", errors="replace"),
                            "timestamp": asyncio.get_event_loop().time(),
                        }
                        await ws.send(json.dumps(payload))
                except Exception as e:
                    print(f"Serial read error: {e}", file=sys.stderr)
                    break
                await asyncio.sleep(0.01)

        async def read_ws():
            async for message in ws:
                try:
                    cmd = json.loads(message)
                    if cmd.get("type") == "command" and cmd.get("port") == port:
                        to_send = cmd.get("data", "")
                        ser.write(to_send.encode("utf-8"))
                        print(f"TX → {to_send.strip()}")
                except Exception as e:
                    print(f"WS parse error: {e}", file=sys.stderr)

        await asyncio.gather(read_serial(), read_ws())


def main():
    parser = argparse.ArgumentParser(description="EmbedOps Serial Agent")
    parser.add_argument("--port", default="/dev/ttyUSB0", help="Serial port (e.g., COM3, /dev/ttyACM0)")
    parser.add_argument("--baud", type=int, default=115200, help="Baud rate")
    parser.add_argument("--backend", default="ws://localhost:3000/ws", help="Backend WebSocket URL")
    args = parser.parse_args()

    try:
        asyncio.run(agent_loop(args.port, args.baud, args.backend))
    except KeyboardInterrupt:
        print("\nAgent stopped.")


if __name__ == "__main__":
    main()
