'use client'

import { useEffect, useState, useCallback, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '../../supabase'

// ── Types ──────────────────────────────────────────────────
type Role = 'viewer' | 'accountant' | 'admin'

interface Profile {
  id: string
  full_name: string | null
  role: Role
  is_active: boolean
  created_at: string
}

interface AuditRow {
  id: number
  changed_at: string
  user_email: string | null
  role: Role | null
  action: string
  action_th: string
  table_name: string | null
  record_id: string | null
  old_data: Record<string, unknown> | null
  new_data: Record<string, unknown> | null
  note: string | null
}

const PAGE_SIZE = 30

const ROLE_LABELS: Record<Role, string> = {
  viewer: 'ผู้ตรวจสอบ',
  accountant: 'นักบัญชี',
  admin: 'ผู้ดูแลระบบ',
}

const ROLE_DESCS: Record<Role, string> = {
  viewer: 'ดูรายงานและ Export ได้ ไม่สามารถบันทึกหรือแก้ไขรายการใดได้',
  accountant: 'บันทึกรายรับ-รายจ่ายได้ แนบสลิปได้ ดูรายงานได้ แต่แก้ไขย้อนหลังไม่ได้',
  admin: 'ทุกสิทธิ์ — บันทึก แก้ไขย้อนหลัง จัดการผู้ใช้ ดู Audit Log',
}

const TABLE_LABELS: Record<string, string> = {
  transactions: 'รายรับ-รายจ่าย',
  chart_of_accounts: 'ผังบัญชี',
  profiles: 'ผู้ใช้งาน',
  bank_accounts: 'บัญชีธนาคาร',
  cash_bank_transfers: 'โอนเงิน',
  temple_settings: 'ตั้งค่าวัด',
  period_locks: 'ล็อกงวด',
  report: 'รายงาน',
}

const ACTION_STYLE: Record<string, string> = {
  INSERT: 'bg-emerald-50 text-emerald-700',
  UPDATE: 'bg-amber-50 text-amber-700',
  DELETE: 'bg-red-50 text-red-700',
  EXPORT_CSV: 'bg-blue-50 text-blue-700',
  EXPORT_EXCEL: 'bg-blue-50 text-blue-700',
  EXPORT_PDF: 'bg-blue-50 text-blue-700',
  PRINT: 'bg-blue-50 text-blue-700',
}

const ROLE_STYLE: Record<Role, string> = {
  admin: 'bg-purple-50 text-purple-700',
  accountant: 'bg-amber-50 text-amber-700',
  viewer: 'bg-emerald-50 text-emerald-700',
}

// ── Toast ──────────────────────────────────────────────────
type ToastType = 'success' | 'error' | 'info'
interface Toast { id: number; msg: string; type: ToastType }

// ── Main Component ─────────────────────────────────────────
export default function AdminPage() {
  const router = useRouter()
  const [tab, setTab] = useState<'users' | 'audit'>('users')
  const [myEmail, setMyEmail] = useState('')
  const [toasts, setToasts] = useState<Toast[]>([])
  const toastId = useRef(0)

  // users
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [usersLoading, setUsersLoading] = useState(true)
  const [pendingRole, setPendingRole] = useState<{ p: Profile; newRole: Role } | null>(null)
  const [pendingToggle, setPendingToggle] = useState<{ p: Profile; newActive: boolean } | null>(null)
  const [showAddModal, setShowAddModal] = useState(false)
  const [addName, setAddName] = useState('')
  const [addEmail, setAddEmail] = useState('')
  const [addRole, setAddRole] = useState<Role>('accountant')

  // audit
  const [auditRows, setAuditRows] = useState<AuditRow[]>([])
  const [auditTotal, setAuditTotal] = useState(0)
  const [auditPage, setAuditPage] = useState(1)
  const [auditLoading, setAuditLoading] = useState(true)
  const [expandedRows, setExpandedRows] = useState<Set<number>>(new Set())
  const [fAction, setFAction] = useState('')
  const [fRole, setFRole] = useState('')
  const [fTable, setFTable] = useState('')
  const [fFrom, setFFrom] = useState('')
  const [fTo, setFTo] = useState('')
  const [fEmail, setFEmail] = useState('')
  const debRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // ── toast helper ──
  const toast = useCallback((msg: string, type: ToastType = 'success') => {
    const id = ++toastId.current
    setToasts(t => [...t, { id, msg, type }])
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 3200)
  }, [])

  // ── auth guard ──
  useEffect(() => {
    ;(async () => {
      const { data: { user } } = await supabase.auth.getUser()
      //if (!user) { router.push('/'); return }
      const { data: role } = await supabase.rpc('get_my_role')
      //if (role !== 'admin') { alert('ไม่มีสิทธิ์เข้าถึงหน้านี้'); router.push('/'); return }
      setMyEmail(user?.email ?? '')
    })()
  }, [router])

  // ── load users ──
  const loadUsers = useCallback(async () => {
    setUsersLoading(true)
    const { data, error } = await supabase
      .from('profiles')
      .select('id, full_name, role, is_active, created_at')
      .order('created_at', { ascending: true })
    if (error) { toast(error.message, 'error'); setUsersLoading(false); return }
    setProfiles((data ?? []) as Profile[])
    setUsersLoading(false)
  }, [toast])

  useEffect(() => { loadUsers() }, [loadUsers])

  // ── load audit ──
  const loadAudit = useCallback(async (page = 1) => {
    setAuditLoading(true)
    setAuditPage(page)
    let q = supabase
      .from('v_audit_log')
      .select('*', { count: 'exact' })
      .order('changed_at', { ascending: false })
      .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1)

    if (fAction) q = q.eq('action', fAction)
    if (fRole)   q = q.eq('role', fRole)
    if (fTable)  q = q.eq('table_name', fTable)
    if (fFrom)   q = q.gte('changed_at', fFrom)
    if (fTo)     q = q.lte('changed_at', fTo + 'T23:59:59')
    if (fEmail)  q = q.ilike('user_email', `%${fEmail}%`)

    const { data, error, count } = await q
    if (error) { toast(error.message, 'error'); setAuditLoading(false); return }
    setAuditRows((data ?? []) as AuditRow[])
    setAuditTotal(count ?? 0)
    setAuditLoading(false)
  }, [fAction, fRole, fTable, fFrom, fTo, fEmail, toast])

  useEffect(() => { if (tab === 'audit') loadAudit(1) }, [tab, loadAudit])

  // debounce email filter
  useEffect(() => {
    if (debRef.current) clearTimeout(debRef.current)
    debRef.current = setTimeout(() => { if (tab === 'audit') loadAudit(1) }, 400)
  }, [fEmail]) // eslint-disable-line

  // ── role change ──
  const confirmRoleChange = async () => {
    if (!pendingRole) return
    const { p, newRole } = pendingRole
    const { error } = await supabase.from('profiles').update({ role: newRole }).eq('id', p.id)
    if (error) { toast(error.message, 'error') }
    else { toast(`เปลี่ยนสิทธิ์ "${p.full_name}" เป็น ${ROLE_LABELS[newRole]} แล้ว`) }
    setPendingRole(null)
    loadUsers()
  }

  // ── toggle active ──
  const confirmToggle = async () => {
    if (!pendingToggle) return
    const { p, newActive } = pendingToggle
    const { error } = await supabase.from('profiles').update({ is_active: newActive }).eq('id', p.id)
    if (error) { toast(error.message, 'error') }
    else { toast(newActive ? `เปิดการใช้งาน "${p.full_name}" แล้ว` : `ปิดการใช้งาน "${p.full_name}" แล้ว`) }
    setPendingToggle(null)
    loadUsers()
  }

  // ── export audit csv ──
  const exportAudit = async () => {
    toast('กำลัง Export...', 'info')
    const { data } = await supabase.from('v_audit_log').select('*').order('changed_at', { ascending: false })
    if (!data) { toast('Export ไม่สำเร็จ', 'error'); return }
    const headers = ['วันที่', 'ผู้ใช้', 'role', 'การกระทำ', 'ตาราง', 'record_id', 'หมายเหตุ']
    const rows = data.map((r: AuditRow) => [
      new Date(r.changed_at).toLocaleString('th-TH'),
      r.user_email ?? '', r.role ?? '',
      r.action_th ?? r.action,
      r.table_name ?? '', r.record_id ?? '', r.note ?? '',
    ])
    const csv = '\uFEFF' + [headers, ...rows]
      .map(r => r.map((v: unknown) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url  = URL.createObjectURL(blob)
    const a    = document.createElement('a')
    a.href = url; a.download = `audit_log_${new Date().toISOString().slice(0,10)}.csv`; a.click()
    URL.revokeObjectURL(url)
    await supabase.rpc('log_export', { p_action: 'EXPORT_CSV', p_note: 'audit log export' })
    toast('Export สำเร็จ')
  }

  // ── helpers ──
  const fmtDate = (ts: string) => {
    const d = new Date(ts)
    return {
      date: d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' }),
      time: d.toLocaleTimeString('th-TH'),
    }
  }

  const initials = (name: string | null) =>
    (name ?? '?').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()

  const totalPages = Math.ceil(auditTotal / PAGE_SIZE)

  // ── KPI counts ──
  const kpi = {
    total:      profiles.length,
    admin:      profiles.filter(p => p.role === 'admin').length,
    accountant: profiles.filter(p => p.role === 'accountant').length,
    viewer:     profiles.filter(p => p.role === 'viewer').length,
  }

  // ── audit stats ──
  const auditStats = {
    insert: auditRows.filter(r => r.action === 'INSERT').length,
    update: auditRows.filter(r => r.action === 'UPDATE').length,
    delete: auditRows.filter(r => r.action === 'DELETE').length,
    export: auditRows.filter(r => ['EXPORT_CSV','EXPORT_EXCEL','EXPORT_PDF','PRINT'].includes(r.action)).length,
  }

  // ══════════════════════════════════════════════════════════
  return (
    <div className="min-h-screen" style={{ background: '#FAF6EE', fontFamily: "'IBM Plex Sans Thai', sans-serif" }}>

      {/* TOAST */}
      <div className="fixed top-16 right-4 z-50 flex flex-col gap-2 pointer-events-none">
        {toasts.map(t => (
          <div key={t.id} className={`px-4 py-2.5 rounded-lg text-sm font-medium text-white shadow-lg transition-all ${
            t.type === 'success' ? 'bg-emerald-700' : t.type === 'error' ? 'bg-red-700' : 'bg-stone-800'
          }`}>{t.msg}</div>
        ))}
      </div>

      {/* NAV */}
      <nav className="fixed top-0 left-0 right-0 z-40 flex items-center gap-3 px-6 h-14"
        style={{ background: '#6B1E1E', boxShadow: '0 1px 4px rgba(0,0,0,0.22)' }}>
        <span className="font-serif text-white font-bold text-sm flex items-center gap-2">
          <span className="w-8 h-8 rounded-lg flex items-center justify-center text-base"
            style={{ background: 'rgba(255,255,255,0.12)' }}>🏛</span>
          วัดปากน้ำ
        </span>
        <div className="w-px h-6 mx-2" style={{ background: 'rgba(255,255,255,0.18)' }} />
        {(['users', 'audit'] as const).map(t => (
          <button key={t} onClick={() => setTab(t)}
            className="px-4 py-1.5 rounded-full text-sm font-medium transition-all"
            style={{
              color: tab === t ? '#E8A020' : 'rgba(255,255,255,0.65)',
              background: tab === t ? 'rgba(232,160,32,0.13)' : 'transparent',
            }}>
            {t === 'users' ? 'จัดการผู้ใช้งาน' : 'Audit Log'}
          </button>
        ))}
        <div className="ml-auto flex items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider px-2 py-1 rounded-full"
            style={{ background: 'rgba(232,160,32,0.18)', color: '#E8A020' }}>admin</span>
          <span className="text-xs px-3 py-1 rounded-full" style={{ color: 'rgba(255,255,255,0.55)', background: 'rgba(255,255,255,0.08)' }}>{myEmail}</span>
          <a href="/" className="text-xs px-3 py-1 rounded-full border transition-colors"
            style={{ color: 'rgba(255,255,255,0.55)', borderColor: 'rgba(255,255,255,0.2)' }}>← กลับ</a>
        </div>
      </nav>

      <div className="pt-14 px-6 pb-12 max-w-5xl mx-auto">

        {/* ══ TAB: USERS ══ */}
        {tab === 'users' && (
          <div className="mt-6">
            {/* KPI */}
            <div className="grid grid-cols-4 gap-3 mb-5">
              {[
                { label: 'ทั้งหมด', val: kpi.total, color: '#6B1E1E' },
                { label: 'Admin', val: kpi.admin, color: '#5B2C8D' },
                { label: 'นักบัญชี', val: kpi.accountant, color: '#B8860B' },
                { label: 'ผู้ตรวจสอบ', val: kpi.viewer, color: '#2D6A4F' },
              ].map(k => (
                <div key={k.label} className="rounded-xl p-4 relative overflow-hidden"
                  style={{ background: '#fff', border: '0.5px solid rgba(107,30,30,0.13)' }}>
                  <div className="absolute top-0 left-0 right-0 h-0.5" style={{ background: k.color }} />
                  <div className="text-xs font-semibold uppercase tracking-wider mb-2" style={{ color: 'rgba(30,10,10,0.52)' }}>{k.label}</div>
                  <div className="text-3xl font-bold font-serif" style={{ color: k.color }}>{k.val}</div>
                </div>
              ))}
            </div>

            {/* USER TABLE */}
            <div className="rounded-xl overflow-hidden" style={{ background: '#fff', border: '0.5px solid rgba(107,30,30,0.13)' }}>
              <div className="flex items-center justify-between px-5 py-3.5" style={{ borderBottom: '0.5px solid rgba(107,30,30,0.13)' }}>
                <div>
                  <div className="font-serif font-semibold text-sm" style={{ color: '#6B1E1E' }}>รายชื่อผู้ใช้งาน</div>
                  <div className="text-xs mt-0.5" style={{ color: 'rgba(30,10,10,0.52)' }}>เปลี่ยน role และสถานะได้ทันที — บันทึกอัตโนมัติ</div>
                </div>
                <button onClick={() => setShowAddModal(true)}
                  className="px-3 py-1.5 rounded-full text-xs font-medium text-white transition-all active:scale-95"
                  style={{ background: '#6B1E1E' }}>+ เพิ่มผู้ใช้งาน</button>
              </div>

              {usersLoading ? (
                <div className="text-center py-12 text-sm" style={{ color: 'rgba(30,10,10,0.52)' }}>กำลังโหลด...</div>
              ) : (
                <table className="w-full border-collapse">
                  <thead>
                    <tr style={{ background: '#FAF6EE' }}>
                      {['ผู้ใช้งาน', 'สิทธิ์', 'เปิดใช้งาน', 'วันที่สร้าง'].map(h => (
                        <th key={h} className="text-left px-4 py-2.5 text-xs font-semibold uppercase tracking-wider"
                          style={{ color: 'rgba(30,10,10,0.52)', borderBottom: '0.5px solid rgba(107,30,30,0.13)' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {profiles.map(p => (
                      <tr key={p.id} className="hover:bg-stone-50 transition-colors"
                        style={{ borderBottom: '0.5px solid rgba(107,30,30,0.10)' }}>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-semibold ${ROLE_STYLE[p.role]}`}>
                              {initials(p.full_name)}
                            </div>
                            <div>
                              <div className="text-sm font-medium">{p.full_name ?? '—'}</div>
                              <div className="text-xs" style={{ color: 'rgba(30,10,10,0.45)' }}>{p.id.slice(0, 8)}...</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <select
                            className="text-xs rounded-full px-3 py-1.5 border appearance-none cursor-pointer"
                            style={{ borderColor: 'rgba(107,30,30,0.22)', background: '#FAF6EE', fontFamily: 'inherit' }}
                            value={p.role}
                            onChange={e => setPendingRole({ p, newRole: e.target.value as Role })}>
                            <option value="viewer">viewer — ผู้ตรวจสอบ</option>
                            <option value="accountant">accountant — นักบัญชี</option>
                            <option value="admin">admin — ผู้ดูแล</option>
                          </select>
                        </td>
                        <td className="px-4 py-3">
                          <button
                            onClick={() => setPendingToggle({ p, newActive: !p.is_active })}
                            className={`relative w-9 h-5 rounded-full transition-colors ${p.is_active ? 'bg-emerald-600' : 'bg-stone-300'}`}>
                            <span className={`absolute top-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform ${p.is_active ? 'translate-x-4' : 'translate-x-0.5'}`} />
                          </button>
                        </td>
                        <td className="px-4 py-3 text-xs" style={{ color: 'rgba(30,10,10,0.52)' }}>
                          {new Date(p.created_at).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}

        {/* ══ TAB: AUDIT ══ */}
        {tab === 'audit' && (
          <div className="mt-6">
            <div className="rounded-xl overflow-hidden" style={{ background: '#fff', border: '0.5px solid rgba(107,30,30,0.13)' }}>
              <div className="flex items-center justify-between px-5 py-3.5" style={{ borderBottom: '0.5px solid rgba(107,30,30,0.13)' }}>
                <div>
                  <div className="font-serif font-semibold text-sm" style={{ color: '#6B1E1E' }}>Audit Log — ประวัติการเปลี่ยนแปลง</div>
                  <div className="text-xs mt-0.5" style={{ color: 'rgba(30,10,10,0.52)' }}>บันทึกโดย Database Trigger — ลบย้อนหลังไม่ได้</div>
                </div>
                <button onClick={exportAudit}
                  className="px-3 py-1.5 rounded-full text-xs font-medium text-white transition-all active:scale-95"
                  style={{ background: '#B8860B' }}>⬇ Export CSV</button>
              </div>

              {/* FILTERS */}
              <div className="flex flex-wrap gap-3 px-5 py-3" style={{ borderBottom: '0.5px solid rgba(107,30,30,0.13)' }}>
                {[
                  { label: 'การกระทำ', val: fAction, set: setFAction, opts: [
                    ['','ทั้งหมด'],['INSERT','บันทึกใหม่'],['UPDATE','แก้ไข'],['DELETE','ลบ'],
                    ['EXPORT_CSV','Export CSV'],['EXPORT_EXCEL','Export Excel'],['EXPORT_PDF','Export PDF'],['PRINT','พิมพ์'],
                  ]},
                  { label: 'Role', val: fRole, set: setFRole, opts: [
                    ['','ทั้งหมด'],['admin','admin'],['accountant','accountant'],['viewer','viewer'],
                  ]},
                  { label: 'ตาราง', val: fTable, set: setFTable, opts: [
                    ['','ทั้งหมด'],['transactions','transactions'],['chart_of_accounts','chart_of_accounts'],
                    ['profiles','profiles'],['bank_accounts','bank_accounts'],
                    ['cash_bank_transfers','cash_bank_transfers'],['temple_settings','temple_settings'],
                    ['period_locks','period_locks'],['report','report'],
                  ]},
                ].map(f => (
                  <div key={f.label}>
                    <div className="text-xs font-medium mb-1" style={{ color: 'rgba(30,10,10,0.52)' }}>{f.label}</div>
                    <select className="text-xs rounded-lg px-2 py-1.5 border"
                      style={{ borderColor: 'rgba(107,30,30,0.13)', background: '#FAF6EE', fontFamily: 'inherit' }}
                      value={f.val} onChange={e => { f.set(e.target.value); loadAudit(1) }}>
                      {f.opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                  </div>
                ))}
                <div>
                  <div className="text-xs font-medium mb-1" style={{ color: 'rgba(30,10,10,0.52)' }}>ตั้งแต่</div>
                  <input type="date" className="text-xs rounded-lg px-2 py-1.5 border"
                    style={{ borderColor: 'rgba(107,30,30,0.13)', background: '#FAF6EE' }}
                    value={fFrom} onChange={e => { setFFrom(e.target.value); loadAudit(1) }} />
                </div>
                <div>
                  <div className="text-xs font-medium mb-1" style={{ color: 'rgba(30,10,10,0.52)' }}>ถึง</div>
                  <input type="date" className="text-xs rounded-lg px-2 py-1.5 border"
                    style={{ borderColor: 'rgba(107,30,30,0.13)', background: '#FAF6EE' }}
                    value={fTo} onChange={e => { setFTo(e.target.value); loadAudit(1) }} />
                </div>
                <div>
                  <div className="text-xs font-medium mb-1" style={{ color: 'rgba(30,10,10,0.52)' }}>อีเมล</div>
                  <input type="text" placeholder="ค้นหา..." className="text-xs rounded-lg px-2 py-1.5 border w-36"
                    style={{ borderColor: 'rgba(107,30,30,0.13)', background: '#FAF6EE' }}
                    value={fEmail} onChange={e => setFEmail(e.target.value)} />
                </div>
                <div className="flex items-end">
                  <button onClick={() => { setFAction(''); setFRole(''); setFTable(''); setFFrom(''); setFTo(''); setFEmail(''); loadAudit(1) }}
                    className="text-xs px-3 py-1.5 rounded-lg border transition-colors"
                    style={{ borderColor: 'rgba(107,30,30,0.13)', color: 'rgba(30,10,10,0.52)' }}>✕ ล้าง</button>
                </div>
              </div>

              {/* STATS */}
              <div className="flex gap-2 px-5 py-2.5 flex-wrap" style={{ borderBottom: '0.5px solid rgba(107,30,30,0.10)' }}>
                {[
                  [`รายการทั้งหมด ${auditTotal.toLocaleString('th-TH')}`],
                  [`บันทึกใหม่ ${auditStats.insert}`],
                  [`แก้ไข ${auditStats.update}`],
                  [`ลบ ${auditStats.delete}`],
                  [`Export/พิมพ์ ${auditStats.export}`],
                ].map(([label]) => (
                  <span key={label} className="text-xs px-3 py-1 rounded-full border"
                    style={{ background: '#FAF6EE', borderColor: 'rgba(107,30,30,0.13)', color: 'rgba(30,10,10,0.55)' }}>
                    {label}
                  </span>
                ))}
              </div>

              {/* TABLE */}
              {auditLoading ? (
                <div className="text-center py-12 text-sm" style={{ color: 'rgba(30,10,10,0.52)' }}>กำลังโหลด...</div>
              ) : auditRows.length === 0 ? (
                <div className="text-center py-12 text-sm" style={{ color: 'rgba(30,10,10,0.52)' }}>ไม่พบรายการ</div>
              ) : (
                <table className="w-full border-collapse">
                  <thead>
                    <tr style={{ background: '#FAF6EE' }}>
                      {['วันที่-เวลา', 'ผู้ใช้งาน', 'การกระทำ', 'ตาราง', 'รายละเอียด'].map(h => (
                        <th key={h} className="text-left px-4 py-2 text-xs font-semibold uppercase tracking-wider whitespace-nowrap"
                          style={{ color: 'rgba(30,10,10,0.52)', borderBottom: '0.5px solid rgba(107,30,30,0.13)' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {auditRows.map(r => {
                      const { date, time } = fmtDate(r.changed_at)
                      const hasDetail = r.old_data || r.new_data || r.note
                      const isExpanded = expandedRows.has(r.id)
                      return [
                        <tr key={r.id}
                          className={`transition-colors cursor-pointer ${hasDetail ? 'hover:bg-stone-50' : ''}`}
                          style={{ borderBottom: isExpanded ? 'none' : '0.5px solid rgba(107,30,30,0.10)' }}
                          onClick={() => {
                            if (!hasDetail) return
                            setExpandedRows(prev => {
                              const next = new Set(prev)
                              next.has(r.id) ? next.delete(r.id) : next.add(r.id)
                              return next
                            })
                          }}>
                          <td className="px-4 py-2.5">
                            <div className="text-xs font-medium">{date}</div>
                            <div className="text-xs" style={{ color: 'rgba(30,10,10,0.45)' }}>{time}</div>
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="text-xs font-medium">{r.user_email ?? '—'}</div>
                            {r.role && <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${ROLE_STYLE[r.role]}`}>{r.role}</span>}
                          </td>
                          <td className="px-4 py-2.5">
                            <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${ACTION_STYLE[r.action] ?? 'bg-stone-100 text-stone-600'}`}>
                              {r.action_th ?? r.action}
                            </span>
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="text-xs">{TABLE_LABELS[r.table_name ?? ''] ?? r.table_name ?? '—'}</div>
                            {r.record_id && <div className="text-xs" style={{ color: 'rgba(30,10,10,0.45)' }}>#{r.record_id}</div>}
                          </td>
                          <td className="px-4 py-2.5">
                            {r.note && !r.old_data && !r.new_data
                              ? <span className="text-xs" style={{ color: 'rgba(30,10,10,0.52)' }}>{r.note}</span>
                              : hasDetail
                                ? <span className="text-xs" style={{ color: '#B8860B' }}>{isExpanded ? 'ซ่อน ▴' : 'ดูรายละเอียด ▾'}</span>
                                : <span className="text-xs" style={{ color: 'rgba(30,10,10,0.35)' }}>—</span>}
                          </td>
                        </tr>,
                        isExpanded && (
                          <tr key={`diff-${r.id}`} style={{ background: '#FAFAF8', borderBottom: '0.5px solid rgba(107,30,30,0.10)' }}>
                            <td colSpan={5} className="px-4 py-3">
                              <div className="grid grid-cols-2 gap-3">
                                <div>
                                  <div className="text-xs font-semibold uppercase tracking-wider mb-1.5" style={{ color: 'rgba(30,10,10,0.45)' }}>ก่อนแก้ไข</div>
                                  <div className="rounded-lg p-2.5 text-xs font-mono leading-relaxed whitespace-pre-wrap break-all"
                                    style={{ background: '#FDECEA', color: '#C0392B' }}>
                                    {r.old_data ? JSON.stringify(r.old_data, null, 2) : '(ไม่มีข้อมูลก่อนหน้า)'}
                                  </div>
                                </div>
                                <div>
                                  <div className="text-xs font-semibold uppercase tracking-wider mb-1.5" style={{ color: 'rgba(30,10,10,0.45)' }}>หลังแก้ไข</div>
                                  <div className="rounded-lg p-2.5 text-xs font-mono leading-relaxed whitespace-pre-wrap break-all"
                                    style={{ background: '#EAF4EE', color: '#2D6A4F' }}>
                                    {r.new_data ? JSON.stringify(r.new_data, null, 2) : '(ไม่มีข้อมูลใหม่)'}
                                  </div>
                                </div>
                              </div>
                            </td>
                          </tr>
                        ),
                      ]
                    })}
                  </tbody>
                </table>
              )}

              {/* PAGINATION */}
              <div className="flex items-center justify-between px-5 py-3 text-xs" style={{ color: 'rgba(30,10,10,0.52)', borderTop: '0.5px solid rgba(107,30,30,0.10)' }}>
                <span>แสดง {Math.min((auditPage-1)*PAGE_SIZE+1, auditTotal).toLocaleString('th-TH')}–{Math.min(auditPage*PAGE_SIZE, auditTotal).toLocaleString('th-TH')} จาก {auditTotal.toLocaleString('th-TH')} รายการ</span>
                <div className="flex gap-1.5">
                  <button disabled={auditPage===1} onClick={() => loadAudit(auditPage-1)}
                    className="px-2.5 py-1 rounded-md border disabled:opacity-30 transition-colors hover:border-stone-400"
                    style={{ borderColor: 'rgba(107,30,30,0.13)' }}>←</button>
                  {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                    const p = Math.max(1, auditPage-2) + i
                    if (p > totalPages) return null
                    return (
                      <button key={p} onClick={() => loadAudit(p)}
                        className="px-2.5 py-1 rounded-md border transition-colors"
                        style={{
                          borderColor: p===auditPage ? '#6B1E1E' : 'rgba(107,30,30,0.13)',
                          background: p===auditPage ? '#6B1E1E' : 'transparent',
                          color: p===auditPage ? '#fff' : undefined,
                        }}>{p}</button>
                    )
                  })}
                  <button disabled={auditPage>=totalPages} onClick={() => loadAudit(auditPage+1)}
                    className="px-2.5 py-1 rounded-md border disabled:opacity-30 transition-colors hover:border-stone-400"
                    style={{ borderColor: 'rgba(107,30,30,0.13)' }}>→</button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* MODAL: ยืนยันเปลี่ยน role */}
      {pendingRole && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(74,16,16,0.35)' }}
          onClick={e => { if (e.target === e.currentTarget) setPendingRole(null) }}>
          <div className="bg-white rounded-2xl p-6 w-96 max-w-[90vw] shadow-2xl">
            <div className="font-serif font-bold text-base mb-1" style={{ color: '#6B1E1E' }}>ยืนยันเปลี่ยนสิทธิ์</div>
            <div className="text-sm mb-5" style={{ color: 'rgba(30,10,10,0.55)' }}>
              เปลี่ยนสิทธิ์ <strong>{pendingRole.p.full_name}</strong> จาก{' '}
              <strong>{ROLE_LABELS[pendingRole.p.role]}</strong> → <strong>{ROLE_LABELS[pendingRole.newRole]}</strong>
            </div>
            <div className="text-xs p-3 rounded-lg mb-5" style={{ background: '#FAF6EE', color: 'rgba(30,10,10,0.55)' }}>
              {ROLE_DESCS[pendingRole.newRole]}
            </div>
            <div className="flex gap-2 justify-end">
              <button onClick={() => setPendingRole(null)} className="px-4 py-2 rounded-full text-sm border transition-colors"
                style={{ borderColor: 'rgba(107,30,30,0.2)', color: 'rgba(30,10,10,0.6)' }}>ยกเลิก</button>
              <button onClick={confirmRoleChange} className="px-4 py-2 rounded-full text-sm text-white font-medium transition-all active:scale-95"
                style={{ background: '#6B1E1E' }}>ยืนยัน</button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: ยืนยัน toggle */}
      {pendingToggle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(74,16,16,0.35)' }}
          onClick={e => { if (e.target === e.currentTarget) setPendingToggle(null) }}>
          <div className="bg-white rounded-2xl p-6 w-96 max-w-[90vw] shadow-2xl">
            <div className="font-serif font-bold text-base mb-1" style={{ color: pendingToggle.newActive ? '#2D6A4F' : '#C0392B' }}>
              {pendingToggle.newActive ? 'เปิด' : 'ปิด'}การใช้งาน
            </div>
            <div className="text-sm mb-5" style={{ color: 'rgba(30,10,10,0.55)' }}>
              {pendingToggle.newActive ? 'เปิด' : 'ปิด'}การใช้งานของ <strong>{pendingToggle.p.full_name}</strong>
              {' — '}{pendingToggle.newActive ? 'ผู้ใช้จะเข้าระบบได้' : 'ผู้ใช้จะเข้าระบบไม่ได้'}
            </div>
            <div className="flex gap-2 justify-end">
              <button onClick={() => setPendingToggle(null)} className="px-4 py-2 rounded-full text-sm border"
                style={{ borderColor: 'rgba(107,30,30,0.2)', color: 'rgba(30,10,10,0.6)' }}>ยกเลิก</button>
              <button onClick={confirmToggle} className="px-4 py-2 rounded-full text-sm text-white font-medium active:scale-95"
                style={{ background: pendingToggle.newActive ? '#2D6A4F' : '#C0392B' }}>
                {pendingToggle.newActive ? 'เปิดการใช้งาน' : 'ปิดการใช้งาน'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: เพิ่มผู้ใช้ */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(74,16,16,0.35)' }}
          onClick={e => { if (e.target === e.currentTarget) setShowAddModal(false) }}>
          <div className="bg-white rounded-2xl p-6 w-[440px] max-w-[90vw] shadow-2xl">
            <div className="font-serif font-bold text-base mb-0.5" style={{ color: '#6B1E1E' }}>เพิ่มผู้ใช้งานใหม่</div>
            <div className="text-xs mb-4" style={{ color: 'rgba(30,10,10,0.52)' }}>สร้างบัญชีใน Supabase Dashboard → Authentication → Users ก่อน แล้วตั้ง role ที่นี่</div>
            <div className="mb-3">
              <label className="block text-xs font-medium mb-1" style={{ color: 'rgba(30,10,10,0.52)' }}>ชื่อ-นามสกุล</label>
              <input className="w-full px-3 py-2 rounded-lg border text-sm"
                style={{ borderColor: 'rgba(107,30,30,0.22)', background: '#FAF6EE', fontFamily: 'inherit' }}
                placeholder="พระมหาสมชาย ธรรมโชติ" value={addName} onChange={e => setAddName(e.target.value)} />
            </div>
            <div className="mb-3">
              <label className="block text-xs font-medium mb-1" style={{ color: 'rgba(30,10,10,0.52)' }}>อีเมล</label>
              <input type="email" className="w-full px-3 py-2 rounded-lg border text-sm"
                style={{ borderColor: 'rgba(107,30,30,0.22)', background: '#FAF6EE', fontFamily: 'inherit' }}
                placeholder="somchai@watpaknam.org" value={addEmail} onChange={e => setAddEmail(e.target.value)} />
            </div>
            <div className="mb-4">
              <label className="block text-xs font-medium mb-1" style={{ color: 'rgba(30,10,10,0.52)' }}>สิทธิ์การใช้งาน</label>
              <select className="w-full px-3 py-2 rounded-lg border text-sm"
                style={{ borderColor: 'rgba(107,30,30,0.22)', background: '#FAF6EE', fontFamily: 'inherit' }}
                value={addRole} onChange={e => setAddRole(e.target.value as Role)}>
                <option value="accountant">accountant — นักบัญชี</option>
                <option value="viewer">viewer — ผู้ตรวจสอบ</option>
                <option value="admin">admin — ผู้ดูแลระบบ</option>
              </select>
              <div className="mt-2 text-xs p-2.5 rounded-lg" style={{ background: '#FAF6EE', color: 'rgba(30,10,10,0.55)' }}>
                {ROLE_DESCS[addRole]}
              </div>
            </div>
            <div className="flex gap-2 justify-end pt-3" style={{ borderTop: '0.5px solid rgba(107,30,30,0.13)' }}>
              <button onClick={() => setShowAddModal(false)} className="px-4 py-2 rounded-full text-sm border"
                style={{ borderColor: 'rgba(107,30,30,0.2)', color: 'rgba(30,10,10,0.6)' }}>ยกเลิก</button>
              <button onClick={() => { toast('สร้าง user ใน Supabase Dashboard → Auth → Users ก่อน แล้ว refresh หน้านี้', 'info'); setShowAddModal(false) }}
                className="px-4 py-2 rounded-full text-sm text-white font-medium active:scale-95"
                style={{ background: '#6B1E1E' }}>รับทราบ</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}