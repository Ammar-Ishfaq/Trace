import React, { useState, useRef, useEffect } from 'react'
import { useLogStore } from '../store/logStore'

interface Props {
  autoScroll?: boolean
}

export const LogViewer: React.FC<Props> = ({ autoScroll = true }) => {
  const logs = useLogStore((s) => s.logs)
  const clearLogs = useLogStore((s) => s.clearLogs)
  const bottomRef = useRef<HTMLDivElement>(null)
  const [filter, setFilter] = useState('')

  useEffect(() => {
    if (autoScroll && bottomRef.current) {
      bottomRef.current.scrollIntoView({ behavior: 'smooth' })
    }
  }, [logs, autoScroll])

  const filtered = logs.filter((l) =>
    l.data.toLowerCase().includes(filter.toLowerCase())
  )

  return (
    <div style={{ border: '1px solid #444', borderRadius: 6, padding: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
        <input
          type="text"
          placeholder="Filter logs..."
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          style={{
            background: '#1a1a1a',
            color: '#eee',
            border: '1px solid #555',
            padding: '6px 10px',
            borderRadius: 4,
            flex: 1,
            marginRight: 8,
          }}
        />
        <button
          onClick={clearLogs}
          style={{
            background: '#c0392b',
            color: '#fff',
            border: 'none',
            padding: '6px 14px',
            borderRadius: 4,
            cursor: 'pointer',
          }}
        >
          Clear
        </button>
      </div>

      <div
        style={{
          height: 320,
          overflowY: 'auto',
          background: '#0d0d0d',
          fontFamily: 'monospace',
          fontSize: 13,
          padding: 8,
          borderRadius: 4,
        }}
      >
        {filtered.length === 0 && (
          <div style={{ color: '#666', fontStyle: 'italic' }}>No logs yet...</div>
        )}
        {filtered.map((log) => (
          <div
            key={log.id}
            style={{
              marginBottom: 2,
              color: log.direction === 'rx' ? '#2ecc71' : '#3498db',
              wordBreak: 'break-word',
            }}
          >
            <span style={{ color: '#888', fontSize: 11 }}>
              [{new Date(log.timestamp).toLocaleTimeString()}]
            </span>{' '}
            <span style={{ fontWeight: 'bold' }}>
              {log.direction === 'rx' ? '← RX' : '→ TX'}
            </span>{' '}
            {log.data}
          </div>
        ))}
        <div ref={bottomRef} />
      </div>
    </div>
  )
}
