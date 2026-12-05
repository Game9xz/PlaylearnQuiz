import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useToast } from './Toast'

export const TEACHER_ITEMS = [
  { path: '/dashboard', label: 'Discover', icon: '🟣' },
  { path: '/banks', label: 'My Sets', icon: '☰' },
  { path: '/favorites', label: 'Favorites', icon: '☆' },
  { path: '/history', label: 'History', icon: '↺' },
  { path: '/assignments', label: 'Homework', icon: '📄' },
  { path: '/host', label: 'Play', icon: '▶' },
  { path: '/profile', label: 'Profile', icon: '👤' },
]

export const STUDENT_ITEMS = [
  { path: '/discover', label: 'Discover', icon: '🟣' },
  { path: '/banks/new', label: 'Set Creator', icon: '✏️' },
  { path: '/banks', label: 'My Sets', icon: '☰' },
  { path: '/dashboard', label: 'My Blooks', icon: '🎒' },
  { path: '/shop', label: 'Shop', icon: '🛍️' },
  { path: '/favorites', label: 'Favorites', icon: '☆' },
  { path: '/profile', label: 'Profile', icon: '👤' },
]

interface SidebarProps {
  onOpenNews: () => void
}

export default function Sidebar({ onOpenNews }: SidebarProps) {
  const location = useLocation()
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const { toast } = useToast()

  const isStudent = user?.role === 'student'
  const items = isStudent ? STUDENT_ITEMS : TEACHER_ITEMS

  const handleClick = (item: { path: string | null; label: string }) => {
    if (!item.path) {
      toast(`${item.label} อยู่ระหว่างพัฒนา`)
      return
    }
    navigate(item.path)
  }

  return (
    <aside className={`sidebar ${isStudent ? 'role-student' : 'role-teacher'}`}>
      <button type="button" className="sidebar-logo" onClick={() => navigate('/')}>
        PlayLearn
      </button>
      {!isStudent && (
        <button className="sidebar-btn-create" onClick={() => navigate('/banks/new')}>
          <span className="sidebar-btn-create-icon">✏️</span>
          <span>Create</span>
        </button>
      )}
      {isStudent && (
        <button className="sidebar-item sidebar-item-join" onClick={() => navigate('/join')}>
          <span className="sidebar-item-icon">▶</span>
          <span>Join</span>
        </button>
      )}
      <nav className="sidebar-nav">
        {items.map((item) => {
          const active = !!item.path && location.pathname === item.path
          return (
            <button
              key={item.label}
              className={`sidebar-item ${item.path === '/join' ? 'sidebar-item-join' : ''} ${active ? 'active' : ''}`}
              onClick={() => handleClick(item)}
            >
              <span className="sidebar-item-icon">{item.icon}</span>
              <span>{item.label}</span>
            </button>
          )
        })}
      </nav>
      {isStudent && (
        <nav className="sidebar-quick-actions" aria-label="Student shortcuts">
          <button type="button" onClick={() => navigate('/history')} aria-label="History" title="History">
            ↺
          </button>
          <button type="button" onClick={() => navigate('/assignments')} aria-label="Homework" title="Homework">
            ▤
          </button>
          <button type="button" onClick={() => navigate('/settings')} aria-label="Settings" title="Settings">
            ⚙
          </button>
          <button type="button" onClick={onOpenNews} aria-label="News" title="News">
            ▣
          </button>
        </nav>
      )}
      {!isStudent && (
        <nav className="sidebar-quick-actions" aria-label="Teacher shortcuts">
          <button type="button" onClick={() => navigate('/blooks')} aria-label="Blooks" title="Blooks">
            🎒
          </button>
          <button type="button" onClick={() => navigate('/shop')} aria-label="Shop" title="Shop">
            🏪
          </button>
          <button type="button" onClick={() => navigate('/settings')} aria-label="Settings" title="Settings">
            ⚙
          </button>
          <button type="button" onClick={onOpenNews} aria-label="News" title="News">
            ▣
          </button>
        </nav>
      )}
      <div className="sidebar-footer">
        <div className="sidebar-item" onClick={logout} style={{ cursor: 'pointer' }}>
          <span className="sidebar-item-icon">🚪</span>
          <span>Logout</span>
        </div>
        <div className="sidebar-user-info">
          {user?.name} · {user?.coins} 🪙
        </div>
      </div>
    </aside>
  )
}
