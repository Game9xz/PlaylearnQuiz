import { useNavigate } from 'react-router-dom'
import Button from '../components/Button'
import type { Role } from '../types'
import Icon from '../components/Icon'

export default function RoleSelect() {
  const navigate = useNavigate()

  const select = (role: Role) => {
    navigate('/signup', { state: { role } })
  }

  return (
    <div className="blooket-landing">
      <nav className="blooket-nav">
        <div className="blooket-logo" onClick={() => navigate('/')}>PlayLearn</div>
      </nav>
      <div style={{ flex: 1, padding: '40px', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <h1 style={{ fontSize: 48, marginBottom: 32, color: '#444' }}>เลือกบทบาท <Icon name="sports_esports" /></h1>
        <div className="role-grid">
          <div className="role-card teacher" onClick={() => select('teacher')}>
            <div style={{ fontSize: 64, marginBottom: 12 }}><Icon name="co_present" /></div>
            <h2>Teacher</h2>
            <p>สร้างชุดคำถาม จัดการห้องเรียน และเปิดเกมสด</p>
            <Button block><Icon name="app_registration" /> สมัครสมาชิก คุณครู/อาจารย์</Button>
          </div>
          <div className="role-card student" onClick={() => select('student')}>
            <div style={{ fontSize: 64, marginBottom: 12 }}><Icon name="school" /></div>
            <h2>Student</h2>
            <p>เข้าห้องด้วยรหัส แล้วเลือกตัวละครของคุณ</p>
            <Button block><Icon name="app_registration" /> สมัครสมาชิก นักเรียน/นิสิต</Button>
          </div>
        </div>
        <Button variant="light" style={{ marginTop: 24 }} onClick={() => navigate('/')}>
          <Icon name="arrow_back" /> กลับหน้าแรก
        </Button>
      </div>
    </div>
  )
}
