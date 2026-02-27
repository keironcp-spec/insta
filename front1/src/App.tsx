import React, { useState, useEffect, createContext, useContext, useCallback } from 'react'
import { BrowserRouter, Routes, Route, Navigate, NavLink, useNavigate } from 'react-router-dom'
import Dashboard from './Dashboard'
import Accounts from './Accounts'
import Posts from './Posts'
import Messages from './Messages'

/* ─── Auth Context ─── */
interface AuthContextType {
  token: string | null
  user: { id: number; username: string } | null
  login: (username: string, password: string) => Promise<void>
  logout: () => void
}

const AuthContext = createContext<AuthContextType>({
  token: null, user: null, login: async () => {}, logout: () => {}
})

export const useAuth = () => useContext(AuthContext)

/* ─── API Helper ─── */
const API_BASE = '/api'

export async function apiFetch(path: string, options: RequestInit = {}) {
  const token = localStorage.getItem('token')
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> || {}),
  }
  if (token) headers['Authorization'] = `Bearer ${token}`
  if (!(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json'
  }

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers })
  if (res.status === 401) {
    localStorage.removeItem('token')
    localStorage.removeItem('user')
    window.location.href = '/'
    throw new Error('Unauthorized')
  }
  const data = await res.json()
  if (!res.ok) throw new Error(data.error || 'Request failed')
  return data
}

/* ─── Login Page ─── */
function LoginPage() {
  const { login } = useAuth()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      await login(username, password)
    } catch (err: any) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={{
      minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: 'linear-gradient(135deg, #0a0a0f 0%, #1a1a2e 50%, #16213e 100%)'
    }}>
      <div style={{
        background: 'rgba(26, 26, 46, 0.8)', backdropFilter: 'blur(20px)',
        border: '1px solid rgba(255,255,255,0.1)', borderRadius: 16,
        padding: 40, width: 400, maxWidth: '90vw'
      }}>
        <div style={{ textAlign: 'center', marginBottom: 32 }}>
          <div style={{
            width: 56, height: 56, borderRadius: 16,
            background: 'linear-gradient(135deg, #e1306c, #fd1d1d, #f77737)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            margin: '0 auto 16px', fontSize: 24
          }}>📸</div>
          <h1 style={{ fontSize: 24, fontWeight: 700, color: '#fff' }}>Instagram Autoposter</h1>
          <p style={{ color: '#71717a', fontSize: 14, marginTop: 8 }}>Sign in to your dashboard</p>
        </div>

        <form onSubmit={handleSubmit}>
          {error && (
            <div style={{
              background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)',
              borderRadius: 8, padding: '10px 14px', marginBottom: 16, color: '#ef4444', fontSize: 13
            }}>{error}</div>
          )}
          <div style={{ marginBottom: 16 }}>
            <label style={{ display: 'block', fontSize: 13, color: '#a1a1aa', marginBottom: 6 }}>Username</label>
            <input
              type="text" value={username} onChange={e => setUsername(e.target.value)}
              placeholder="keiron"
              style={{
                width: '100%', padding: '10px 14px', background: 'rgba(255,255,255,0.05)',
                border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, color: '#fff',
                fontSize: 14, outline: 'none'
              }}
            />
          </div>
          <div style={{ marginBottom: 24 }}>
            <label style={{ display: 'block', fontSize: 13, color: '#a1a1aa', marginBottom: 6 }}>Password</label>
            <input
              type="password" value={password} onChange={e => setPassword(e.target.value)}
              placeholder="••••"
              style={{
                width: '100%', padding: '10px 14px', background: 'rgba(255,255,255,0.05)',
                border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, color: '#fff',
                fontSize: 14, outline: 'none'
              }}
            />
          </div>
          <button
            type="submit" disabled={loading}
            style={{
              width: '100%', padding: '12px', borderRadius: 8, border: 'none', cursor: 'pointer',
              background: 'linear-gradient(135deg, #e1306c, #fd1d1d)', color: '#fff',
              fontSize: 15, fontWeight: 600, opacity: loading ? 0.7 : 1
            }}
          >{loading ? 'Signing in...' : 'Sign In'}</button>
        </form>
      </div>
    </div>
  )
}

/* ─── Layout ─── */
function Layout({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth()

  const navStyle = (isActive: boolean): React.CSSProperties => ({
    display: 'flex', alignItems: 'center', gap: 10, padding: '10px 16px',
    borderRadius: 8, textDecoration: 'none', fontSize: 14, fontWeight: 500,
    color: isActive ? '#fff' : '#71717a',
    background: isActive ? 'rgba(225,48,108,0.15)' : 'transparent',
    transition: 'all 0.2s',
  })

  return (
    <div style={{ display: 'flex', minHeight: '100vh' }}>
      {/* Sidebar */}
      <aside style={{
        width: 240, background: '#111118', borderRight: '1px solid rgba(255,255,255,0.06)',
        display: 'flex', flexDirection: 'column', padding: '20px 12px',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '0 8px', marginBottom: 32 }}>
          <div style={{
            width: 36, height: 36, borderRadius: 10,
            background: 'linear-gradient(135deg, #e1306c, #fd1d1d, #f77737)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16
          }}>📸</div>
          <span style={{ fontWeight: 700, fontSize: 16, color: '#fff' }}>Autoposter</span>
        </div>

        <nav style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: 1 }}>
          <NavLink to="/dashboard" style={({ isActive }) => navStyle(isActive)}>
            📊 Dashboard
          </NavLink>
          <NavLink to="/accounts" style={({ isActive }) => navStyle(isActive)}>
            👥 Accounts
          </NavLink>
          <NavLink to="/posts" style={({ isActive }) => navStyle(isActive)}>
            📝 Posts
          </NavLink>
          <NavLink to="/messages" style={({ isActive }) => navStyle(isActive)}>
            💬 Messages
          </NavLink>
        </nav>

        <div style={{
          borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: 16,
          display: 'flex', alignItems: 'center', justifyContent: 'space-between'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{
              width: 32, height: 32, borderRadius: 8, background: '#27272a',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 14, fontWeight: 600, color: '#e1306c'
            }}>{user?.username?.[0]?.toUpperCase()}</div>
            <span style={{ fontSize: 13, color: '#a1a1aa' }}>{user?.username}</span>
          </div>
          <button onClick={logout} style={{
            background: 'none', border: 'none', color: '#71717a', cursor: 'pointer', fontSize: 13
          }}>⏻</button>
        </div>
      </aside>

      {/* Main content */}
      <main style={{ flex: 1, padding: 32, overflowY: 'auto', background: '#0a0a0f' }}>
        {children}
      </main>
    </div>
  )
}

/* ─── App ─── */
export default function App() {
  const [token, setToken] = useState<string | null>(localStorage.getItem('token'))
  const [user, setUser] = useState<{ id: number; username: string } | null>(() => {
    const u = localStorage.getItem('user')
    return u ? JSON.parse(u) : null
  })

  const login = useCallback(async (username: string, password: string) => {
    const res = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    })
    const data = await res.json()
    if (!res.ok) throw new Error(data.error || 'Login failed')
    localStorage.setItem('token', data.token)
    localStorage.setItem('user', JSON.stringify(data.user))
    setToken(data.token)
    setUser(data.user)
  }, [])

  const logout = useCallback(() => {
    localStorage.removeItem('token')
    localStorage.removeItem('user')
    setToken(null)
    setUser(null)
  }, [])

  return (
    <AuthContext.Provider value={{ token, user, login, logout }}>
      <BrowserRouter>
        <Routes>
          {!token ? (
            <>
              <Route path="*" element={<LoginPage />} />
            </>
          ) : (
            <>
              <Route path="/dashboard" element={<Layout><Dashboard /></Layout>} />
              <Route path="/accounts" element={<Layout><Accounts /></Layout>} />
              <Route path="/posts" element={<Layout><Posts /></Layout>} />
              <Route path="/messages" element={<Layout><Messages /></Layout>} />
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </>
          )}
        </Routes>
      </BrowserRouter>
    </AuthContext.Provider>
  )
}