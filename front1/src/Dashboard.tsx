import React, { useState, useEffect } from 'react'
import { apiFetch } from './App'
import { LineChart, Line, AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts'

interface DashboardData {
  accounts: { total: string; active: string }
  posts: { total: string; pending: string; published: string; failed: string; in_progress: string }
  messages: { total: string; sent: string; failed: string; pending: string }
  metrics: { total_followers: string | null; total_likes: string | null; total_reels_views: string | null }
  workers: { isRunning: boolean; totalWorkers: number; activeWorkers: number }
}

interface MetricPoint {
  ig_username: string
  followers: number
  following: number
  posts_count: number
  likes_total: number
  reels_views: number
  recorded_at: string
}

const COLORS = ['#e1306c', '#fd1d1d', '#f77737', '#fcaf45', '#833ab4', '#405de6', '#5851db', '#c13584']

const cardStyle: React.CSSProperties = {
  background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)',
  borderRadius: 12, padding: 24,
}

const statCardStyle = (gradient: string): React.CSSProperties => ({
  ...cardStyle,
  position: 'relative', overflow: 'hidden',
})

export default function Dashboard() {
  const [data, setData] = useState<DashboardData | null>(null)
  const [metrics, setMetrics] = useState<MetricPoint[]>([])
  const [loading, setLoading] = useState(true)
  const [timeRange, setTimeRange] = useState<'7' | '14' | '30'>('7')

  useEffect(() => {
    loadData()
    const interval = setInterval(loadData, 30000)
    return () => clearInterval(interval)
  }, [timeRange])

  async function loadData() {
    try {
      const [dashData, metricsData] = await Promise.all([
        apiFetch('/dashboard'),
        apiFetch(`/metrics?days=${timeRange}`),
      ])
      setData(dashData)
      setMetrics(metricsData)
    } catch (err) {
      console.error('Failed to load dashboard:', err)
    } finally {
      setLoading(false)
    }
  }

  if (loading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '60vh' }}>
        <div style={{ color: '#71717a', fontSize: 16 }}>Loading dashboard...</div>
      </div>
    )
  }

  const totalFollowers = parseInt(data?.metrics?.total_followers || '0')
  const totalLikes = parseInt(data?.metrics?.total_likes || '0')
  const totalReelsViews = parseInt(data?.metrics?.total_reels_views || '0')
  const totalAccounts = parseInt(data?.accounts?.total || '0')
  const activeAccounts = parseInt(data?.accounts?.active || '0')

  // Aggregate metrics by date for chart
  const metricsMap = new Map<string, { date: string; followers: number; likes: number; reels: number }>()
  metrics.forEach(m => {
    const date = new Date(m.recorded_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    const existing = metricsMap.get(date) || { date, followers: 0, likes: 0, reels: 0 }
    existing.followers += m.followers
    existing.likes += m.likes_total
    existing.reels += m.reels_views
    metricsMap.set(date, existing)
  })
  const chartData = Array.from(metricsMap.values())

  // Post status for pie chart
  const postStatusData = [
    { name: 'Published', value: parseInt(data?.posts?.published || '0'), color: '#22c55e' },
    { name: 'Pending', value: parseInt(data?.posts?.pending || '0'), color: '#f59e0b' },
    { name: 'In Progress', value: parseInt(data?.posts?.in_progress || '0'), color: '#3b82f6' },
    { name: 'Failed', value: parseInt(data?.posts?.failed || '0'), color: '#ef4444' },
  ].filter(d => d.value > 0)

  return (
    <div>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 32 }}>
        <div>
          <h1 style={{ fontSize: 28, fontWeight: 800, color: '#fff', marginBottom: 4 }}>Dashboard</h1>
          <p style={{ color: '#71717a', fontSize: 14 }}>
            Overview of your Instagram automation
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {(['7', '14', '30'] as const).map(d => (
            <button
              key={d}
              onClick={() => setTimeRange(d)}
              style={{
                padding: '8px 16px', borderRadius: 8, border: 'none', cursor: 'pointer',
                fontSize: 13, fontWeight: 500,
                background: timeRange === d ? 'rgba(225,48,108,0.2)' : 'rgba(255,255,255,0.05)',
                color: timeRange === d ? '#e1306c' : '#71717a',
              }}
            >{d}d</button>
          ))}
        </div>
      </div>

      {/* Stats Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16, marginBottom: 32 }}>
        <StatCard label="Total Followers" value={formatNumber(totalFollowers)} icon="👥" color="#e1306c" />
        <StatCard label="Active Accounts" value={`${activeAccounts}/${totalAccounts}`} icon="📱" color="#833ab4" />
        <StatCard label="Posts Published" value={data?.posts?.published || '0'} icon="📝" color="#22c55e" />
        <StatCard label="Messages Sent" value={data?.messages?.sent || '0'} icon="💬" color="#3b82f6" />
        <StatCard label="Total Likes" value={formatNumber(totalLikes)} icon="❤️" color="#fd1d1d" />
        <StatCard label="Reels Views" value={formatNumber(totalReelsViews)} icon="🎬" color="#f77737" />
      </div>

      {/* Charts Row */}
      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 16, marginBottom: 32 }}>
        {/* Followers Growth Chart */}
        <div style={cardStyle}>
          <h3 style={{ fontSize: 16, fontWeight: 600, color: '#fff', marginBottom: 20 }}>Followers Growth</h3>
          {chartData.length > 0 ? (
            <ResponsiveContainer width="100%" height={280}>
              <AreaChart data={chartData}>
                <defs>
                  <linearGradient id="colorFollowers" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#e1306c" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#e1306c" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
                <XAxis dataKey="date" stroke="#71717a" fontSize={12} />
                <YAxis stroke="#71717a" fontSize={12} tickFormatter={formatNumber} />
                <Tooltip
                  contentStyle={{ background: '#1a1a2e', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, color: '#fff' }}
                  labelStyle={{ color: '#a1a1aa' }}
                />
                <Area type="monotone" dataKey="followers" stroke="#e1306c" fill="url(#colorFollowers)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <div style={{ height: 280, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#71717a' }}>
              No metrics data yet. Add accounts to start tracking.
            </div>
          )}
        </div>

        {/* Post Status Pie */}
        <div style={cardStyle}>
          <h3 style={{ fontSize: 16, fontWeight: 600, color: '#fff', marginBottom: 20 }}>Post Status</h3>
          {postStatusData.length > 0 ? (
            <ResponsiveContainer width="100%" height={280}>
              <PieChart>
                <Pie data={postStatusData} cx="50%" cy="50%" innerRadius={60} outerRadius={90} dataKey="value" paddingAngle={4}>
                  {postStatusData.map((entry, i) => (
                    <Cell key={i} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{ background: '#1a1a2e', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, color: '#fff' }}
                />
              </PieChart>
            </ResponsiveContainer>
          ) : (
            <div style={{ height: 280, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#71717a' }}>
              No posts yet
            </div>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 8 }}>
            {postStatusData.map((d, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                <div style={{ width: 8, height: 8, borderRadius: '50%', background: d.color }} />
                <span style={{ color: '#a1a1aa' }}>{d.name}: {d.value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Worker Status */}
      <div style={cardStyle}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h3 style={{ fontSize: 16, fontWeight: 600, color: '#fff' }}>Worker Pool Status</h3>
          <div style={{
            padding: '4px 12px', borderRadius: 20, fontSize: 12, fontWeight: 600,
            background: data?.workers?.isRunning ? 'rgba(34,197,94,0.15)' : 'rgba(239,68,68,0.15)',
            color: data?.workers?.isRunning ? '#22c55e' : '#ef4444',
          }}>
            {data?.workers?.isRunning ? '● Running' : '● Stopped'}
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16 }}>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 32, fontWeight: 800, color: '#fff' }}>{data?.workers?.totalWorkers || 0}</div>
            <div style={{ fontSize: 13, color: '#71717a' }}>Total Workers</div>
          </div>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 32, fontWeight: 800, color: '#22c55e' }}>{data?.workers?.activeWorkers || 0}</div>
            <div style={{ fontSize: 13, color: '#71717a' }}>Active Now</div>
          </div>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 32, fontWeight: 800, color: '#f59e0b' }}>
              {(data?.workers?.totalWorkers || 0) - (data?.workers?.activeWorkers || 0)}
            </div>
            <div style={{ fontSize: 13, color: '#71717a' }}>Idle</div>
          </div>
        </div>
      </div>
    </div>
  )
}

/* ─── Stat Card Component ─── */
function StatCard({ label, value, icon, color }: { label: string; value: string; icon: string; color: string }) {
  return (
    <div style={{
      ...cardStyle, position: 'relative', overflow: 'hidden',
    }}>
      <div style={{
        position: 'absolute', top: -20, right: -20, width: 80, height: 80,
        borderRadius: '50%', background: color, opacity: 0.06,
      }} />
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <span style={{ fontSize: 13, color: '#71717a' }}>{label}</span>
        <span style={{ fontSize: 20 }}>{icon}</span>
      </div>
      <div style={{ fontSize: 28, fontWeight: 800, color: '#fff' }}>{value}</div>
    </div>
  )
}

/* ─── Helpers ─── */
function formatNumber(n: number | string): string {
  const num = typeof n === 'string' ? parseInt(n) : n
  if (isNaN(num)) return '0'
  if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M'
  if (num >= 1000) return (num / 1000).toFixed(1) + 'K'
  return num.toString()
}