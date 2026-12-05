import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Shell from '../components/Shell'
import Button from '../components/Button'
import { useAuth } from '../context/AuthContext'
import { MOCK_BANKS, GAME_MODES } from '../data/mockData'
import type { GameMode } from '../types'

export default function Host() {
  const { user } = useAuth()
  const navigate = useNavigate()

  const [bankId, setBankId] = useState(MOCK_BANKS[0].id)
  const [mode, setMode] = useState<GameMode>('classic')

  const bank = MOCK_BANKS.find((b) => b.id === bankId)!

  const createRoom = () => {
    const code = Math.random().toString(36).slice(2, 8).toUpperCase()
    navigate('/lobby', {
      state: { code, bank, mode, hostName: user?.name ?? 'Host', isHost: true },
    })
  }

  return (
    <Shell title="สร้างห้องเล่น">
      <div style={{ maxWidth: 720, margin: '0 auto' }}>
        <div className="panel">
          <h1 className="h1">🎮 สร้างห้องใหม่</h1>
          <p className="muted">เลือกชุดคำถามและโหมดเกมเพื่อเปิดห้อง</p>

          <div className="stack" style={{ marginTop: 18 }}>
            <div>
              <label className="h3">📚 ชุดคำถาม</label>
              <select value={bankId} onChange={(e) => setBankId(e.target.value)}>
                {MOCK_BANKS.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title} ({b.questions.length} ข้อ)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="h3">🕹️ โหมดเกม</label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 14 }}>
                {GAME_MODES.map((m) => (
                  <div
                    key={m.id}
                    onClick={() => setMode(m.id)}
                    style={{
                      background: mode === m.id ? 'linear-gradient(180deg,#fff8d9,#ffe992)' : 'linear-gradient(180deg,#fff,#eef5ff)',
                      border: '3px solid var(--line)', borderRadius: 18, padding: 16,
                      boxShadow: 'var(--shadow-sm)', textAlign: 'center', cursor: 'pointer',
                      transition: 'transform 0.14s',
                    }}
                  >
                    <div style={{ fontSize: 36 }}>{m.emoji}</div>
                    <div style={{ fontSize: 15, fontWeight: 900, marginTop: 6 }}>{m.name}</div>
                    <div style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 700, marginTop: 2 }}>{m.desc}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="banner" style={{ marginTop: 20 }}>
          <h3>สรุปห้อง</h3>
          <p>{bank.title}</p>
          <span className="banner-code">สร้างรหัส →</span>
        </div>

        <Button variant="green" size="lg" block onClick={createRoom}>
          ✨ สร้างห้องเลย
        </Button>
      </div>
    </Shell>
  )
}
