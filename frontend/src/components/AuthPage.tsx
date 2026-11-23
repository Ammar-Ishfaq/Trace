import React, { useState } from 'react'
import { useAuthStore } from '../store/authStore'

interface AuthPageProps {
  mode: 'login' | 'signup'
  onSuccess: () => void
}

export const AuthPage: React.FC<AuthPageProps> = ({ mode, onSuccess }) => {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const setAuth = useAuthStore((s) => s.setAuth)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    try {
      const res = await fetch(`/api/auth/${mode}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      })
      
      const data = await res.json().catch(() => {
        throw new Error('Server returned invalid response')
      })

      if (!res.ok) {
        throw new Error(data.error || 'Authentication failed')
      }
      
      if (data.token && data.userId) {
        setAuth(data.token, data.userId)
        onSuccess()
      } else {
        throw new Error('Invalid response: Missing token or userId')
      }
    } catch (e: any) {
      setError(e.message)
    }
  }

  return (
    <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '80vh' }}>
      <form 
        onSubmit={handleSubmit} 
        style={{ 
          background: '#1a1a1a', 
          padding: 32, 
          borderRadius: 8, 
          border: '1px solid #333',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
          width: 320
        }}
      >
        <h2 style={{ margin: 0, textAlign: 'center' }}>{mode === 'login' ? 'Welcome Back' : 'Create Account'}</h2>
        <input 
          type="email" 
          placeholder="Email" 
          value={email} 
          onChange={e => setEmail(e.target.value)} 
          style={{ padding: 10, background: '#000', color: '#fff', border: '1px solid #444', borderRadius: 4 }}
          required
        />
        <input 
          type="password" 
          placeholder="Password" 
          value={password} 
          onChange={e => setPassword(e.target.value)} 
          style={{ padding: 10, background: '#000', color: '#fff', border: '1px solid #444', borderRadius: 4 }}
          required
        />
        {error && <div style={{ color: '#e74c3c', fontSize: 12, textAlign: 'center' }}>{error}</div>}
        <button 
          type="submit" 
          style={{ 
            background: '#2980b9', 
            color: '#fff', 
            border: 'none', 
            padding: 12, 
            borderRadius: 4, 
            cursor: 'pointer',
            fontWeight: 'bold'
          }}
        >
          {mode === 'login' ? 'Login' : 'Sign Up'}
        </button>
      </form>
    </div>
  )
}
