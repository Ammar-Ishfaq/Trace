import { useSerialStore } from '../store/serialStore'

export function useSerial() {
  return {
    isConnected: useSerialStore((s) => s.isConnected),
    port: useSerialStore((s) => s.port),
    error: useSerialStore((s) => s.error),
    busy: useSerialStore((s) => s.busy),
    connect: useSerialStore((s) => s.connect),
    disconnect: useSerialStore((s) => s.disconnect),
    send: useSerialStore((s) => s.send),
    subscribeLines: useSerialStore((s) => s.subscribeLines),
    acquireExclusive: useSerialStore((s) => s.acquireExclusive),
    releaseExclusive: useSerialStore((s) => s.releaseExclusive),
  }
}
