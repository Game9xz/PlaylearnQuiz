import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useToast } from './Toast'
import Icon from './Icon'

export const TEACHER_ITEMS = [
  { path: '/dashboard', label: 'Discover', icon: 'explore' },
  { path: '/banks', label: 'My Sets', icon: 'library_books' },
  { path: '/favorites', label: 'Favorites', icon: 'star' },
  { path: '/history', label: 'History', icon: 'history' },
  { path: '/assignments', label: 'Homework', icon: 'assignment' },
  { path: '/host', label: 'Play', icon: 'play_circle' },
]

export const STUDENT_ITEMS = [
  { path: '/discover', label: 'Discover', icon: 'explore' },
  { path: '/banks/new', label: 'Set Creator', icon: 'edit_square' },
  { path: '/banks', label: 'My Sets', icon: 'library_books' },
  { path: '/favorites', label: 'Favorites', icon: 'star' },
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
          <span className="sidebar-btn-create-icon"><Icon name="edit_square" /></span>
          <span>Create</span>
        </button>
      )}
      {isStudent && (
        <button className="sidebar-item sidebar-item-join" onClick={() => navigate('/join')}>
          <span className="sidebar-item-icon"><Icon name="login" /></span>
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
              <span className="sidebar-item-icon"><Icon name={item.icon} /></span>
              <span>{item.label}</span>
            </button>
          )
        })}
      </nav>
      {isStudent && (
        <nav className="sidebar-quick-actions" aria-label="Student shortcuts">
          <button type="button" onClick={() => navigate('/history')} aria-label="History" title="History">
            <Icon name="history" />
          </button>
          <button type="button" onClick={() => navigate('/assignments')} aria-label="Homework" title="Homework">
            <Icon name="assignment" />
          </button>
          <button type="button" onClick={() => navigate('/settings')} aria-label="Settings" title="Settings">
            <Icon name="settings" />
          </button>
          <button type="button" onClick={onOpenNews} aria-label="News" title="News">
            <Icon name="campaign" />
          </button>
        </nav>
      )}
      {!isStudent && (
        <nav className="sidebar-quick-actions" aria-label="Teacher shortcuts">
          <button type="button" onClick={() => navigate('/settings')} aria-label="Settings" title="Settings">
            <Icon name="settings" />
          </button>
          <button type="button" onClick={onOpenNews} aria-label="News" title="News">
            <Icon name="campaign" />
          </button>
        </nav>
      )}
      <div className="sidebar-footer">
        <div className="sidebar-item" onClick={logout} style={{ cursor: 'pointer' }}>
          <span className="sidebar-item-icon"><Icon name="logout" /></span>
          <span>Logout</span>
        </div>
      </div>
    </aside>
  )
}
