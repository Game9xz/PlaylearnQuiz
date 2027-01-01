import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import Button from '../components/Button'
import { useToast } from '../components/Toast'
import { useAuth } from '../context/AuthContext'
import Icon from '../components/Icon'

const ACTIONS = {
  'change-name': {
    title: 'Change Name',
    icon: 'edit',
    sideTitle: 'Make it yours',
    sideText: 'Choose a name your classmates will recognize.',
  },
  'switch-layout': {
    title: 'Switch Dashboard Layout',
    icon: 'refresh',
    sideTitle: 'A better fit for you',
    sideText: 'Your dashboard and tools will match your selected role.',
  },
  'request-password-reset': {
    title: 'Request Password Reset',
    icon: 'lock_open',
    sideTitle: 'Keep your account safe',
    sideText: 'Update your PIN securely while you are signed in.',
  },
  'change-email': {
    title: 'Change Email',
    icon: 'mail',
    sideTitle: 'Stay connected',
    sideText: 'Use an email address you can access.',
  },
  'delete-account': {
    title: 'Permanently Delete Account',
    icon: 'warning',
    sideTitle: 'Are you sure?',
    sideText: 'This removes your account from this device.',
  },
} as const

type ActionId = keyof typeof ACTIONS

export default function EditInfoAction() {
  const { action } = useParams<{ action: string }>()
  const navigate = useNavigate()
  const { user, updateUser, deleteAccount } = useAuth()
  const { toast } = useToast()
  const [name, setName] = useState(user?.name ?? '')
  const [email, setEmail] = useState(user?.email ?? '')
  const [currentPin, setCurrentPin] = useState('')
  const [newPin, setNewPin] = useState('')
  const [confirmPin, setConfirmPin] = useState('')
  const [confirmName, setConfirmName] = useState('')
  const [deletePin, setDeletePin] = useState('')

  if (!user) return <Navigate to="/" replace />
  if (!action || !Object.prototype.hasOwnProperty.call(ACTIONS, action)) {
    return <Navigate to="/settings" replace />
  }

  const actionId = action as ActionId
  const page = ACTIONS[actionId]

  const saveChanges = (event: FormEvent<HTMLFormElement>, updates: Parameters<typeof updateUser>[0]) => {
    event.preventDefault()
    if (!updateUser(updates)) {
      toast('ชื่อนี้หรืออีเมลนี้ถูกใช้แล้ว')
      return
    }
    toast('บันทึกข้อมูลเรียบร้อย')
    navigate('/settings')
  }

  const submitNewName = (event: FormEvent<HTMLFormElement>) => {
    const nextName = name.trim()
    if (!nextName) {
      event.preventDefault()
      toast('กรุณากรอกชื่อ')
      return
    }
    saveChanges(event, { name: nextName })
  }

  const submitNewEmail = (event: FormEvent<HTMLFormElement>) => {
    const normalizedEmail = email.trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      event.preventDefault()
      toast('กรุณากรอกอีเมลให้ถูกต้อง')
      return
    }
    saveChanges(event, { email: normalizedEmail })
  }

  const submitNewPin = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (currentPin !== user.pin) {
      toast('PIN ปัจจุบันไม่ถูกต้อง')
      return
    }
    if (newPin.length !== 4) {
      toast('PIN ใหม่ต้องมี 4 หลัก')
      return
    }
    if (newPin !== confirmPin) {
      toast('PIN ใหม่ไม่ตรงกัน')
      return
    }
    saveChanges(event, { pin: newPin })
  }

  const switchLayout = () => {
    const role = user.role === 'teacher' ? 'student' : 'teacher'
    if (!updateUser({ role })) {
      toast('ไม่สามารถเปลี่ยน Layout ได้')
      return
    }
    toast(`เปลี่ยนเป็น ${role === 'teacher' ? 'Teacher' : 'Student'} Layout แล้ว`)
    navigate('/dashboard', { replace: true })
  }

  const submitDeleteAccount = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (confirmName.trim() !== user.name || deletePin !== user.pin) {
      toast('ชื่อบัญชีหรือ PIN ไม่ถูกต้อง')
      return
    }
    deleteAccount()
    toast('ลบบัญชีออกจากอุปกรณ์แล้ว')
    navigate('/', { replace: true })
  }

  return (
    <main className="account-action-page">
      <section className="account-action-main">
        <button className="account-action-logo" type="button" onClick={() => navigate('/dashboard')}>
          PlayLearn
        </button>
        <div className="account-action-form-wrap">
          <button className="account-action-back" type="button" onClick={() => navigate('/settings')}>
            <Icon name="arrow_back" /> Back to Settings
          </button>
          <div className="account-action-icon" aria-hidden="true"><Icon name={page.icon} /></div>
          <h1>{page.title}</h1>
          {actionId === 'change-name' && (
            <form className="account-action-form" onSubmit={submitNewName}>
              <label htmlFor="account-name">Enter your new username</label>
              <input
                id="account-name"
                autoComplete="username"
                maxLength={32}
                required
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Username"
              />
              <Button type="submit" variant="cyan">Save Name</Button>
            </form>
          )}
          {actionId === 'change-email' && (
            <form className="account-action-form" onSubmit={submitNewEmail}>
              <label htmlFor="account-email">Enter your new email</label>
              <input
                id="account-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="name@example.com"
              />
              <p className="account-action-note">อีเมลจะเปลี่ยนในบัญชีนี้ทันที ระบบยังไม่ได้ส่งอีเมลยืนยัน</p>
              <Button type="submit" variant="cyan">Save Email</Button>
            </form>
          )}
          {actionId === 'switch-layout' && (
            <div className="account-action-form">
              <p>บัญชีนี้ใช้ {user.role === 'teacher' ? 'Teacher' : 'Student'} Layout อยู่</p>
              <Button type="button" variant="cyan" onClick={switchLayout}>
                Switch to {user.role === 'teacher' ? 'Student' : 'Teacher'} Layout
              </Button>
            </div>
          )}
          {actionId === 'request-password-reset' && (
            <>
              <p className="account-action-description">
                บัญชีนี้เก็บอยู่ในอุปกรณ์และยังไม่มีบริการส่งอีเมลรีเซ็ต หากจำ PIN ปัจจุบันได้ สามารถตั้ง PIN ใหม่ได้ที่นี่
              </p>
              <form className="account-action-form" onSubmit={submitNewPin}>
                <label htmlFor="current-pin">Current PIN</label>
                <input
                  id="current-pin"
                  type="password"
                  inputMode="numeric"
                  autoComplete="current-password"
                  maxLength={4}
                  required
                  value={currentPin}
                  onChange={(event) => setCurrentPin(event.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="••••"
                />
                <label htmlFor="new-pin">New PIN (4 digits)</label>
                <input
                  id="new-pin"
                  type="password"
                  inputMode="numeric"
                  autoComplete="new-password"
                  maxLength={4}
                  required
                  value={newPin}
                  onChange={(event) => setNewPin(event.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="••••"
                />
                <label htmlFor="confirm-pin">Confirm new PIN</label>
                <input
                  id="confirm-pin"
                  type="password"
                  inputMode="numeric"
                  autoComplete="new-password"
                  maxLength={4}
                  required
                  value={confirmPin}
                  onChange={(event) => setConfirmPin(event.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="••••"
                />
                <Button type="submit" variant="cyan">Update PIN</Button>
              </form>
            </>
          )}
          {actionId === 'delete-account' && (
            <>
              <p className="account-action-description account-action-warning">
                การลบบัญชีจะลบข้อมูลเข้าสู่ระบบของบัญชีนี้ออกจากอุปกรณ์ ประวัติเกมและการบ้านที่แชร์ไว้จะยังคงอยู่
              </p>
              <form className="account-action-form" onSubmit={submitDeleteAccount}>
                <label htmlFor="confirm-account-name">Type your username to confirm</label>
                <input
                  id="confirm-account-name"
                  required
                  value={confirmName}
                  onChange={(event) => setConfirmName(event.target.value)}
                  placeholder={user.name}
                />
                <label htmlFor="delete-account-pin">Enter your PIN</label>
                <input
                  id="delete-account-pin"
                  type="password"
                  inputMode="numeric"
                  autoComplete="current-password"
                  maxLength={4}
                  required
                  value={deletePin}
                  onChange={(event) => setDeletePin(event.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="••••"
                />
                <Button type="submit" variant="danger">Permanently Delete Account</Button>
              </form>
            </>
          )}
        </div>
      </section>
      <aside className="account-action-art" aria-label={page.sideTitle}>
        <div className="account-action-mascot" aria-hidden="true">
          <span>🦊</span>
          <span><Icon name="auto_awesome" /></span>
        </div>
        <h2>{page.sideTitle}</h2>
        <p>{page.sideText}</p>
      </aside>
    </main>
  )
}
