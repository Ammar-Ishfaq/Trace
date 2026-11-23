import React, { useState, useEffect } from 'react'
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'

interface MetricPoint {
  timestamp: string
  ramUsage: number
  heapUsage: number
  cpuLoad: number
}

export const MemoryProfiler: React.FC<{ deviceId: number }> = ({ deviceId }) => {
  const [data, setData] = useState<MetricPoint[]>([])

  const getToken = () => localStorage.getItem('trace_token') || ''

  const fetchMetrics = async () => {
    try {
      const res = await fetch(`/api/metrics/${deviceId}`, {
        headers: { 'Authorization': `Bearer ${getToken()}` }
      })
      if (!res.ok) return
      const json = await res.json()
      setData((json.metrics || []).map((m: any) => ({
        ...m,
        timestamp: new Date(m.timestamp).toLocaleTimeString(),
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
    <div style={{ background: '#1a1a1a', padding: 16, borderRadius: 8, border: '1px solid #333', marginTop: 16 }}>
      <h3 style={{ margin: '0 0 16px 0', fontSize: 16 }}>Resource Usage</h3>
      <div style={{ height: 200, width: '100%' }}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data}>
            <CartesianGrid strokeDasharray="3 3" stroke="#444" />
            <XAxis dataKey="timestamp" stroke="#888" fontSize={10} />
            <YAxis stroke="#888" fontSize={10} />
            <Tooltip contentStyle={{ background: '#222', border: '1px solid #444', color: '#eee' }} />
            <Line type="monotone" dataKey="ramUsage" stroke="#2ecc71" dot={false} strokeWidth={2} />
            <Line type="monotone" dataKey="heapUsage" stroke="#3498db" dot={false} strokeWidth={2} />
            <Line type="monotone" dataKey="cpuLoad" stroke="#e74c3c" dot={false} strokeWidth={2} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div style={{ display: 'flex', gap: 12, marginTop: 12, fontSize: 12 }}>
        <span style={{ color: '#2ecc71' }}>● RAM</span>
        <span style={{ color: '#3498db' }}>● Heap</span>
        <span style={{ color: '#e74c3c' }}>● CPU</span>
      </div>
    </div>
  )
}
