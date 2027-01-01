import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import Button from '../components/Button'
import { errorMessage } from '../api/http'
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
  'change-password': {
    title: 'Change Password',
    icon: 'lock_open',
    sideTitle: 'Keep your account safe',
    sideText: 'Use a password you do not use anywhere else.',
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
    sideText: 'This permanently removes your account.',
  },
} as const

type ActionId = keyof typeof ACTIONS

export default function EditInfoAction() {
  const { action } = useParams<{ action: string }>()
  const navigate = useNavigate()
  const { user, switchRole, updateProfile, changePassword, deleteAccount } = useAuth()
  const { toast } = useToast()
  const [name, setName] = useState(user?.name ?? '')
  const [email, setEmail] = useState(user?.email ?? '')
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [confirmName, setConfirmName] = useState('')
  const [busy, setBusy] = useState(false)

  if (!user) return <Navigate to="/" replace />
  if (!action || !Object.prototype.hasOwnProperty.call(ACTIONS, action)) {
    return <Navigate to="/settings" replace />
  }

  const actionId = action as ActionId
  const page = ACTIONS[actionId]

  const submit = async (event: FormEvent<HTMLFormElement>, task: () => Promise<void>, done: string, to = '/settings') => {
    event.preventDefault()
    setBusy(true)
    try {
      await task()
      toast(done)
      navigate(to, { replace: true })
    } catch (error) {
      toast(errorMessage(error))
      setBusy(false)
    }
  }

  const submitNewName = (event: FormEvent<HTMLFormElement>) =>
    submit(event, () => updateProfile({ username: name.trim() }), 'บันทึกชื่อแล้ว')

  const submitNewEmail = (event: FormEvent<HTMLFormElement>) =>
    submit(event, () => updateProfile({ email: email.trim(), currentPassword }), 'บันทึกอีเมลแล้ว')

  const submitNewPassword = (event: FormEvent<HTMLFormElement>) => {
    if (newPassword !== confirmPassword) {
      event.preventDefault()
      toast('รหัสผ่านใหม่ไม่ตรงกัน')
      return
    }
    void submit(event, () => changePassword(currentPassword, newPassword), 'เปลี่ยนรหัสผ่านแล้ว')
  }

  const submitDeleteAccount = (event: FormEvent<HTMLFormElement>) => {
    if (confirmName.trim() !== user.name) {
      event.preventDefault()
      toast('ชื่อบัญชีไม่ตรง')
      return
    }
    void submit(event, () => deleteAccount(currentPassword), 'ลบบัญชีแล้ว', '/')
  }

  const switchLayout = () => {
    const role = user.role === 'teacher' ? 'student' : 'teacher'
    switchRole(role)
    toast(`เปลี่ยนเป็น ${role === 'teacher' ? 'Teacher' : 'Student'} Layout แล้ว`)
    navigate('/dashboard', { replace: true })
  }

  const currentPasswordField = (
    <>
      <label htmlFor="current-password">Current password</label>
      <input
        id="current-password"
        type="password"
        autoComplete="current-password"
        required
        value={currentPassword}
        onChange={(event) => setCurrentPassword(event.target.value)}
      />
    </>
  )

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
                minLength={3}
                maxLength={50}
                required
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Username"
              />
              <Button type="submit" variant="cyan" disabled={busy}>Save Name</Button>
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
              {currentPasswordField}
              <p className="account-action-note">ใช้อีเมลใหม่เข้าสู่ระบบได้ทันที ระบบยังไม่ได้ส่งอีเมลยืนยัน</p>
              <Button type="submit" variant="cyan" disabled={busy}>Save Email</Button>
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
          {actionId === 'change-password' && (
            <form className="account-action-form" onSubmit={submitNewPassword}>
              {currentPasswordField}
              <label htmlFor="new-password">New password (อย่างน้อย 8 ตัว)</label>
              <input
                id="new-password"
                type="password"
                autoComplete="new-password"
                minLength={8}
                required
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
              />
              <label htmlFor="confirm-password">Confirm new password</label>
              <input
                id="confirm-password"
                type="password"
                autoComplete="new-password"
                minLength={8}
                required
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
              />
              <Button type="submit" variant="cyan" disabled={busy}>Update Password</Button>
            </form>
          )}
          {actionId === 'delete-account' && (
            <>
              <p className="account-action-description account-action-warning">
                ลบบัญชีถาวร ชุดคำถาม ห้องเกม ประวัติเกม และการบ้านของบัญชีนี้จะหายทั้งหมด กู้คืนไม่ได้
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
                {currentPasswordField}
                <Button type="submit" variant="danger" disabled={busy}>Permanently Delete Account</Button>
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
