import React, { useState, useEffect, useCallback, useRef } from 'react'
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import { useSerialStore } from '../store/serialStore'
import { useAppStore } from '../store/appStore'
import { getMetrics, addMetric, deleteMetrics } from '../storage/db'
import { parseMetricsLine } from '../lib/metrics'

interface MetricPoint {
  timestamp: string
  ramUsage?: number
  heapUsage?: number
  cpuLoad?: number
  extra?: Record<string, number>
}

function formatBytes(val: number): string {
  if (val >= 1024 * 1024) return (val / (1024 * 1024)).toFixed(1) + ' MB'
  if (val >= 1024) return (val / 1024).toFixed(1) + ' KB'
  return val + ' B'
}

function formatUptime(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600)
  const m = Math.floor((totalSeconds % 3600) / 60)
  return `${h}h ${m.toString().padStart(2, '0')}m`
}

function formatExtras(extra: Record<string, number>): string {
  const parts: string[] = []
  if (extra.heap_min_free != null) {
    parts.push(`Min free heap ${formatBytes(extra.heap_min_free)}`)
  }
  if (extra.heap_max_block != null) {
    parts.push(`Largest block ${formatBytes(extra.heap_max_block)}`)
  }
  if (extra.heap_frag != null) {
    parts.push(`Fragmentation ${extra.heap_frag.toFixed(0)}%`)
  }
  if (extra.stack_free != null) {
    parts.push(`Free stack ${formatBytes(extra.stack_free)}`)
  }
  if (extra.loop_hz != null) {
    const ms = extra.loop_max_us != null ? (extra.loop_max_us / 1000).toFixed(1) : null
    parts.push(`Loop ${extra.loop_hz.toLocaleString()} Hz${ms ? ` (max ${ms} ms)` : ''}`)
  }
  if (extra.uptime_s != null) {
    parts.push(`Uptime ${formatUptime(extra.uptime_s)}`)
  }
  return parts.join(' · ')
}

// Zero-code setup: the library starts itself; the sketch is not modified
const platformioSnippet = `; platformio.ini - no source changes needed
lib_deps = https://github.com/Ammar-Ishfaq/TraceMonitor.git#v0.1.0
build_flags = -D TRACE_MONITOR_AUTO=1`

export const MemoryProfiler: React.FC = () => {
  const [data, setData] = useState<MetricPoint[]>([])
  const [live, setLive] = useState(false)
  const [showSnippet, setShowSnippet] = useState(false)
  const [showGuidance, setShowGuidance] = useState(false)
  const [guidanceTab, setGuidanceTab] = useState<'platformio' | 'arduino'>('platformio')
  const [showCustomSnippet, setShowCustomSnippet] = useState(false)
  const selectedDeviceId = useAppStore((s) => s.selectedDeviceId)
  const liveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const guidanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const subscribeLines = useSerialStore((s) => s.subscribeLines)
  const isConnected = useSerialStore((s) => s.isConnected)

  const loadHistory = useCallback(async () => {
    if (!selectedDeviceId) {
      setData([])
      return
    }
    try {
      const rows = await getMetrics(selectedDeviceId, 300)
      setData(
        rows.reverse().map((m) => ({
          timestamp: new Date(m.timestamp).toLocaleTimeString(),
          ramUsage: m.ramUsage ?? undefined,
          heapUsage: m.heapUsage ?? undefined,
          cpuLoad: m.cpuLoad ?? undefined,
        }))
      )
    } catch {
      // silent
    }
  }, [selectedDeviceId])

  useEffect(() => {
    loadHistory()
  }, [loadHistory])

  useEffect(() => {
    const unsub = subscribeLines(async (line) => {
      const parsed = parseMetricsLine(line)
      if (!parsed || selectedDeviceId == null) return

      const metric = {
        deviceId: selectedDeviceId,
        ramUsage: parsed.ram,
        heapUsage: parsed.heap,
        cpuLoad: parsed.cpu,
        timestamp: new Date(),
      }
      try {
        await addMetric(metric)
      } catch {
        // silent
      }

      setData((prev) => {
        const next = [
          ...prev,
          {
            timestamp: new Date().toLocaleTimeString(),
            ramUsage: parsed.ram,
            heapUsage: parsed.heap,
            cpuLoad: parsed.cpu,
            extra: parsed.extra,
          },
        ]
        if (next.length > 300) next.shift()
        return next
      })

      setLive(true)
      if (liveTimeoutRef.current) clearTimeout(liveTimeoutRef.current)
      liveTimeoutRef.current = setTimeout(() => setLive(false), 10000)
    })
    return () => {
      unsub()
      if (liveTimeoutRef.current) clearTimeout(liveTimeoutRef.current)
    }
  }, [subscribeLines, selectedDeviceId])

  useEffect(() => {
    if (isConnected && data.length === 0) {
      guidanceTimerRef.current = setTimeout(() => setShowGuidance(true), 10000)
    } else {
      setShowGuidance(false)
      if (guidanceTimerRef.current) {
        clearTimeout(guidanceTimerRef.current)
        guidanceTimerRef.current = null
      }
    }
    return () => {
      if (guidanceTimerRef.current) {
        clearTimeout(guidanceTimerRef.current)
        guidanceTimerRef.current = null
      }
    }
  }, [isConnected, data.length])

  const latest = data[data.length - 1]

  const handleClear = async () => {
    if (selectedDeviceId == null) return
    await deleteMetrics(selectedDeviceId)
    setData([])
  }

  const hasRam = data.some((d) => d.ramUsage != null)
  const hasHeap = data.some((d) => d.heapUsage != null)
  const hasCpu = data.some((d) => d.cpuLoad != null)

  const copyToClipboard = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      // silent
    }
  }

  const arduinoSnippet = `#include <TraceMonitor.h>\n\nvoid setup() {\n  Serial.begin(115200);\n  TraceMonitor.begin();\n}`
  const customSnippet = `// ESP-IDF / FreeRTOS example\nprintf("@trace heap_free=%u heap_total=%u cpu=%.1f\\n",\n  (unsigned)esp_get_free_heap_size(),\n  (unsigned)heap_caps_get_total_size(MALLOC_CAP_DEFAULT),\n  cpu_percent);\n\n// Generic bare-metal example\nprintf("@trace ram=%.1f heap=%.1f cpu=%.1f\\n",\n  ram_pct, heap_pct, cpu_pct);`

  return (
    <div className="card" style={{ flex: 1 }}>
      <div className="card-header">
        <div className="card-title">
          Resource Usage
          {live ? (
            <span className="badge badge-success">Live</span>
          ) : (
            <span className="badge badge-muted">Waiting for @trace data</span>
          )}
        </div>
        <div className="card-actions">
          <button className="btn btn-secondary btn-sm" onClick={handleClear}>
            Clear history
          </button>
        </div>
      </div>

      {latest && (
        <div className="flex mb-3" style={{ gap: 16, fontSize: 12 }}>
          {hasRam && (
            <div>
              <span className="muted">RAM %</span>
              <div style={{ color: 'var(--success)', fontWeight: 600 }}>{latest.ramUsage?.toFixed(1) ?? '-'}</div>
            </div>
          )}
          {hasHeap && (
            <div>
              <span className="muted">Heap %</span>
              <div style={{ color: 'var(--accent)', fontWeight: 600 }}>{latest.heapUsage?.toFixed(1) ?? '-'}</div>
            </div>
          )}
          {hasCpu && (
            <div>
              <span className="muted">CPU %</span>
              <div style={{ color: 'var(--danger)', fontWeight: 600 }}>{latest.cpuLoad?.toFixed(1) ?? '-'}</div>
            </div>
          )}
        </div>
      )}

      {latest?.extra && Object.keys(latest.extra).length > 0 && (
        <div className="mb-3" style={{ fontSize: 12, color: 'var(--muted)' }}>
          {formatExtras(latest.extra)}
        </div>
      )}

      {data.length > 0 ? (
        <div style={{ height: 200, width: '100%' }}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data}>
              <CartesianGrid strokeDasharray="3 3" stroke="#30363d" />
              <XAxis dataKey="timestamp" stroke="#8b949e" fontSize={10} />
              <YAxis domain={[0, 100]} stroke="#8b949e" fontSize={10} />
              <Tooltip
                contentStyle={{
                  background: '#161b22',
                  border: '1px solid #30363d',
                  color: '#e6edf3',
                  fontSize: 12,
                }}
              />
              {hasRam && <Line type="monotone" dataKey="ramUsage" stroke="#3fb950" dot={false} strokeWidth={2} />}
              {hasHeap && <Line type="monotone" dataKey="heapUsage" stroke="#2f81f7" dot={false} strokeWidth={2} />}
              {hasCpu && <Line type="monotone" dataKey="cpuLoad" stroke="#f85149" dot={false} strokeWidth={2} />}
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className="empty-state">
          {showGuidance ? (
            <>
              <p>Add TraceMonitor to your firmware</p>
              <div className="flex mb-2" style={{ gap: 8 }}>
                <button
                  className={`btn btn-sm ${guidanceTab === 'platformio' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setGuidanceTab('platformio')}
                >
                  PlatformIO
                </button>
                <button
                  className={`btn btn-sm ${guidanceTab === 'arduino' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setGuidanceTab('arduino')}
                >
                  Arduino IDE
                </button>
              </div>

              {guidanceTab === 'platformio' && (
                <div className="code-block mt-2" style={{ textAlign: 'left', position: 'relative' }}>
                  <pre>{platformioSnippet}</pre>
                  <button
                    className="btn btn-sm btn-secondary"
                    style={{ position: 'absolute', top: 4, right: 4 }}
                    onClick={() => copyToClipboard(platformioSnippet)}
                  >
                    Copy
                  </button>
                </div>
              )}

              {guidanceTab === 'arduino' && (
                <>
                <p className="muted mt-2" style={{ fontSize: 12, textAlign: 'left' }}>
                  Download the ZIP from{' '}
                  <a href="https://github.com/Ammar-Ishfaq/TraceMonitor/releases" target="_blank" rel="noreferrer">
                    TraceMonitor releases
                  </a>
                  , add it via Sketch → Include Library → Add .ZIP Library, then add:
                </p>
                <div className="code-block mt-2" style={{ textAlign: 'left', position: 'relative' }}>
                  <pre>{arduinoSnippet}</pre>
                  <button
                    className="btn btn-sm btn-secondary"
                    style={{ position: 'absolute', top: 4, right: 4 }}
                    onClick={() => copyToClipboard(arduinoSnippet)}
                  >
                    Copy
                  </button>
                </div>
                </>
              )}

              <p className="muted" style={{ fontSize: 12, marginTop: 8 }}>
                Not your firmware? Live RAM needs code on the device. Use Memory Map with the .elf for static usage.
              </p>

              <button className="btn btn-sm btn-secondary mt-2" onClick={() => setShowCustomSnippet((s) => !s)}>
                {showCustomSnippet ? 'Hide' : 'Show'} Send your own values
              </button>
              {showCustomSnippet && (
                <div className="code-block mt-2" style={{ textAlign: 'left', position: 'relative' }}>
                  <pre>{customSnippet}</pre>
                  <button
                    className="btn btn-sm btn-secondary"
                    style={{ position: 'absolute', top: 4, right: 4 }}
                    onClick={() => copyToClipboard(customSnippet)}
                  >
                    Copy
                  </button>
                </div>
              )}
            </>
          ) : (
            <>
              <p>No metrics yet for this device.</p>
              <p className="muted" style={{ fontSize: 12 }}>
                Send lines like{' '}
                <code className="mono">@trace ram=48.2 heap=31.0 cpu=12.5</code> from your firmware.
              </p>
              <button className="btn btn-sm btn-secondary mt-2" onClick={() => setShowSnippet((s) => !s)}>
                {showSnippet ? 'Hide' : 'Show'} firmware snippet
              </button>
              {showSnippet && (
                <div className="code-block mt-2" style={{ textAlign: 'left' }}>
                  <pre>{customSnippet}</pre>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}
