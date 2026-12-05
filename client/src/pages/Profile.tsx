import { useNavigate } from 'react-router-dom'
import Shell from '../components/Shell'
import Button from '../components/Button'
import { useAuth } from '../context/AuthContext'

export default function Profile() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  if (!user) return null

  return (
    <Shell title="โปรไฟล์">
      <div className="panel" style={{ maxWidth: 560, margin: '0 auto', textAlign: 'center' }}>
        <div style={{
          width: 110, height: 110, margin: '0 auto 16px', borderRadius: 32,
          display: 'grid', placeItems: 'center', fontSize: 56,
          background: user.role === 'teacher' ? 'linear-gradient(180deg,#b294ff,var(--teacher))' : 'linear-gradient(180deg,#ffa57a,var(--student))',
          border: '3px solid var(--line)',
        }}>
          {user.role === 'teacher' ? '👩‍🏫' : '🧑‍🎓'}
        </div>
        <h1 className="h1" style={{ marginBottom: 6 }}>{user.name}</h1>
        <span className={`pill ${user.role}`}>
          {user.role === 'teacher' ? '👩‍🏫 คุณครู' : '🧑‍🎓 นักเรียน'}
        </span>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginTop: 20 }}>
          <div className="panel" style={{ padding: 16, boxShadow: 'var(--shadow-sm)' }}>
            <b style={{ display: 'block', color: 'var(--muted)', fontSize: 12 }}>Coins</b>
            <span style={{ fontSize: 24, fontWeight: 900 }}>🪙 {user.coins}</span>
          </div>
          <div className="panel" style={{ padding: 16, boxShadow: 'var(--shadow-sm)' }}>
            <b style={{ display: 'block', color: 'var(--muted)', fontSize: 12 }}>สถานะ</b>
            <span style={{ fontSize: 24, fontWeight: 900 }}>✅ Active</span>
          </div>
        </div>

        {(user.school || user.subject || user.studentId) && (
          <p className="muted" style={{ marginTop: 16, lineHeight: 1.8 }}>
            {user.role === 'teacher' ? (
              <>
                {user.subject && <><span className="pill">📚 {user.subject}</span>{' '}</>}
                {user.school && <><span className="pill">🏫 {user.school}</span></>}
              </>
            ) : (
              <>
                {user.school && <><span className="pill">🏫 {user.school}</span>{' '}</>}
                {user.studentId && <><span className="pill">🪪 รหัส {user.studentId}</span></>}
              </>
            )}
          </p>
        )}

        <div style={{ marginTop: 24 }}>
          <Button variant="danger" block onClick={() => { logout(); navigate('/', { replace: true }) }}>
            🚪 ออกจากระบบ
          </Button>
        </div>
      </div>
    </Shell>
  )
}
