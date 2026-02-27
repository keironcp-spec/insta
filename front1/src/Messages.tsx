import React, { useState, useEffect } from 'react'
import { apiFetch } from './App'

interface Message {
  id: number
  account_id: number
  ig_username: string
  recipient_username: string
  message_text: string
  direction: string
  status: string
  error_message: string | null
  sent_at: string | null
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
  sent: { bg: 'rgba(34,197,94,0.15)', text: '#22c55e' },
  failed: { bg: 'rgba(239,68,68,0.15)', text: '#ef4444' },
}

export default function Messages() {
  const [messages, setMessages] = useState<Message[]>([])
  const [accounts, setAccounts] = useState<Account[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [filterAccount, setFilterAccount] = useState('')

  const [form, setForm] = useState({
    account_id: '',
    recipient_username: '',
    message_text: '',
  })

  // Bulk DM state
  const [showBulk, setShowBulk] = useState(false)
  const [bulkForm, setBulkForm] = useState({
    account_id: '',
    recipients: '',
    message_text: '',
  })

  useEffect(() => { loadData() }, [filterAccount])

  async function loadData() {
    try {
      const params = new URLSearchParams()
      if (filterAccount) params.set('account_id', filterAccount)

      const [msgsData, accsData] = await Promise.all([
        apiFetch(`/messages?${params.toString()}`),
        apiFetch('/accounts'),
      ])
      setMessages(msgsData)
      setAccounts(accsData)
    } catch (err) {
      console.error('Failed to load messages:', err)
    } finally {
      setLoading(false)
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    try {
      await apiFetch('/messages', {
        method: 'POST',
        body: JSON.stringify(form),
      })
      setShowForm(false)
      setForm({ account_id: '', recipient_username: '', message_text: '' })
      loadData()
    } catch (err: any) {
      alert(err.message)
    }
  }

  async function handleBulkSubmit(e: React.FormEvent) {
    e.preventDefault()
    try {
      const recipients = bulkForm.recipients
        .split('\n')
        .map(r => r.trim())
        .filter(r => r.length > 0)

      for (const recipient of recipients) {
        await apiFetch('/messages', {
          method: 'POST',
          body: JSON.stringify({
            account_id: bulkForm.account_id,
            recipient_username: recipient,
            message_text: bulkForm.message_text,
          }),
        })
      }

      setShowBulk(false)
      setBulkForm({ account_id: '', recipients: '', message_text: '' })
      loadData()
    } catch (err: any) {
      alert(err.message)
    }
  }

  function openForm() {
    setForm({ account_id: accounts[0]?.id?.toString() || '', recipient_username: '', message_text: '' })
    setShowForm(true)
  }

  function openBulk() {
    setBulkForm({ account_id: accounts[0]?.id?.toString() || '', recipients: '', message_text: '' })
    setShowBulk(true)
  }

  // Group messages by recipient for conversation view
  const conversations = new Map<string, Message[]>()
  messages.forEach(m => {
    const key = `${m.ig_username}->${m.recipient_username}`
    if (!conversations.has(key)) conversations.set(key, [])
    conversations.get(key)!.push(m)
  })

  return (
    <div>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 32 }}>
        <div>
          <h1 style={{ fontSize: 28, fontWeight: 800, color: '#fff', marginBottom: 4 }}>Messages</h1>
          <p style={{ color: '#71717a', fontSize: 14 }}>Send and track Direct Messages</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={openBulk} style={btnSecondary}>📨 Bulk DM</button>
          <button onClick={openForm} style={btnPrimary}>+ New Message</button>
        </div>
      </div>

      {/* Filter */}
      <div style={{ display: 'flex', gap: 12, marginBottom: 24 }}>
        <select value={filterAccount} onChange={e => setFilterAccount(e.target.value)} style={{ ...inputStyle, maxWidth: 200 }}>
          <option value="">All Accounts</option>
          {accounts.map(a => (
            <option key={a.id} value={a.id}>@{a.ig_username}</option>
          ))}
        </select>
      </div>

      {/* Stats Bar */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 24 }}>
        {[
          { label: 'Total', value: messages.length, color: '#fff' },
          { label: 'Sent', value: messages.filter(m => m.status === 'sent').length, color: '#22c55e' },
          { label: 'Pending', value: messages.filter(m => m.status === 'pending' || m.status === 'queued').length, color: '#f59e0b' },
          { label: 'Failed', value: messages.filter(m => m.status === 'failed').length, color: '#ef4444' },
        ].map((s, i) => (
          <div key={i} style={{
            background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)',
            borderRadius: 8, padding: '12px 16px', textAlign: 'center',
          }}>
            <div style={{ fontSize: 24, fontWeight: 800, color: s.color }}>{s.value}</div>
            <div style={{ fontSize: 12, color: '#71717a' }}>{s.label}</div>
          </div>
        ))}
      </div>

      {/* Single DM Modal */}
      {showForm && (
        <div style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000,
        }}>
          <div style={{ ...cardStyle, width: 480, maxWidth: '90vw' }}>
            <h2 style={{ fontSize: 20, fontWeight: 700, color: '#fff', marginBottom: 24 }}>Send Direct Message</h2>
            <form onSubmit={handleSubmit}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 13, color: '#a1a1aa', marginBottom: 6 }}>From Account *</label>
                  <select value={form.account_id} onChange={e => setForm({ ...form, account_id: e.target.value })} required style={inputStyle}>
                    <option value="">Select account...</option>
                    {accounts.map(a => (
                      <option key={a.id} value={a.id}>@{a.ig_username}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 13, color: '#a1a1aa', marginBottom: 6 }}>Recipient Username *</label>
                  <input
                    value={form.recipient_username}
                    onChange={e => setForm({ ...form, recipient_username: e.target.value })}
                    required placeholder="username (without @)"
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 13, color: '#a1a1aa', marginBottom: 6 }}>Message *</label>
                  <textarea
                    value={form.message_text}
                    onChange={e => setForm({ ...form, message_text: e.target.value })}
                    required
                    style={{ ...inputStyle, minHeight: 100, resize: 'vertical' }}
                    placeholder="Type your message..."
                  />
                </div>
              </div>
              <div style={{ display: 'flex', gap: 12, marginTop: 24, justifyContent: 'flex-end' }}>
                <button type="button" onClick={() => setShowForm(false)} style={btnSecondary}>Cancel</button>
                <button type="submit" style={btnPrimary}>Send Message</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk DM Modal */}
      {showBulk && (
        <div style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000,
        }}>
          <div style={{ ...cardStyle, width: 520, maxWidth: '90vw' }}>
            <h2 style={{ fontSize: 20, fontWeight: 700, color: '#fff', marginBottom: 24 }}>Bulk Direct Messages</h2>
            <form onSubmit={handleBulkSubmit}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 13, color: '#a1a1aa', marginBottom: 6 }}>From Account *</label>
                  <select value={bulkForm.account_id} onChange={e => setBulkForm({ ...bulkForm, account_id: e.target.value })} required style={inputStyle}>
                    <option value="">Select account...</option>
                    {accounts.map(a => (
                      <option key={a.id} value={a.id}>@{a.ig_username}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 13, color: '#a1a1aa', marginBottom: 6 }}>Recipients (one per line) *</label>
                  <textarea
                    value={bulkForm.recipients}
                    onChange={e => setBulkForm({ ...bulkForm, recipients: e.target.value })}
                    required
                    style={{ ...inputStyle, minHeight: 100, resize: 'vertical' }}
                    placeholder={"username1\nusername2\nusername3"}
                  />
                  <div style={{ fontSize: 11, color: '#52525b', marginTop: 4 }}>
                    {bulkForm.recipients.split('\n').filter(r => r.trim()).length} recipients
                  </div>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 13, color: '#a1a1aa', marginBottom: 6 }}>Message *</label>
                  <textarea
                    value={bulkForm.message_text}
                    onChange={e => setBulkForm({ ...bulkForm, message_text: e.target.value })}
                    required
                    style={{ ...inputStyle, minHeight: 100, resize: 'vertical' }}
                    placeholder="Type your message..."
                  />
                </div>
              </div>
              <div style={{ display: 'flex', gap: 12, marginTop: 24, justifyContent: 'flex-end' }}>
                <button type="button" onClick={() => setShowBulk(false)} style={btnSecondary}>Cancel</button>
                <button type="submit" style={btnPrimary}>Send to All</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Messages List */}
      {loading ? (
        <div style={{ textAlign: 'center', color: '#71717a', padding: 40 }}>Loading messages...</div>
      ) : messages.length === 0 ? (
        <div style={{ ...cardStyle, textAlign: 'center', padding: 60 }}>
          <div style={{ fontSize: 48, marginBottom: 16 }}>💬</div>
          <h3 style={{ color: '#fff', fontSize: 18, marginBottom: 8 }}>No messages yet</h3>
          <p style={{ color: '#71717a', fontSize: 14 }}>Send your first Direct Message</p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {messages.map(msg => {
            const sc = statusColors[msg.status] || statusColors.pending
            return (
              <div key={msg.id} style={{
                ...cardStyle, padding: 16,
                display: 'flex', gap: 12, alignItems: 'flex-start',
              }}>
                {/* Direction indicator */}
                <div style={{
                  width: 36, height: 36, borderRadius: '50%', flexShrink: 0,
                  background: msg.direction === 'outgoing'
                    ? 'linear-gradient(135deg, #e1306c, #fd1d1d)'
                    : 'rgba(59,130,246,0.2)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: 14,
                }}>
                  {msg.direction === 'outgoing' ? '↗' : '↙'}
                </div>

                {/* Content */}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: 600, color: '#fff', fontSize: 13 }}>@{msg.ig_username}</span>
                    <span style={{ color: '#52525b', fontSize: 12 }}>→</span>
                    <span style={{ fontWeight: 600, color: '#a1a1aa', fontSize: 13 }}>@{msg.recipient_username}</span>
                    <span style={{
                      padding: '2px 8px', borderRadius: 10, fontSize: 11, fontWeight: 600,
                      background: sc.bg, color: sc.text,
                    }}>{msg.status}</span>
                  </div>
                  <p style={{ fontSize: 13, color: '#d4d4d8', marginBottom: 4, lineHeight: 1.5 }}>
                    {msg.message_text}
                  </p>
                  <div style={{ fontSize: 11, color: '#52525b' }}>
                    {new Date(msg.created_at).toLocaleString()}
                    {msg.sent_at && ` · Sent: ${new Date(msg.sent_at).toLocaleString()}`}
                  </div>
                  {msg.error_message && (
                    <div style={{
                      marginTop: 4, padding: '4px 8px', borderRadius: 4, fontSize: 11,
                      background: 'rgba(239,68,68,0.1)', color: '#ef4444',
                    }}>
                      ⚠ {msg.error_message}
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}