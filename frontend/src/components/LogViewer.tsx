import React, { useState, useRef, useEffect } from 'react'
import { useLogStore } from '../store/logStore'

interface Props {
  autoScroll?: boolean
}

export const LogViewer: React.FC<Props> = ({ autoScroll = true }) => {
  const logs = useLogStore((s) => s.logs)
  const clearLogs = useLogStore((s) => s.clearLogs)
  const viewRef = useRef<HTMLDivElement>(null)
  const [filter, setFilter] = useState('')

  useEffect(() => {
    // Scroll only the log box, never the whole page
    const el = viewRef.current
    if (autoScroll && el) {
      el.scrollTop = el.scrollHeight
    }
  }, [logs, autoScroll])

  const filtered = logs.filter((l) =>
    l.data.toLowerCase().includes(filter.toLowerCase())
  )

  return (
    <div>
      <div className="toolbar">
        <input
          type="text"
          className="input"
          placeholder="Filter logs..."
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        <button onClick={clearLogs} className="btn btn-secondary btn-sm">
          Clear
        </button>
      </div>

      <div className="log-view" ref={viewRef}>
        {filtered.length === 0 && (
          <div className="empty-state">No logs yet...</div>
        )}
        {filtered.map((log) => (
          <div key={log.id} className="log-line">
            <span className="log-time">[{new Date(log.timestamp).toLocaleTimeString()}]</span>
            <span className={`log-tag ${log.direction === 'rx' ? 'log-tag-rx' : 'log-tag-tx'}`}>
              {log.direction === 'rx' ? 'RX' : 'TX'}
            </span>
            {log.data}
          </div>
        ))}
      </div>
    </div>
  )
}
