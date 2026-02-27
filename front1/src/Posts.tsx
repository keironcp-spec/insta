import React, { useState, useEffect } from 'react'
import { apiFetch } from './App'

interface Post {
  id: number
  account_id: number
  ig_username: string
  media_url: string
  media_type: string
  caption: string
  scheduled_at: string
  status: string
  error_message: string | null
  published_at: string | null
  created_at: string
}

interface Account {
  id: number
  ig_username: string
  group_name: string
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

const statusColors: Record<string, { bg: string; text: string }> = {
  pending: { bg: 'rgba(245,158,11,0.15)', text: '#f59e0b' },
  queued: { bg: 'rgba(59,130,246,0.15)', text: '#3b82f6' },
  processing: { bg: 'rgba(139,92,246,0.15)', text: '#8b5cf6' },
  published: { bg: 'rgba(34,197,94,0.15)', text: '#22c55e' },
  failed: { bg: 'rgba(239,68,68,0.15)', text: '#ef4444' },
}

export default function Posts() {
  const [posts, setPosts] = useState<Post[]>([])
  const [accounts, setAccounts] = useState<Account[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [filterStatus, setFilterStatus] = useState('')
  const [filterAccount, setFilterAccount] = useState('')

  const [form, setForm] = useState({
    account_id: '',
    caption: '',
    scheduled_at: '',
    media_type: 'image',
  })
  const [mediaFile, setMediaFile] = useState<File | null>(null)

  useEffect(() => { loadData() }, [filterStatus, filterAccount])

  async function loadData() {
    try {
      const params = new URLSearchParams()
      if (filterStatus) params.set('status', filterStatus)
      if (filterAccount) params.set('account_id', filterAccount)

      const [postsData, accsData] = await Promise.all([
        apiFetch(`/posts?${params.toString()}`),
        apiFetch('/accounts'),
      ])
      setPosts(postsData)
      setAccounts(accsData)
    } catch (err) {
      console.error('Failed to load posts:', err)
    } finally {
      setLoading(false)
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    try {
      const formData = new FormData()
      formData.append('account_id', form.account_id)
      formData.append('caption', form.caption)
      formData.append('scheduled_at', new Date(form.scheduled_at).toISOString())
      formData.append('media_type', form.media_type)
      if (mediaFile) formData.append('media', mediaFile)

      const token = localStorage.getItem('token')
      const res = await fetch('/api/posts', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)

      setShowForm(false)
      setForm({ account_id: '', caption: '', scheduled_at: '', media_type: 'image' })
      setMediaFile(null)
      loadData()
    } catch (err: any) {
      alert(err.message)
    }
  }

  async function handleDelete(id: number) {
    if (!confirm('Delete this post?')) return
    try {
      await apiFetch(`/posts/${id}`, { method: 'DELETE' })
      loadData()
    } catch (err: any) {
      alert(err.message)
    }
  }

  function openForm() {
    const now = new Date()
    now.setHours(now.getHours() + 1)
    const localIso = now.toISOString().slice(0, 16)
    setForm({ account_id: accounts[0]?.id?.toString() || '', caption: '', scheduled_at: localIso, media_type: 'image' })
    setShowForm(true)
  }

  return (
    <div>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 32 }}>
        <div>
          <h1 style={{ fontSize: 28, fontWeight: 800, color: '#fff', marginBottom: 4 }}>Posts</h1>
          <p style={{ color: '#71717a', fontSize: 14 }}>Schedule and manage Instagram posts</p>
        </div>
        <button onClick={openForm} style={btnPrimary}>+ New Post</button>
      </div>

      {/* Filters */}
      <div style={{ display: 'flex', gap: 12, marginBottom: 24, flexWrap: 'wrap' }}>
        <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)} style={{ ...inputStyle, maxWidth: 180 }}>
          <option value="">All Statuses</option>
          <option value="pending">Pending</option>
          <option value="queued">Queued</option>
          <option value="processing">Processing</option>
          <option value="published">Published</option>
          <option value="failed">Failed</option>
        </select>
        <select value={filterAccount} onChange={e => setFilterAccount(e.target.value)} style={{ ...inputStyle, maxWidth: 200 }}>
          <option value="">All Accounts</option>
          {accounts.map(a => (
            <option key={a.id} value={a.id}>@{a.ig_username}</option>
          ))}
        </select>
      </div>

      {/* New Post Modal */}
      {showForm && (
        <div style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000,
        }}>
          <div style={{ ...cardStyle, width: 520, maxWidth: '90vw' }}>
            <h2 style={{ fontSize: 20, fontWeight: 700, color: '#fff', marginBottom: 24 }}>Schedule New Post</h2>
            <form onSubmit={handleSubmit}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 13, color: '#a1a1aa', marginBottom: 6 }}>Account *</label>
                  <select
                    value={form.account_id}
                    onChange={e => setForm({ ...form, account_id: e.target.value })}
                    required
                    style={inputStyle}
                  >
                    <option value="">Select account...</option>
                    {accounts.map(a => (
                      <option key={a.id} value={a.id}>@{a.ig_username} ({a.group_name})</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: 13, color: '#a1a1aa', marginBottom: 6 }}>Media File *</label>
                  <input
                    type="file"
                    accept="image/*,video/*"
                    onChange={e => {
                      const file = e.target.files?.[0]
                      if (file) {
                        setMediaFile(file)
                        const isVideo = file.type.startsWith('video/')
                        setForm(prev => ({ ...prev, media_type: isVideo ? 'video' : 'image' }))
                      }
                    }}
                    style={inputStyle}
                  />
                  {mediaFile && (
                    <div style={{ fontSize: 12, color: '#71717a', marginTop: 4 }}>
                      {mediaFile.name} ({(mediaFile.size / 1024 / 1024).toFixed(1)} MB) — {form.media_type}
                    </div>
                  )}
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: 13, color: '#a1a1aa', marginBottom: 6 }}>Caption</label>
                  <textarea
                    value={form.caption}
                    onChange={e => setForm({ ...form, caption: e.target.value })}
                    style={{ ...inputStyle, minHeight: 100, resize: 'vertical' }}
                    placeholder="Write your caption... #hashtags @mentions"
                    maxLength={2200}
                  />
                  <div style={{ fontSize: 11, color: '#52525b', marginTop: 4, textAlign: 'right' }}>
                    {form.caption.length}/2200
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: 13, color: '#a1a1aa', marginBottom: 6 }}>Schedule Date & Time *</label>
                  <input
                    type="datetime-local"
                    value={form.scheduled_at}
                    onChange={e => setForm({ ...form, scheduled_at: e.target.value })}
                    required
                    style={inputStyle}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', gap: 12, marginTop: 24, justifyContent: 'flex-end' }}>
                <button type="button" onClick={() => { setShowForm(false); setMediaFile(null) }} style={btnSecondary}>Cancel</button>
                <button type="submit" style={btnPrimary}>Schedule Post</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Posts List */}
      {loading ? (
        <div style={{ textAlign: 'center', color: '#71717a', padding: 40 }}>Loading posts...</div>
      ) : posts.length === 0 ? (
        <div style={{ ...cardStyle, textAlign: 'center', padding: 60 }}>
          <div style={{ fontSize: 48, marginBottom: 16 }}>📝</div>
          <h3 style={{ color: '#fff', fontSize: 18, marginBottom: 8 }}>No posts yet</h3>
          <p style={{ color: '#71717a', fontSize: 14 }}>Schedule your first Instagram post</p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {posts.map(post => {
            const sc = statusColors[post.status] || statusColors.pending
            return (
              <div key={post.id} style={{ ...cardStyle, display: 'flex', gap: 16, alignItems: 'center' }}>
                {/* Media Preview */}
                <div style={{
                  width: 80, height: 80, borderRadius: 8, flexShrink: 0,
                  background: post.media_url
                    ? `url(${post.media_url}) center/cover`
                    : 'rgba(255,255,255,0.05)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  color: '#71717a', fontSize: 24,
                }}>
                  {!post.media_url && (post.media_type === 'video' ? '🎬' : '🖼')}
                </div>

                {/* Content */}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                    <span style={{ fontWeight: 600, color: '#fff', fontSize: 14 }}>@{post.ig_username}</span>
                    <span style={{
                      padding: '2px 8px', borderRadius: 10, fontSize: 11, fontWeight: 600,
                      background: sc.bg, color: sc.text,
                    }}>{post.status}</span>
                    <span style={{
                      padding: '2px 8px', borderRadius: 10, fontSize: 11,
                      background: 'rgba(255,255,255,0.05)', color: '#71717a',
                    }}>{post.media_type}</span>
                  </div>
                  <p style={{
                    fontSize: 13, color: '#a1a1aa', marginBottom: 6,
                    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                  }}>
                    {post.caption || '(no caption)'}
                  </p>
                  <div style={{ display: 'flex', gap: 16, fontSize: 12, color: '#52525b' }}>
                    <span>📅 Scheduled: {new Date(post.scheduled_at).toLocaleString()}</span>
                    {post.published_at && <span>✅ Published: {new Date(post.published_at).toLocaleString()}</span>}
                  </div>
                  {post.error_message && (
                    <div style={{
                      marginTop: 6, padding: '6px 10px', borderRadius: 6, fontSize: 12,
                      background: 'rgba(239,68,68,0.1)', color: '#ef4444',
                    }}>
                      ⚠ {post.error_message}
                    </div>
                  )}
                </div>

                {/* Actions */}
                {(post.status === 'pending' || post.status === 'failed') && (
                  <button onClick={() => handleDelete(post.id)} style={{
                    ...btnSecondary, padding: '8px 12px', color: '#ef4444', borderColor: 'rgba(239,68,68,0.2)',
                  }}>🗑</button>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}