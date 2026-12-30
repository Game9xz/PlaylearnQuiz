import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Button from '../components/Button'
import { useToast } from '../components/Toast'
import { getQuestionBanks } from '../utils/questionBanks'

const ROOMS = [
  { code: 'ABC123', name: 'ห้องเกมความรู้ทั่วไป', host: 'ครูสมศักดิ์', bankId: 'b1' },
  { code: 'GAMING', name: 'ห้องเกมคณิตศาสตร์', host: 'ครูอานนท์', bankId: 'b2' },
]

export default function Join() {
  const navigate = useNavigate()
  const { toast } = useToast()
  const [code, setCode] = useState('')
  const [name, setName] = useState('')

  const enter = () => {
    const room = ROOMS.find((item) => item.code === code.toUpperCase())
    if (!room) {
      toast('ไม่พบห้องนี้ กรุณาตรวจสอบรหัสห้อง')
      return
    }
    if (!name.trim()) {
      toast('กรุณากรอกชื่อผู้เล่น')
      return
    }
    navigate('/lobby', {
      state: {
        code: room.code,
        bank: getQuestionBanks().find((bank) => bank.id === room.bankId) ?? { id: 'guest-set', title: room.name, questions: [] },
        hostName: room.host,
        mode: 'classic',
        isHost: false,
        playerName: name.trim(),
      },
    })
  }

  return (
    <div className="blooket-landing join-page">
      <nav className="blooket-nav">
        <div className="blooket-logo" onClick={() => navigate('/')}>PlayLearn</div>
      </nav>
      <div className="join-page-content" style={{ flex: 1, padding: '40px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div className="signup-card join-room-card" style={{ maxWidth: 480 }}>
          <h1 className="h1">🔑 Join A Room</h1>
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
            <button type="button" onClick={enter} style={{
              background: 'var(--cyan)', color: '#fff', border: 'none',
              width: 52, height: 52, borderRadius: 10, fontSize: 22, cursor: 'pointer',
            }}>🔍</button>
          </div>
          <div className="panel" style={{ padding: 14, marginBottom: 16 }}>
            <label className="h3" style={{ fontSize: 12, color: '#888', marginBottom: 4 }}>PLAYER NAME</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Enter name..."
              style={{ border: 'none', background: 'transparent', padding: 0, fontSize: 16, fontWeight: 700 }}
            />
          </div>
          <Button variant="pink" size="lg" block onClick={enter}>🚪 เข้าห้อง</Button>
          <p className="muted" style={{ textAlign: 'center', marginTop: 12 }}>
            กรอกรหัสห้องที่ได้รับจากโฮสต์
          </p>
        </div>
      </div>
    </div>
  )
}
