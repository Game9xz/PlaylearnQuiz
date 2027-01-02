import { Link, useNavigate } from 'react-router-dom'
import type { Role } from '../types'
import Icon from '../components/Icon'

const ROLES: { role: Role; label: string; detail: string; image: string }[] = [
  { role: 'teacher', label: 'คุณครู', detail: 'สร้างชุดคำถาม และเปิดเกมสด', image: '/game-art/owl-teacher.svg' },
  { role: 'student', label: 'นักเรียน', detail: 'เข้าห้องด้วยรหัส เลือกตัวละคร', image: '/game-art/chibi-fox.png' },
]

export default function RoleSelect() {
  const navigate = useNavigate()

  return (
    <main className="login-page">
      <div className="login-card">
        <div className="login-head">
          <Link to="/" className="login-logo">PlayLearn</Link>
          <h1>สมัครสมาชิก</h1>
          <p>คุณเป็นใคร</p>
        </div>

        <div className="role-sides">
          {ROLES.map(({ role, label, detail, image }) => (
            <button key={role} type="button" className={`role-side ${role}`} onClick={() => navigate('/signup', { state: { role } })}>
              <img src={image} alt="" />
              <b>{label}</b>
              <span>{detail}</span>
            </button>
          ))}
        </div>

        <p className="login-links">มีบัญชีอยู่แล้ว? <Link to="/login">เข้าสู่ระบบ</Link></p>
        <Link to="/" className="login-back"><Icon name="arrow_back" /> กลับหน้าแรก</Link>
      </div>
    </main>
  )
}
