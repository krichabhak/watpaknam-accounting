'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '../../supabase'

export default function LoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')

    const { error } = await supabase.auth.signInWithPassword({ email, password })

    if (error) {
      setError('อีเมลหรือรหัสผ่านไม่ถูกต้อง')
      setLoading(false)
      return
    }

    router.push('/')
  }

  return (
    <div className="min-h-screen flex items-center justify-center"
      style={{ background: '#FAF6EE', fontFamily: "'IBM Plex Sans Thai', sans-serif" }}>

      <div className="w-full max-w-sm px-4">

        {/* Logo */}
        <div className="text-center mb-8">
          <div className="w-16 h-16 rounded-2xl flex items-center justify-center text-3xl mx-auto mb-4"
            style={{ background: '#6B1E1E' }}>🏛</div>
          <div className="font-bold text-xl" style={{ color: '#6B1E1E', fontFamily: 'Noto Serif Thai, serif' }}>
            วัดปากน้ำ
          </div>
          <div className="text-sm mt-1" style={{ color: 'rgba(30,10,10,0.52)' }}>
            ระบบบัญชีรายรับ-รายจ่าย
          </div>
        </div>

        {/* Card */}
        <div className="rounded-2xl p-8"
          style={{ background: '#fff', border: '0.5px solid rgba(107,30,30,0.13)', boxShadow: '0 2px 16px rgba(107,30,30,0.08)' }}>

          <div className="font-semibold text-base mb-6"
            style={{ color: '#6B1E1E', fontFamily: 'Noto Serif Thai, serif' }}>
            เข้าสู่ระบบ
          </div>

          <form onSubmit={handleLogin}>
            <div className="mb-4">
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'rgba(30,10,10,0.55)' }}>
                อีเมล
              </label>
              <input
                type="email" required
                value={email} onChange={e => setEmail(e.target.value)}
                placeholder="example@email.com"
                className="w-full px-3 py-2.5 rounded-lg text-sm"
                style={{ border: '0.5px solid rgba(107,30,30,0.2)', background: '#FAF6EE', fontFamily: 'inherit', outline: 'none' }}
              />
            </div>

            <div className="mb-6">
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'rgba(30,10,10,0.55)' }}>
                รหัสผ่าน
              </label>
              <input
                type="password" required
                value={password} onChange={e => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3 py-2.5 rounded-lg text-sm"
                style={{ border: '0.5px solid rgba(107,30,30,0.2)', background: '#FAF6EE', fontFamily: 'inherit', outline: 'none' }}
              />
            </div>

            {error && (
              <div className="mb-4 px-3 py-2 rounded-lg text-sm"
                style={{ background: '#FDECEA', color: '#C0392B' }}>
                {error}
              </div>
            )}

            <button type="submit" disabled={loading}
              className="w-full py-2.5 rounded-full text-sm font-medium text-white transition-all active:scale-95 disabled:opacity-60"
              style={{ background: '#6B1E1E', fontFamily: 'inherit' }}>
              {loading ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบ'}
            </button>
          </form>
        </div>

        <div className="text-center mt-4 text-xs" style={{ color: 'rgba(30,10,10,0.35)' }}>
          ระบบนี้สำหรับเจ้าหน้าที่วัดเท่านั้น
        </div>
      </div>
    </div>
  )
}