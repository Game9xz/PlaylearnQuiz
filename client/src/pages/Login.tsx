import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Button from '../components/Button'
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
    <div className="blooket-landing">
      <nav className="blooket-nav">
        <div className="blooket-logo" onClick={() => navigate('/')}>PlayLearn</div>
      </nav>
      <div style={{ flex: 1, padding: '40px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div className="signup-card">
          <div className="pill" style={{ marginBottom: 10 }}><Icon name="lock_open" /> เข้าสู่ระบบ</div>
          <h1 className="h1">ยินดีต้อนรับกลับมา</h1>
          <p className="muted" style={{ marginBottom: 18 }}>คุณครูและนักเรียนใช้อีเมลและรหัสผ่าน</p>

          <form className="stack" onSubmit={(e) => { e.preventDefault(); void submit() }}>
            <div>
              <label className="h3">อีเมล</label>
              <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@gmail.com" />
            </div>
            <div>
              <label className="h3">รหัสผ่าน</label>
              <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
            </div>
            <button type="submit" hidden />
          </form>

          <Button variant="cyan" size="lg" block className="mt" onClick={() => { void submit() }} disabled={busy}>
            เข้าสู่ระบบ
          </Button>
          <Button variant="light" block className="mt" onClick={() => navigate('/role-select')}>
            ยังไม่มีบัญชี? สมัครเลย
          </Button>
          <Button variant="light" block onClick={() => navigate('/')}>
            <Icon name="arrow_back" /> กลับหน้าแรก
          </Button>
        </div>
      </div>
    </div>
  )
}
