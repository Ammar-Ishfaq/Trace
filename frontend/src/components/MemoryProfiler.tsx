import React, { useState, useEffect } from 'react'
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import { getMetrics } from '../storage/db'

interface MetricPoint {
  timestamp: string
  ramUsage: number
  heapUsage: number
  cpuLoad: number
}

export const MemoryProfiler: React.FC<{ deviceId: number }> = ({ deviceId }) => {
  const [data, setData] = useState<MetricPoint[]>([])

  const fetchMetrics = async () => {
    try {
      const rows = await getMetrics(deviceId, 100)
      setData(rows.map((m) => ({
        timestamp: new Date(m.timestamp).toLocaleTimeString(),
        ramUsage: m.ramUsage,
        heapUsage: m.heapUsage,
        cpuLoad: m.cpuLoad,
      })))
    } catch (e) {
      // Silent fail - metrics are optional
    }
  }

  useEffect(() => {
    fetchMetrics()
    const interval = setInterval(fetchMetrics, 5000)
    return () => clearInterval(interval)
  }, [deviceId])

  return (
    <div className="card">
      <div className="card-header">
        <div className="card-title">
          Resource Usage
          <span className="badge badge-muted">Simulated</span>
        </div>
      </div>
      <div style={{ height: 200, width: '100%' }}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data}>
            <CartesianGrid strokeDasharray="3 3" stroke="#30363d" />
            <XAxis dataKey="timestamp" stroke="#8b949e" fontSize={10} />
            <YAxis stroke="#8b949e" fontSize={10} />
            <Tooltip
              contentStyle={{
                background: '#161b22',
                border: '1px solid #30363d',
                color: '#e6edf3',
                fontSize: 12,
              }}
            />
            <Line type="monotone" dataKey="ramUsage" stroke="#3fb950" dot={false} strokeWidth={2} />
            <Line type="monotone" dataKey="heapUsage" stroke="#2f81f7" dot={false} strokeWidth={2} />
            <Line type="monotone" dataKey="cpuLoad" stroke="#f85149" dot={false} strokeWidth={2} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="flex mt-3" style={{ gap: 12, fontSize: 12 }}>
        <span style={{ color: 'var(--success)' }}>● RAM</span>
        <span style={{ color: 'var(--accent)' }}>● Heap</span>
        <span style={{ color: 'var(--danger)' }}>● CPU</span>
      </div>
    </div>
  )
}
