import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Button from '../components/Button'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../components/Toast'
import { errorMessage } from '../api/http'

export default function Login() {
  const navigate = useNavigate()
  const { login, loginTeacher } = useAuth()
  const { toast } = useToast()

  const [name, setName] = useState('')
  const [pin, setPin] = useState('')

  const [role, setRole] = useState<'teacher' | 'student'>('teacher')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const isTeacher = role === 'teacher'

  const submitTeacher = async () => {
    if (!email.trim() || !password) {
      toast('กรุณากรอกอีเมลและรหัสผ่าน')
      return
    }
    setBusy(true)
    try {
      const isAdmin = await loginTeacher(email.trim().toLowerCase(), password)
      toast('เข้าสู่ระบบสำเร็จ!')
      navigate(isAdmin ? '/admin' : '/dashboard', { replace: true })
    } catch (error) {
      toast(errorMessage(error))
      setBusy(false)
    }
  }

  const submit = () => {
    if (isTeacher) {
      void submitTeacher()
      return
    }
    if (!name.trim() || pin.length !== 4) {
      toast('กรุณากรอกชื่อและ PIN 4 หลัก')
      return
    }
    const ok = login(name.trim(), pin)
    if (ok) {
      toast('เข้าสู่ระบบสำเร็จ!')
      navigate('/dashboard', { replace: true })
    } else {
      toast('ชื่อหรือ PIN ไม่ถูกต้อง')
    }
  }

  return (
    <div className="blooket-landing">
      <nav className="blooket-nav">
        <div className="blooket-logo" onClick={() => navigate('/')}>PlayLearn</div>
      </nav>
      <div style={{ flex: 1, padding: '40px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div className="signup-card">
          <div className="pill" style={{ marginBottom: 10 }}>🔐 เข้าสู่ระบบ</div>
          <h1 className="h1">ยินดีต้อนรับกลับมา</h1>
          <p className="muted" style={{ marginBottom: 18 }}>
            {isTeacher ? 'คุณครูใช้อีเมลและรหัสผ่าน' : 'ใช้ชื่อและ PIN เพื่อเข้าสู่ระบบ'}
          </p>

          <div className="row" style={{ gap: 8, marginBottom: 14 }}>
            <button type="button" className={`type-toggle ${isTeacher ? 'active' : ''}`} onClick={() => setRole('teacher')}>👩‍🏫 คุณครู</button>
            <button type="button" className={`type-toggle ${isTeacher ? '' : 'active'}`} onClick={() => setRole('student')}>🧑‍🎓 นักเรียน</button>
          </div>

          {isTeacher ? (
          <form className="stack" onSubmit={(e) => { e.preventDefault(); submit() }}>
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
          ) : (
          <div className="stack">
            <div>
              <label className="h3">ชื่อ-นามสกุล / ชื่อเล่น</label>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="ชื่อของคุณ" />
            </div>
            <div>
              <label className="h3">PIN 4 หลัก</label>
              <input
                type="password"
                maxLength={4}
                inputMode="numeric"
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                placeholder="••••"
                style={{ textAlign: 'center', letterSpacing: '0.6em', fontSize: 22 }}
              />
            </div>
          </div>
          )}

          <Button variant="cyan" size="lg" block className="mt" onClick={submit} disabled={busy}>
            เข้าสู่ระบบ
          </Button>
          <Button variant="light" block className="mt" onClick={() => navigate('/role-select')}>
            ยังไม่มีบัญชี? สมัครเลย
          </Button>
          <Button variant="light" block onClick={() => navigate('/')}>
            ← กลับหน้าแรก
          </Button>
        </div>
      </div>
    </div>
  )
}
