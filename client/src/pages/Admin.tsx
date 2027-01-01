import { NavLink, Navigate, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import Overview from '../admin/Overview'
import Teachers from '../admin/Teachers'
import QuestionSets from '../admin/QuestionSets'
import Rooms from '../admin/Rooms'
import Admins from '../admin/Admins'
import '../admin/admin.css'
import Icon from '../components/Icon'

const TABS = [
  { id: 'overview', icon: 'bar_chart', label: 'ภาพรวม', Page: Overview },
  { id: 'teachers', icon: 'group', label: 'User', Page: Teachers },
  { id: 'sets', icon: 'library_books', label: 'ชุดคำถาม', Page: QuestionSets },
  { id: 'rooms', icon: 'sports_esports', label: 'ห้องเกม', Page: Rooms },
  { id: 'admins', icon: 'shield_person', label: 'แอดมิน', Page: Admins },
]

/** หน้า super admin สิทธิ์จริงตรวจที่ server ทุก request */
export default function Admin() {
  const { tab = 'overview' } = useParams()
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const current = TABS.find((item) => item.id === tab)

  if (!user?.isAdmin) return <Navigate to={user ? '/dashboard' : '/login'} replace />
  if (!current) return <Navigate to="/admin" replace />

  const signOut = () => { logout(); navigate('/', { replace: true }) }

  // ใช้ class เดียวกับ Sidebar ของครู จอเล็กจะย้ายไปเป็นแถบล่างเหมือนกัน
  return (
    <div className="app-layout">
      <aside className="sidebar">
        <div className="sidebar-logo admin-logo">PlayLearn</div>
        <div className="admin-name" title={user.name}>{user.name}</div>
        <nav className="sidebar-nav" aria-label="เมนูผู้ดูแล">
          {TABS.map((item) => (
            <NavLink key={item.id} to={`/admin/${item.id}`} className={`sidebar-item ${item.id === tab ? 'active' : ''}`}>
              <span className="sidebar-item-icon"><Icon name={item.icon} /></span>
              <span>{item.label}</span>
            </NavLink>
          ))}
          {/* แถบล่างบนมือถือซ่อน footer จึงต้องมีปุ่มออกจากระบบในเมนูด้วย */}
          <button type="button" className="sidebar-item admin-logout-mobile" onClick={signOut}>
            <span className="sidebar-item-icon"><Icon name="logout" /></span>
            <span>ออกจากระบบ</span>
          </button>
        </nav>
        <div className="sidebar-footer">
          <button type="button" className="sidebar-item admin-logout" onClick={signOut}>
            <span className="sidebar-item-icon"><Icon name="logout" /></span>
            <span>ออกจากระบบ</span>
          </button>
        </div>
      </aside>
      <div className="main-wrapper admin">
        <main className="admin-main">
          <current.Page />
        </main>
      </div>
    </div>
  )
}
