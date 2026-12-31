import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import { ToastProvider } from './components/Toast'
import Welcome from './pages/Welcome'
import RoleSelect from './pages/RoleSelect'
import Signup from './pages/Signup'
import Login from './pages/Login'
import Dashboard, { Discover } from './pages/Dashboard'
import Banks from './pages/Banks'
import BankEditor from './pages/BankEditor'
import Host from './pages/Host'
import Join from './pages/Join'
import Lobby from './pages/Lobby'
import Profile from './pages/Profile'
import Favorites from './pages/Favorites'
import Shop from './pages/Shop'
import AssignHomework from './pages/AssignHomework'
import Assignments from './pages/Assignments'
import History from './pages/History'
import HomeworkResults from './pages/HomeworkResults'
import HomeworkPlay from './pages/HomeworkPlay'
import Game from './pages/Game'
import Settings from './pages/Settings'
import EditInfoAction from './pages/EditInfoAction'
import LegalPage from './pages/LegalPage'
import StudentHome from './pages/StudentHome'
import Shell from './components/Shell'
import LiveHost from './pages/LiveHost'
import LivePlay from './pages/LivePlay'
import Admin from './pages/Admin'

function Placeholder({ title, emoji }: { title: string; emoji: string }) {
  return (
    <Shell title={title}>
      <div className="panel" style={{ textAlign: 'center', padding: 60 }}>
        <div style={{ fontSize: 64, marginBottom: 12 }}>{emoji}</div>
        <h2 className="h2">{title}</h2>
        <p className="muted">หน้านี้อยู่ระหว่างพัฒนา...</p>
      </div>
    </Shell>
  )
}

function Protected({ children }: { children: JSX.Element }) {
  const { user } = useAuth()
  if (!user) return <Navigate to="/" replace />
  if (user.isAdmin) return <Navigate to="/admin" replace />
  return children
}

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<Welcome />} />
            <Route path="/role-select" element={<RoleSelect />} />
            <Route path="/signup" element={<Signup />} />
            <Route path="/login" element={<Login />} />
            <Route path="/join" element={<Join />} />
            <Route path="/play" element={<LivePlay />} />
            <Route path="/admin/:tab?" element={<Admin />} />
            <Route path="/live/host/:code" element={<Protected><LiveHost /></Protected>} />
            <Route
              path="/dashboard"
              element={<Protected><Dashboard /></Protected>}
            />
            <Route
              path="/discover"
              element={<Protected><Discover /></Protected>}
            />
            <Route
              path="/banks"
              element={<Protected><Banks /></Protected>}
            />
            <Route
              path="/banks/:id"
              element={<Protected><BankEditor /></Protected>}
            />
            <Route
              path="/host"
              element={<Protected><Host /></Protected>}
            />
            <Route
              path="/lobby"
              element={<Protected><Lobby /></Protected>}
            />
            <Route
              path="/game"
              element={<Protected><Game /></Protected>}
            />
            <Route
              path="/profile"
              element={<Protected><Profile /></Protected>}
            />
            <Route
              path="/classes"
              element={<Protected><Placeholder title="Classes" emoji="🏫" /></Protected>}
            />
            <Route path="/assignments" element={<Protected><Assignments /></Protected>} />
            <Route
              path="/assign/:bankId"
              element={<Protected><AssignHomework /></Protected>}
            />
            <Route
              path="/homework/:id"
              element={<Protected><HomeworkResults /></Protected>}
            />
            <Route
              path="/homework/play/:joinCode"
              element={<HomeworkPlay />}
            />
            <Route path="/history" element={<Protected><History /></Protected>} />
            <Route path="/settings" element={<Protected><Settings /></Protected>} />
            <Route path="/settings/edit-info/:action" element={<Protected><EditInfoAction /></Protected>} />
            <Route path="/legal/:documentId" element={<Protected><LegalPage /></Protected>} />
            <Route path="/blooks" element={<Protected><StudentHome showDailyBonus={false} /></Protected>} />
            <Route
              path="/favorites"
              element={<Protected><Favorites /></Protected>}
            />
            <Route path="/shop" element={<Protected><Shop /></Protected>} />
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </AuthProvider>
  )
}
