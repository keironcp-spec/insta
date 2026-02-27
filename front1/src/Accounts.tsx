import React, { useState, useEffect } from 'react'
import { apiFetch } from './App'

interface Account {
  id: number
  ig_username: string
  avatar_url: string
  bio: string
  group_name: string
  is_active: boolean
  followers_count: number
  following_count: number
  posts_count: number
  last_login: string | null
  created_at: string
}

interface GroupInfo {
  group_name: string
  account_count: string
}

const cardStyle: React.CSSProperties = {
  background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)',
  borderRadius: 12, padding: 24,
}

const inputStyle: React.CSSProperties = {
  width: '100%', padding: '10px 14px', background: 'rgba(255,255,255,0.05)',
  border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, color: '#fff',
  fontSize: 14, outline: 'none',
}

const btnPrimary: React.CSSProperties = {
  padding: '10px 20px', borderRadius: 8, border: 'none', cursor: 'pointer',
  background: 'linear-gradient(135deg, #e1306c, #fd1d1d)', color: '#fff',
  fontSize: 14, fontWeight: 600,
}

const btnSecondary: React.CSSProperties = {
  padding: '10px 20px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)',
  cursor: 'pointer', background: 'transparent', color: '#a1a1aa', fontSize: 14,
}

export default function Accounts() {
  const [accounts, setAccounts] = useState<Account[]>([])
  const [groups, setGroups] = useState<GroupInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [editAccount, setEditAccount] = useState<Account | null>(null)
  const [filterGroup, setFilterGroup] = useState('')
  const [searchQuery, setSearchQuery] = useState('')

  // Form state
  const [form, setForm] = useState({
    ig_username: '', ig_password: '', avatar_url: '', bio: '', group_name: 'default', proxy: '',
  })

  useEffect(() => { loadData() }, [filterGroup, searchQuery])

  async function loadData() {
    try {
      const params = new URLSearchParams()
      if (filterGroup) params.set('group', filterGroup)
      if (searchQuery) params.set('search', searchQuery)

      const [accs, grps] = await Promise.all([
        apiFetch(`/accounts?${params.toString()}`),
        apiFetch('/groups'),
      ])
      setAccounts(accs)
      setGroups(grps)
    } catch (err) {
      console.error('Failed to load accounts:', err)
    } finally {
      setLoading(false)
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    try {
      if (editAccount) {
        const payload: Record<string, any> = { ...form }
        if (!payload.ig_password) delete payload.ig_password
        await apiFetch(`/accounts/${editAccount.id}`, { method: 'PUT', body: JSON.stringify(payload) })
      } else {
        await apiFetch('/accounts', { method: 'POST', body: JSON.stringify(form) })
      }
      setShowForm(false)
      setEditAccount(null)
      setForm({ ig_username: '', ig_password: '', avatar_url: '', bio: '', group_name: 'default', proxy: '' })
      loadData()
    } catch (err: any) {
      alert(err.message)
    }
  }

  async function handleDelete(id: number) {
    if (!confirm('Delete this account?')) return
    try {
      await apiFetch(`/accounts/${id}`, { method: 'DELETE' })
      loadData()
    } catch (err: any) {
      alert(err.message)
    }
  }

  async function toggleActive(acc: Account) {
    try {
      await apiFetch(`/accounts/${acc.id}`, {
        method: 'PUT',
        body: JSON.stringify({ is_active: !acc.is_active }),
      })
      loadData()
    } catch (err: any) {
      alert(err.message)
    }
  }

  function openEdit(acc: Account) {
    setEditAccount(acc)
    setForm({
      ig_username: acc.ig_username,
      ig_password: '',
      avatar_url: acc.avatar_url,
      bio: acc.bio,
      group_name: acc.group_name,
      proxy: '',
    })
    setShowForm(true)
  }

  function openAdd() {
    setEditAccount(null)
    setForm({ ig_username: '', ig_password: '', avatar_url: '', bio: '', group_name: 'default', proxy: '' })
    setShowForm(true)
  }

  return (
    <div>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 32 }}>
        <div>
          <h1 style={{ fontSize: 28, fontWeight: 800, color: '#fff', marginBottom: 4 }}>Accounts</h1>
          <p style={{ color: '#71717a', fontSize: 14 }}>Manage Instagram accounts and groups</p>
        </div>
        <button onClick={openAdd} style={btnPrimary}>+ Add Account</button>
      </div>

      {/* Filters */}
      <div style={{ display: 'flex', gap: 12, marginBottom: 24 }}>
        <input
          placeholder="Search accounts..."
          value={searchQuery}
          onChange={e => setSearchQuery(e.target.value)}
          style={{ ...inputStyle, maxWidth: 300 }}
        />
        <select
          value={filterGroup}
          onChange={e => setFilterGroup(e.target.value)}
          style={{ ...inputStyle, maxWidth: 200 }}
        >
          <option value="">All Groups</option>
          {groups.map(g => (
            <option key={g.group_name} value={g.group_name}>
              {g.group_name} ({g.account_count})
            </option>
          ))}
        </select>
      </div>

      {/* Groups Summary */}
      {groups.length > 0 && (
        <div style={{ display: 'flex', gap: 12, marginBottom: 24, flexWrap: 'wrap' }}>
          {groups.map(g => (
            <div
              key={g.group_name}
              onClick={() => setFilterGroup(filterGroup === g.group_name ? '' : g.group_name)}
              style={{
                padding: '8px 16px', borderRadius: 20, cursor: 'pointer', fontSize: 13,
                background: filterGroup === g.group_name ? 'rgba(225,48,108,0.2)' : 'rgba(255,255,255,0.05)',
                color: filterGroup === g.group_name ? '#e1306c' : '#a1a1aa',
                border: `1px solid ${filterGroup === g.group_name ? 'rgba(225,48,108,0.3)' : 'rgba(255,255,255,0.06)'}`,
              }}
            >
              {g.group_name} · {g.account_count}
            </div>
          ))}
        </div>
      )}

      {/* Account Form Modal */}
      {showForm && (
        <div style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000,
        }}>
          <div style={{ ...cardStyle, width: 480, maxWidth: '90vw', maxHeight: '90vh', overflowY: 'auto' }}>
            <h2 style={{ fontSize: 20, fontWeight: 700, color: '#fff', marginBottom: 24 }}>
              {editAccount ? 'Edit Account' : 'Add Account'}
            </h2>
            <form onSubmit={handleSubmit}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 13, color: '#a1a1aa', marginBottom: 6 }}>Instagram Username *</label>
                  <input value={form.ig_username} onChange={e => setForm({ ...form, ig_username: e.target.value })} required style={inputStyle} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 13, color: '#a1a1aa', marginBottom: 6 }}>
                    Instagram Password {editAccount ? '(leave empty to keep)' : '*'}
                  </label>
                  <input type="password" value={form.ig_password} onChange={e => setForm({ ...form, ig_password: e.target.value })}
                    required={!editAccount} style={inputStyle} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 13, color: '#a1a1aa', marginBottom: 6 }}>Avatar URL</label>
                  <input value={form.avatar_url} onChange={e => setForm({ ...form, avatar_url: e.target.value })} style={inputStyle} placeholder="https://..." />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 13, color: '#a1a1aa', marginBottom: 6 }}>Bio</label>
                  <textarea value={form.bio} onChange={e => setForm({ ...form, bio: e.target.value })}
                    style={{ ...inputStyle, minHeight: 80, resize: 'vertical' }} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 13, color: '#a1a1aa', marginBottom: 6 }}>Group</label>
                  <input value={form.group_name} onChange={e => setForm({ ...form, group_name: e.target.value })} style={inputStyle} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 13, color: '#a1a1aa', marginBottom: 6 }}>Proxy (optional)</label>
                  <input value={form.proxy} onChange={e => setForm({ ...form, proxy: e.target.value })}
                    style={inputStyle} placeholder="http://user:pass@host:port" />
                </div>
              </div>
              <div style={{ display: 'flex', gap: 12, marginTop: 24, justifyContent: 'flex-end' }}>
                <button type="button" onClick={() => { setShowForm(false); setEditAccount(null) }} style={btnSecondary}>Cancel</button>
                <button type="submit" style={btnPrimary}>{editAccount ? 'Save Changes' : 'Add Account'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Accounts Grid */}
      {loading ? (
        <div style={{ textAlign: 'center', color: '#71717a', padding: 40 }}>Loading accounts...</div>
      ) : accounts.length === 0 ? (
        <div style={{ ...cardStyle, textAlign: 'center', padding: 60 }}>
          <div style={{ fontSize: 48, marginBottom: 16 }}>👥</div>
          <h3 style={{ color: '#fff', fontSize: 18, marginBottom: 8 }}>No accounts yet</h3>
          <p style={{ color: '#71717a', fontSize: 14 }}>Add your first Instagram account to get started</p>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 16 }}>
          {accounts.map(acc => (
            <div key={acc.id} style={{ ...cardStyle, position: 'relative' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
                <div style={{
                  width: 48, height: 48, borderRadius: '50%',
                  background: acc.avatar_url ? `url(${acc.avatar_url}) center/cover` : 'linear-gradient(135deg, #e1306c, #833ab4)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  color: '#fff', fontWeight: 700, fontSize: 18,
                }}>
                  {!acc.avatar_url && acc.ig_username[0]?.toUpperCase()}
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 600, color: '#fff', fontSize: 15 }}>@{acc.ig_username}</div>
                  <div style={{ fontSize: 12, color: '#71717a' }}>Group: {acc.group_name}</div>
                </div>
                <div
                  onClick={() => toggleActive(acc)}
                  style={{
                    padding: '4px 10px', borderRadius: 12, fontSize: 11, fontWeight: 600, cursor: 'pointer',
                    background: acc.is_active ? 'rgba(34,197,94,0.15)' : 'rgba(239,68,68,0.15)',
                    color: acc.is_active ? '#22c55e' : '#ef4444',
                  }}
                >
                  {acc.is_active ? 'Active' : 'Inactive'}
                </div>
              </div>

              {acc.bio && (
                <p style={{ fontSize: 13, color: '#a1a1aa', marginBottom: 16, lineHeight: 1.5 }}>
                  {acc.bio.length > 100 ? acc.bio.substring(0, 100) + '...' : acc.bio}
                </p>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 16 }}>
                <div style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>{formatNum(acc.followers_count)}</div>
                  <div style={{ fontSize: 11, color: '#71717a' }}>Followers</div>
                </div>
                <div style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>{formatNum(acc.following_count)}</div>
                  <div style={{ fontSize: 11, color: '#71717a' }}>Following</div>
                </div>
                <div style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>{formatNum(acc.posts_count)}</div>
                  <div style={{ fontSize: 11, color: '#71717a' }}>Posts</div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={() => openEdit(acc)} style={{ ...btnSecondary, flex: 1, padding: '8px' }}>Edit</button>
                <button onClick={() => handleDelete(acc.id)} style={{
                  ...btnSecondary, padding: '8px 16px', color: '#ef4444', borderColor: 'rgba(239,68,68,0.2)'
                }}>🗑</button>
              </div>

              {acc.last_login && (
                <div style={{ fontSize: 11, color: '#52525b', marginTop: 12 }}>
                  Last login: {new Date(acc.last_login).toLocaleString()}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function formatNum(n: number): string {
  if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M'
  if (n >= 1000) return (n / 1000).toFixed(1) + 'K'
  return n.toString()
}