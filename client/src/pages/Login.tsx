import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../components/Toast'
import { errorMessage } from '../api/http'
import Icon from '../components/Icon'

export default function Login() {
  const navigate = useNavigate()
  const { login } = useAuth()
  const { toast } = useToast()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    if (!email.trim() || !password) {
      toast('กรุณากรอกอีเมลและรหัสผ่าน')
      return
    }
    setBusy(true)
    try {
      const isAdmin = await login(email.trim().toLowerCase(), password)
      toast('เข้าสู่ระบบสำเร็จ!')
      navigate(isAdmin ? '/admin' : '/dashboard', { replace: true })
    } catch (error) {
      toast(errorMessage(error))
      setBusy(false)
    }
  }

  return (
    <main className="login-page">
      <form className="login-card" noValidate onSubmit={(e) => { e.preventDefault(); void submit() }}>
        <div className="login-head">
          <Link to="/" className="login-logo">PlayLearn</Link>
          <h1>เข้าสู่ระบบ</h1>
          <p>คุณครูและนักเรียนใช้อีเมลและรหัสผ่าน</p>
        </div>

        <label htmlFor="login-email">อีเมล</label>
        <input id="login-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@gmail.com" />

        <label htmlFor="login-password">รหัสผ่าน</label>
        <div className="login-password">
          <input id="login-password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
          <button type="button" aria-pressed={showPassword} onClick={() => setShowPassword((value) => !value)}>
            {showPassword ? 'ซ่อน' : 'แสดง'}
          </button>
        </div>

        <button type="submit" className="login-submit" disabled={busy}>เข้าสู่ระบบ</button>

        <p className="login-links">ยังไม่มีบัญชี? <Link to="/role-select">สมัครเลย</Link></p>
        <Link to="/" className="login-back"><Icon name="arrow_back" /> กลับหน้าแรก</Link>
      </form>
    </main>
  )
}
