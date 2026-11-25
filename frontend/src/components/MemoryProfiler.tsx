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
}

export const MemoryProfiler: React.FC = () => {
  const [data, setData] = useState<MetricPoint[]>([])
  const [live, setLive] = useState(false)
  const [showSnippet, setShowSnippet] = useState(false)
  const selectedDeviceId = useAppStore((s) => s.selectedDeviceId)
  const liveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const subscribeLines = useSerialStore((s) => s.subscribeLines)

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
        // keep unreported values undefined so the chart never shows a fake 0%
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

  const latest = data[data.length - 1]

  const handleClear = async () => {
    if (selectedDeviceId == null) return
    await deleteMetrics(selectedDeviceId)
    setData([])
  }

  const hasRam = data.some((d) => d.ramUsage != null)
  const hasHeap = data.some((d) => d.heapUsage != null)
  const hasCpu = data.some((d) => d.cpuLoad != null)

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
          <div>
            <span className="muted">RAM %</span>
            <div style={{ color: 'var(--success)', fontWeight: 600 }}>{latest.ramUsage?.toFixed(1) ?? '-'}</div>
          </div>
          <div>
            <span className="muted">Heap %</span>
            <div style={{ color: 'var(--accent)', fontWeight: 600 }}>{latest.heapUsage?.toFixed(1) ?? '-'}</div>
          </div>
          <div>
            <span className="muted">CPU %</span>
            <div style={{ color: 'var(--danger)', fontWeight: 600 }}>{latest.cpuLoad?.toFixed(1) ?? '-'}</div>
          </div>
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
              <pre>
                {`// ESP-IDF / FreeRTOS example
printf("@trace heap_free=%u heap_total=%u cpu=%.1f\\n",
  (unsigned)esp_get_free_heap_size(),
  (unsigned)heap_caps_get_total_size(MALLOC_CAP_DEFAULT),
  cpu_percent);

// Generic bare-metal example
printf("@trace ram=%.1f heap=%.1f cpu=%.1f\\n",
  ram_pct, heap_pct, cpu_pct);`}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
