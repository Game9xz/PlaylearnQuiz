import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Button from '../components/Button'
import { useToast } from '../components/Toast'
import { joinRoom } from '../api/rooms'
import { errorMessage } from '../api/http'
import { PLAYER_SESSION_KEY } from './LivePlay'
import Icon from '../components/Icon'

export default function Join() {
  const navigate = useNavigate()
  const { toast } = useToast()
  const [code, setCode] = useState('')
  const [name, setName] = useState('')

  const [busy, setBusy] = useState(false)

  const enter = async () => {
    if (busy) return
    // รหัสการบ้านมี 6 ตัว กรอกชื่อในหน้าการบ้าน
    if (code.length === 6) {
      navigate(`/homework/play/${code}`)
      return
    }
    if (code.length !== 8) {
      toast('รหัสห้องมี 8 ตัว รหัสการบ้านมี 6 ตัว')
      return
    }
    if (!name.trim()) {
      toast('กรุณากรอกชื่อผู้เล่น')
      return
    }
    setBusy(true)
    try {
      const session = await joinRoom(code, name.trim())
      sessionStorage.setItem(PLAYER_SESSION_KEY, JSON.stringify(session))
      navigate('/play')
    } catch (error) {
      toast(errorMessage(error))
      setBusy(false)
    }
  }

  return (
    <div className="blooket-landing join-page">
      <nav className="blooket-nav">
        <div className="blooket-logo" onClick={() => navigate('/')}>PlayLearn</div>
      </nav>
      <div className="join-page-content" style={{ flex: 1, padding: '40px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div className="signup-card join-room-card" style={{ maxWidth: 480 }}>
          <h1 className="h1"><Icon name="key" /> Join A Room</h1>
          <div style={{
            background: '#fff', border: '3px solid var(--cyan)', borderRadius: 14,
            display: 'flex', padding: 6, margin: '16px 0',
          }}>
            <input
              placeholder="Game ID..."
              value={code}
              maxLength={8}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
              style={{ flex: 1, border: 'none', background: 'transparent', fontSize: 20, fontWeight: 800 }}
            />
            <button type="button" onClick={() => { void enter() }} style={{
              background: 'var(--cyan)', color: '#fff', border: 'none',
              width: 52, height: 52, borderRadius: 10, fontSize: 22, cursor: 'pointer',
            }}><Icon name="search" /></button>
          </div>
          <div className="panel" style={{ padding: 14, marginBottom: 16 }}>
            <label className="h3" style={{ fontSize: 12, color: '#888', marginBottom: 4 }}>PLAYER NAME</label>
            <input
              value={name}
              maxLength={30}
              onKeyDown={(e) => { if (e.key === 'Enter') void enter() }}
              onChange={(e) => setName(e.target.value)}
              placeholder="Enter name..."
              style={{ border: 'none', background: 'transparent', padding: 0, fontSize: 16, fontWeight: 700 }}
            />
          </div>
          <Button variant="pink" size="lg" block disabled={busy} onClick={() => { void enter() }}><Icon name="meeting_room" /> เข้าห้อง</Button>
          <p className="muted" style={{ textAlign: 'center', marginTop: 12 }}>
            กรอกรหัสห้องหรือรหัสการบ้านที่ได้รับจากครู
          </p>
        </div>
      </div>
    </div>
  )
}
