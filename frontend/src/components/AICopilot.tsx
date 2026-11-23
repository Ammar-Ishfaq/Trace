import React, { useState } from 'react'

export const AICopilot: React.FC = () => {
  const [query, setQuery] = useState('')
  const [response, setResponse] = useState('')
  const [loading, setLoading] = useState(false)

  const askAI = async () => {
    if (!query) return
    setLoading(true)
    try {
      const res = await fetch('/api/ai/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query })
      })
      const data = await res.json()
      setResponse(data.answer)
    } catch (e) {
      setResponse('Error connecting to AI Copilot.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={{ background: '#1a1a1a', padding: 16, borderRadius: 8, border: '1px solid #333', marginTop: 16 }}>
      <h3 style={{ margin: '0 0 12px 0', fontSize: 16 }}>AI Copilot</h3>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <textarea 
          placeholder="Ask about a register or datasheet..." 
          value={query} 
          onChange={e => setQuery(e.target.value)} 
          style={{ 
            padding: 10, 
            background: '#000', 
            color: '#eee', 
            border: '1px solid #444', 
            borderRadius: 4, 
            minHeight: 80,
            resize: 'none'
          }}
        />
        <button 
          onClick={askAI} 
          disabled={loading}
          style={{ background: '#8e44ad', color: '#fff', border: 'none', padding: '8px', borderRadius: 4, cursor: 'pointer' }}
        >
          {loading ? 'Thinking...' : 'Ask AI'}
        </button>
        {response && (
          <div style={{ 
            marginTop: 12, 
            padding: 10, 
            background: '#0d0d0d', 
            borderLeft: '3px solid #8e44ad', 
            fontSize: 13, 
            color: '#ccc',
            whiteSpace: 'pre-wrap'
          }}>
            {response}
          </div>
        )}
      </div>
    </div>
  )
}
