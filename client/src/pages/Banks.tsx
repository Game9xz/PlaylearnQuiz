import { useState, useRef, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import Shell from '../components/Shell'
import Button from '../components/Button'
import { useAuth } from '../context/AuthContext'
import { MOCK_BANKS } from '../data/mockData'
import { useToast } from '../components/Toast'
import { addFavoriteChangeListener, getFavoriteBankIds, toggleFavoriteBank } from '../utils/favorites'

const MORE_MENU = [
  { key: 'solo', label: 'Solo', icon: '👤' },
  { key: 'copy', label: 'Copy', icon: '📋' },
  { key: 'merge', label: 'Merge', icon: '🔀' },
  { key: 'share', label: 'Share', icon: '↗️' },
]

function timeAgo(timestamp?: number): string {
  if (!timestamp) return 'Edited recently'
  const seconds = Math.floor((Date.now() - timestamp) / 1000)
  if (seconds < 60) return 'Edited just now'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `Edited ${minutes} minute${minutes > 1 ? 's' : ''} ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `Edited ${hours} hour${hours > 1 ? 's' : ''} ago`
  const days = Math.floor(hours / 24)
  if (days < 30) return `Edited ${days} day${days > 1 ? 's' : ''} ago`
  const months = Math.floor(days / 30)
  return `Edited ${months} month${months > 1 ? 's' : ''} ago`
}

export default function Banks() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const { toast } = useToast()
  const [openMenuId, setOpenMenuId] = useState<string | null>(null)
  const [favoriteIds, setFavoriteIds] = useState<string[]>(getFavoriteBankIds)
  const menuRef = useRef<HTMLDivElement>(null)
  useEffect(() => addFavoriteChangeListener(() => setFavoriteIds(getFavoriteBankIds())), [])

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpenMenuId(null)
      }
    }
    if (openMenuId) {
      document.addEventListener('mousedown', handleClickOutside)
      return () => document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [openMenuId])

  const myBanks = MOCK_BANKS.filter((b) => b.author === user?.name || user?.role === 'teacher')

  return (
    <Shell title="ชุดคำถามของฉัน">
      <div className="row-between" style={{ marginBottom: 20 }}>
        <h2 className="h2" style={{ margin: 0 }}>📚 My Sets</h2>
        <Button variant="cyan" onClick={() => navigate('/banks/new')}>
          + สร้างชุดคำถาม
        </Button>
      </div>

      {myBanks.length === 0 ? (
        <div className="panel" style={{ textAlign: 'center', padding: 60 }}>
          <div style={{ fontSize: 64, marginBottom: 12 }}>📭</div>
          <p className="muted">ยังไม่มีชุดคำถาม ลองสร้างชุดแรกของคุณ!</p>
        </div>
      ) : (
        <div className="sets-grid">
          {myBanks.map((bank) => (
            <div key={bank.id} className="set-card">
              <div className="set-card-cover" style={{ backgroundImage: bank.cover }}>
                <span className="set-card-q-badge">{bank.questions.length} Questions</span>
                <button
                  className={`favorite-heart ${favoriteIds.includes(bank.id) ? 'is-favorite' : ''}`}
                  aria-label={favoriteIds.includes(bank.id) ? `Remove ${bank.title} from favorites` : `Add ${bank.title} to favorites`}
                  aria-pressed={favoriteIds.includes(bank.id)}
                  onClick={() => setFavoriteIds(toggleFavoriteBank(bank.id))}
                >
                  {favoriteIds.includes(bank.id) ? '♥' : '♡'}
                </button>
              </div>
              <div className="set-card-info">
                <div className="set-card-title">{bank.title}</div>
                <div className="set-card-plays">{bank.plays.toLocaleString()} Plays</div>
                <div className="set-card-edited">{timeAgo(bank.editedAt)}</div>
              </div>
              <div className="set-card-actions">
                <button
                  className="set-action-btn"
                  onClick={() => navigate(`/banks/${bank.id}`)}
                  title="แก้ไข"
                >
                  ✏️
                </button>
                <button
                  className="set-action-btn"
                  onClick={() => toast('ลบชุดคำถาม? (จำลอง)')}
                  title="ลบ"
                >
                  🗑️
                </button>
                <div className="set-action-more" ref={openMenuId === bank.id ? menuRef : undefined}>
                  <button
                    className="set-action-btn"
                    onClick={() => setOpenMenuId(openMenuId === bank.id ? null : bank.id)}
                    title="เพิ่มเติม"
                    style={{ color: openMenuId === bank.id ? 'var(--cyan, #00d2d3)' : undefined }}
                  >
                    ⋯
                  </button>
                  {openMenuId === bank.id && (
                    <div className="set-more-menu">
                      {MORE_MENU.map((item) => (
                        <button
                          key={item.key}
                          className="set-more-item"
                          onClick={() => {
                            toast(`${item.label} (จำลอง)`)
                            setOpenMenuId(null)
                          }}
                        >
                          <span className="set-more-icon">{item.icon}</span>
                          {item.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <div className="set-card-footer">
                <button
                  className="set-footer-btn set-assign"
                  onClick={() => navigate(`/assign/${bank.id}`)}
                >
                  <span style={{ marginRight: 6 }}>📄</span>Assign
                </button>
                <button
                  className="set-footer-btn set-host"
                  onClick={() => navigate('/host')}
                >
                  <span style={{ marginRight: 6 }}>▶</span>Host
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </Shell>
  )
}
