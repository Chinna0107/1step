import React, { useState, useEffect, useMemo, useCallback } from 'react'
import Sidebar from '../../components/superadmin/Sidebar'
import { api } from '../../utils/api'
import { getTokenByRole } from '../../utils/tokenUtils'
import '../../pages/dashboard.css'
import './superadmin.css'
import './CibilRepairs.css'

const fmt = v => Number(v || 0).toLocaleString('en-IN')

function parseUrls(raw) {
  if (!raw) return []
  if (Array.isArray(raw)) return raw
  if (typeof raw === 'string' && raw.trim().startsWith('[')) {
    try { const p = JSON.parse(raw); return Array.isArray(p) ? p : [raw] } catch { return [raw] }
  }
  return [raw]
}

function parseStatusSteps(raw) {
  if (!raw) return []
  if (Array.isArray(raw)) return raw
  if (typeof raw === 'string' && raw.trim().startsWith('[')) {
    try { const p = JSON.parse(raw); if (Array.isArray(p)) return p } catch { /* fall */ }
  }
  return [{ text: String(raw), date: null }]
}

function ScoreBar({ initial, final }) {
  if (!initial) return <span style={{ color: '#94a3b8', fontSize: 12 }}>—</span>
  const pct = v => Math.min(100, Math.max(0, ((v - 300) / (900 - 300)) * 100))
  const color = v => v >= 750 ? '#059669' : v >= 650 ? '#d97706' : '#dc2626'
  return (
    <div className="cr-score-wrap">
      <div className="cr-score-row">
        <span className="cr-score-num" style={{ color: color(initial) }}>{initial}</span>
        {final ? (
          <>
            <span className="cr-score-arrow">→</span>
            <span className="cr-score-num" style={{ color: color(final) }}>{final}</span>
            {final > initial && <span className="cr-score-gain">+{final - initial}</span>}
          </>
        ) : <span className="cr-score-pending">Pending</span>}
      </div>
      <div className="cr-score-track">
        <div className="cr-score-fill init" style={{ width: `${pct(initial)}%`, background: color(initial) }} />
        {final && <div className="cr-score-fill final" style={{ width: `${pct(final)}%`, background: color(final) }} />}
      </div>
    </div>
  )
}

function PayBar({ collected, total }) {
  const pct = total > 0 ? Math.min(100, (collected / total) * 100) : 0
  return (
    <div className="cr-pay-wrap">
      <div className="cr-pay-track">
        <div className="cr-pay-fill" style={{ width: `${pct}%` }} />
      </div>
      <div className="cr-pay-labels">
        <span style={{ color: '#059669', fontWeight: 700 }}>₹{fmt(collected)}</span>
        <span style={{ color: '#94a3b8' }}>/ ₹{fmt(total)}</span>
      </div>
    </div>
  )
}

function exportCSV(rows) {
  const headers = ['ID', 'Customer', 'Phone', 'PAN', 'Branch', 'Service', 'Total Fee', 'Collected', 'Due', 'Initial Score', 'Final Score', 'Status', 'Added By', 'Date']
  const lines = rows.map(r => {
    const due = Math.max(0, Number(r.total_amount || 0) - Number(r.amount_collected || 0))
    return [
      r.id, r.customer_name || '', r.customer_phone || '', r.customer_pan || '',
      r.branch || '', r.cibil_service || '', r.total_amount || 0, r.amount_collected || 0,
      due, r.initial_score || '', r.final_score || '', r.is_active ? 'Active' : 'Closed',
      r.added_by_name || '', r.created_at ? new Date(r.created_at).toLocaleDateString('en-IN') : ''
    ].map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')
  })
  const blob = new Blob([[headers.join(','), ...lines].join('\n')], { type: 'text/csv' })
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob)
  a.download = `cibil-repairs-${new Date().toISOString().slice(0, 10)}.csv`; a.click()
}

const SORT_KEYS = { id: 'id', customer: 'customer_name', branch: 'branch', fee: 'total_amount', collected: 'amount_collected', score: 'initial_score', date: 'created_at' }

export default function SuperAdminCibilRepairs() {
  const [repairs, setRepairs] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [branchFilter, setBranchFilter] = useState('all')
  const [tab, setTab] = useState('all')
  const [sort, setSort] = useState({ key: 'date', dir: 'desc' })
  const [viewRepair, setViewRepair] = useState(null)

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const token = getTokenByRole('superadmin')
      const data = await api('/cibil-repairs/all', { headers: { Authorization: `Bearer ${token}` } })
      setRepairs(Array.isArray(data) ? data : [])
    } catch (e) { setError(e.message || 'Failed to load') }
    finally { setLoading(false) }
  }, [])

  useEffect(() => { load() }, [load])

  const branches = useMemo(() => Array.from(new Set(repairs.map(r => r.branch).filter(Boolean))).sort(), [repairs])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return repairs.filter(r => {
      if (branchFilter !== 'all' && r.branch !== branchFilter) return false
      if (tab === 'active' && !r.is_active) return false
      if (tab === 'closed' && r.is_active) return false
      if (!q) return true
      return (
        String(r.id).includes(q) ||
        (r.customer_name || '').toLowerCase().includes(q) ||
        (r.customer_phone || '').toLowerCase().includes(q) ||
        (r.customer_pan || '').toLowerCase().includes(q) ||
        (r.cibil_service || '').toLowerCase().includes(q) ||
        (r.branch || '').toLowerCase().includes(q) ||
        (r.added_by_name || '').toLowerCase().includes(q)
      )
    })
  }, [repairs, search, branchFilter, tab])

  const sorted = useMemo(() => {
    const col = SORT_KEYS[sort.key] || 'created_at'
    return [...filtered].sort((a, b) => {
      let av = a[col], bv = b[col]
      if (col === 'created_at') { av = new Date(av || 0); bv = new Date(bv || 0) }
      else if (typeof av === 'string') { av = av.toLowerCase(); bv = (bv || '').toLowerCase() }
      else { av = Number(av || 0); bv = Number(bv || 0) }
      return sort.dir === 'asc' ? (av > bv ? 1 : -1) : (av < bv ? 1 : -1)
    })
  }, [filtered, sort])

  const stats = useMemo(() => {
    const totalFee = filtered.reduce((s, r) => s + Number(r.total_amount || 0), 0)
    const collected = filtered.reduce((s, r) => s + Number(r.amount_collected || 0), 0)
    const active = filtered.filter(r => r.is_active).length
    const improved = filtered.filter(r => r.final_score && r.initial_score && r.final_score > r.initial_score).length
    return { total: filtered.length, active, closed: filtered.length - active, totalFee, collected, due: Math.max(0, totalFee - collected), improved }
  }, [filtered])

  const toggleSort = key => setSort(s => s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'desc' })
  const SortIcon = ({ k }) => sort.key === k ? (sort.dir === 'asc' ? ' ↑' : ' ↓') : <span style={{ opacity: 0.3 }}> ↕</span>

  const tabCounts = useMemo(() => ({
    all: repairs.length,
    active: repairs.filter(r => r.is_active).length,
    closed: repairs.filter(r => !r.is_active).length
  }), [repairs])

  return (
    <div className="sa-page">
      <Sidebar />
      <div className="sa-content">
        {/* Topbar */}
        <div className="dash-topbar">
          <div>
            <h1 className="dash-topbar-title">CIBIL &amp; Credit Repairs</h1>
            <p className="dash-topbar-sub">All repair cases across branches</p>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button type="button" onClick={() => exportCSV(sorted)} className="dash-btn dash-btn-secondary" style={{ fontSize: 12 }}>
              ⬇ Export CSV
            </button>
            <button type="button" onClick={load} className="dash-btn" style={{ background: '#f0f2f8', color: '#0d1f3d', border: 'none' }}>
              ↻ Refresh
            </button>
          </div>
        </div>

        <div className="cr-page-body">
          {/* KPI Cards */}
          <div className="cr-kpi-grid">
            {[
              { label: 'Total Cases', val: stats.total, sub: `${stats.active} active · ${stats.closed} closed`, icon: '📋', cls: '' },
              { label: 'Total Fee', val: `₹${fmt(stats.totalFee)}`, sub: 'Across filtered cases', icon: '💰', cls: 'fee' },
              { label: 'Collected', val: `₹${fmt(stats.collected)}`, sub: `${stats.totalFee > 0 ? Math.round((stats.collected / stats.totalFee) * 100) : 0}% recovery rate`, icon: '✅', cls: 'collected' },
              { label: 'Balance Due', val: `₹${fmt(stats.due)}`, sub: 'Pending collection', icon: '⏳', cls: 'due' },
              { label: 'Score Improved', val: stats.improved, sub: 'Cases with score gain', icon: '📈', cls: 'improved' },
            ].map((k, i) => (
              <div key={i} className={`cr-kpi-card ${k.cls}`}>
                <div className="cr-kpi-icon">{k.icon}</div>
                <div>
                  <div className="cr-kpi-label">{k.label}</div>
                  <div className="cr-kpi-val">{k.val}</div>
                  <div className="cr-kpi-sub">{k.sub}</div>
                </div>
              </div>
            ))}
          </div>

          {/* Filters */}
          <div className="sa-card" style={{ padding: '14px 18px', marginBottom: 16 }}>
            <div className="cr-filter-bar">
              <input
                type="text"
                className="cibil-search-input"
                placeholder="🔍 Search by ID, name, phone, PAN, service, employee…"
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
              <select className="cibil-filter-select" value={branchFilter} onChange={e => setBranchFilter(e.target.value)}>
                <option value="all">All Branches</option>
                {branches.map(b => <option key={b} value={b}>{b}</option>)}
              </select>
            </div>
          </div>

          {/* Tabs + Table */}
          <div className="sa-card">
            <div className="sa-card-header" style={{ flexWrap: 'wrap', gap: 10 }}>
              <div className="cr-tabs">
                {[['all', 'All'], ['active', 'Active'], ['closed', 'Closed']].map(([v, l]) => (
                  <button key={v} type="button" className={`cr-tab ${tab === v ? 'active' : ''}`} onClick={() => setTab(v)}>
                    {l} <span className="cr-tab-count">{tabCounts[v]}</span>
                  </button>
                ))}
              </div>
              <span style={{ fontSize: 13, color: '#64748b', fontWeight: 600 }}>{sorted.length} result{sorted.length !== 1 ? 's' : ''}</span>
            </div>

            <div className="sa-table-wrap">
              {loading ? (
                <div className="cr-skeleton-wrap">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className="cr-skeleton-row">
                      <div className="sa-skeleton" style={{ width: 40, height: 14 }} />
                      <div className="sa-skeleton" style={{ flex: 2, height: 14 }} />
                      <div className="sa-skeleton" style={{ flex: 1, height: 14 }} />
                      <div className="sa-skeleton" style={{ flex: 1.5, height: 14 }} />
                      <div className="sa-skeleton" style={{ flex: 2, height: 14 }} />
                      <div className="sa-skeleton" style={{ flex: 1.5, height: 14 }} />
                      <div className="sa-skeleton" style={{ width: 60, height: 14 }} />
                    </div>
                  ))}
                </div>
              ) : error ? (
                <div className="cr-state-msg error">❌ {error}</div>
              ) : sorted.length === 0 ? (
                <div className="cr-state-msg">
                  <div style={{ fontSize: 40, marginBottom: 8 }}>🔍</div>
                  <div>No repair records found.</div>
                </div>
              ) : (
                <table className="sa-table">
                  <thead>
                    <tr>
                      <th onClick={() => toggleSort('id')} className="cr-th-sort">#ID <SortIcon k="id" /></th>
                      <th onClick={() => toggleSort('customer')} className="cr-th-sort">Customer <SortIcon k="customer" /></th>
                      <th onClick={() => toggleSort('branch')} className="cr-th-sort">Branch <SortIcon k="branch" /></th>
                      <th>Service</th>
                      <th onClick={() => toggleSort('fee')} className="cr-th-sort">Payment <SortIcon k="fee" /></th>
                      <th onClick={() => toggleSort('score')} className="cr-th-sort">Score <SortIcon k="score" /></th>
                      <th>Status</th>
                      <th>Added By</th>
                      <th onClick={() => toggleSort('date')} className="cr-th-sort">Date <SortIcon k="date" /></th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {sorted.map(r => (
                      <tr key={r.id} className="cr-table-row" onClick={() => setViewRepair(r)}>
                        <td><span className="cr-id-badge">#{r.id}</span></td>
                        <td>
                          <div className="cr-customer-name">{r.customer_name || '—'}</div>
                          <div className="cr-customer-meta">{r.customer_phone || ''}{r.customer_pan ? ` · ${r.customer_pan}` : ''}</div>
                        </td>
                        <td><span className="cr-branch-tag">{r.branch || '—'}</span></td>
                        <td>
                          <div style={{ fontWeight: 600, fontSize: 13 }}>{r.cibil_service || '—'}</div>
                          {r.card_last4 && <div className="cr-customer-meta">Card •••• {r.card_last4}</div>}
                        </td>
                        <td style={{ minWidth: 140 }}>
                          <PayBar collected={Number(r.amount_collected || 0)} total={Number(r.total_amount || 0)} />
                        </td>
                        <td style={{ minWidth: 130 }}>
                          <ScoreBar initial={r.initial_score} final={r.final_score} />
                        </td>
                        <td>
                          <span className={`cibil-status-badge ${r.is_active ? 'active' : 'closed'}`}>
                            {r.is_active ? '● Active' : '○ Closed'}
                          </span>
                        </td>
                        <td style={{ fontSize: 12, color: '#475569' }}>{r.added_by_name || '—'}</td>
                        <td style={{ fontSize: 12, color: '#64748b', whiteSpace: 'nowrap' }}>
                          {r.created_at ? new Date(r.created_at).toLocaleDateString('en-IN') : '—'}
                        </td>
                        <td onClick={e => e.stopPropagation()}>
                          <button type="button" className="cibil-view-btn" onClick={() => setViewRepair(r)}>Details</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>

        {/* Detail Modal */}
        {viewRepair && <RepairModal repair={viewRepair} onClose={() => setViewRepair(null)} />}
      </div>
    </div>
  )
}

function RepairModal({ repair: r, onClose }) {
  const due = Math.max(0, Number(r.total_amount || 0) - Number(r.amount_collected || 0))
  const pct = r.total_amount > 0 ? Math.min(100, (r.amount_collected / r.total_amount) * 100) : 0
  const steps = parseStatusSteps(r.report_status)
  const docs = [
    { label: 'Initial Report', urls: parseUrls(r.initial_report_url), icon: '📄' },
    { label: 'NOC Document', urls: parseUrls(r.noc_url), icon: '📑' },
    { label: 'Middle Report', urls: parseUrls(r.middle_report_url), icon: '📊' },
    { label: 'Final Report', urls: parseUrls(r.final_report_url), icon: '✅' },
  ]

  return (
    <div className="cibil-modal-overlay" onClick={onClose}>
      <div className="cibil-modal cr-modal-enhanced" onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className="cibil-modal-header">
          <div>
            <div className="cr-modal-eyebrow">Repair Case</div>
            <div className="cr-modal-title">#{r.id} · {r.cibil_service}</div>
            <div className="cr-modal-sub">{r.customer_name} · {r.branch}</div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8 }}>
            <button onClick={onClose} className="cibil-modal-close">✕</button>
            <span className={`cibil-status-badge ${r.is_active ? 'active' : 'closed'}`} style={{ fontSize: 12 }}>
              {r.is_active ? '● Active' : '○ Closed'}
            </span>
          </div>
        </div>

        {/* Payment summary strip */}
        <div className="cr-modal-pay-strip">
          {[
            { label: 'Total Fee', val: `₹${fmt(r.total_amount)}`, color: '#0d1f3d' },
            { label: 'Collected', val: `₹${fmt(r.amount_collected)}`, color: '#059669' },
            { label: 'Balance Due', val: `₹${fmt(due)}`, color: due > 0 ? '#dc2626' : '#059669' },
            { label: 'Recovery', val: `${Math.round(pct)}%`, color: pct >= 100 ? '#059669' : '#d97706' },
          ].map((s, i) => (
            <div key={i} className="cr-modal-pay-item">
              <div className="cr-modal-pay-label">{s.label}</div>
              <div className="cr-modal-pay-val" style={{ color: s.color }}>{s.val}</div>
            </div>
          ))}
          <div className="cr-modal-pay-bar-wrap">
            <div className="cr-modal-pay-bar" style={{ width: `${pct}%` }} />
          </div>
        </div>

        <div className="cibil-modal-body cr-modal-body-enhanced">
          {/* Left: Info */}
          <div className="cr-modal-section">
            <div className="cr-section-title">📋 Case Details</div>
            <div className="cibil-info-grid">
              {[
                { label: 'Customer', value: r.customer_name || '—' },
                { label: 'Phone', value: r.customer_phone || '—' },
                { label: 'PAN', value: r.customer_pan || '—' },
                { label: 'Aadhar', value: r.customer_aadhar || '—' },
                { label: 'Branch', value: r.branch || '—' },
                { label: 'Service', value: r.cibil_service || '—' },
                { label: 'Card Last 4', value: r.card_last4 || '—' },
                { label: 'Tenure', value: `${r.tenure_days || 0} Days` },
                { label: 'Added By', value: r.added_by_name || '—' },
                { label: 'Created', value: r.created_at ? new Date(r.created_at).toLocaleDateString('en-IN') : '—' },
              ].map((f, i) => (
                <div key={i} className="cibil-info-item">
                  <div className="cr-info-label">{f.label}</div>
                  <div className="cr-info-val">{f.value}</div>
                </div>
              ))}
            </div>

            {/* Score comparison */}
            <div className="cr-score-card">
              <div className="cr-section-title" style={{ marginBottom: 12 }}>📈 Score Progress</div>
              <div className="cr-score-compare">
                <div className="cr-score-box init">
                  <div className="cr-score-box-label">Initial</div>
                  <div className="cr-score-box-val">{r.initial_score || '—'}</div>
                </div>
                <div className="cr-score-arrow-big">→</div>
                <div className="cr-score-box final">
                  <div className="cr-score-box-label">Final</div>
                  <div className="cr-score-box-val" style={{ color: r.final_score ? '#059669' : '#94a3b8' }}>
                    {r.final_score || 'Pending'}
                  </div>
                  {r.final_score && r.initial_score && r.final_score > r.initial_score && (
                    <div className="cr-score-gain-badge">+{r.final_score - r.initial_score} pts</div>
                  )}
                </div>
              </div>
            </div>

            {r.remarks && (
              <div className="cr-remarks-box">
                <div className="cr-info-label">Remarks</div>
                <div style={{ fontSize: 13, color: '#0f172a', marginTop: 4 }}>{r.remarks}</div>
              </div>
            )}
          </div>

          {/* Right: Docs + Timeline */}
          <div className="cr-modal-section">
            <div className="cr-section-title">📁 Documents</div>
            <div className="cr-docs-grid">
              {docs.map((doc, idx) => (
                <div key={idx} className={`cr-doc-card ${doc.urls.length > 0 ? 'has-files' : ''}`}>
                  <div className="cr-doc-header">
                    <span>{doc.icon}</span>
                    <span className="cr-doc-label">{doc.label}</span>
                    <span className={`cr-doc-count ${doc.urls.length > 0 ? 'has' : 'none'}`}>
                      {doc.urls.length > 0 ? `${doc.urls.length} file${doc.urls.length > 1 ? 's' : ''}` : 'Not uploaded'}
                    </span>
                  </div>
                  {doc.urls.length > 0 && (
                    <div className="cr-doc-links">
                      {doc.urls.map((link, i) => (
                        <a
                          key={i}
                          href={link.startsWith('http') || link.startsWith('/') ? link : `/${link}`}
                          target="_blank"
                          rel="noreferrer"
                          className="cr-doc-link"
                        >
                          🔗 View {doc.urls.length > 1 ? `File ${i + 1}` : 'File'}
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="cr-section-title" style={{ marginTop: 20 }}>🕐 Report Timeline</div>
            {steps.length === 0 ? (
              <div className="cr-empty-timeline">No status updates yet</div>
            ) : (
              <div className="cr-timeline">
                {steps.map((s, i) => (
                  <div key={i} className={`cr-timeline-item ${i === steps.length - 1 ? 'last' : ''}`}>
                    <div className="cr-timeline-dot" />
                    <div className="cr-timeline-content">
                      <div className="cr-timeline-text">{s.text}</div>
                      {s.date && <div className="cr-timeline-date">{new Date(s.date).toLocaleDateString('en-IN')}</div>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
