import { NavLink, Navigate, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import Overview from '../admin/Overview'
import Teachers from '../admin/Teachers'
import QuestionSets from '../admin/QuestionSets'
import Rooms from '../admin/Rooms'
import '../admin/admin.css'

const TABS = [
  { id: 'overview', label: '📊 ภาพรวม', Page: Overview },
  { id: 'teachers', label: '👩‍🏫 ครู', Page: Teachers },
  { id: 'sets', label: '☰ ชุดคำถาม', Page: QuestionSets },
  { id: 'rooms', label: '▶ ห้องเกม', Page: Rooms },
]

/** หน้า super admin สิทธิ์จริงตรวจที่ server ทุก request */
export default function Admin() {
  const { tab = 'overview' } = useParams()
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const current = TABS.find((item) => item.id === tab)

  if (!user?.isAdmin) return <Navigate to={user ? '/dashboard' : '/login'} replace />
  if (!current) return <Navigate to="/admin" replace />

  return (
    <div className="admin">
      <header className="admin-header">
        <strong>PlayLearn Admin</strong>
        <nav>
          {TABS.map((item) => (
            <NavLink key={item.id} to={`/admin/${item.id}`} className={item.id === tab ? 'active' : ''}>{item.label}</NavLink>
          ))}
        </nav>
        <div>
          <span>{user.name}</span>
          <button type="button" onClick={() => { logout(); navigate('/', { replace: true }) }}>ออกจากระบบ</button>
        </div>
      </header>
      <main className="admin-main">
        <current.Page />
      </main>
    </div>
  )
}
