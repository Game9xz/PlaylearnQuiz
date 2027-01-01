import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { api, AUTH_EXPIRED_EVENT, getToken, setToken } from '../api/http'
import { clearServerBanks, refreshServerBanks, renameLocalAuthor, usesServerBanks } from '../utils/questionBanks'
import type { Role, User } from '../types'

interface AuthResponse {
  token: string
  user: { user_id: number | string; username: string; email: string; role?: string }
}

interface AuthContextValue {
  user: User | null
  /** บัญชีบน server (ครู นักเรียน และ admin) คืนค่า true ถ้าเป็น super admin */
  login: (email: string, password: string) => Promise<boolean>
  register: (data: { username: string; email: string; password: string; role: Role; dateOfBirth: string; school?: string; studentId?: string }) => Promise<void>
  /** สลับ layout เก็บในเครื่อง */
  switchRole: (role: Role) => void
  updateProfile: (updates: { username?: string; email?: string; currentPassword?: string }) => Promise<void>
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>
  /** ลบบัญชีบน server ถาวร */
  deleteAccount: (password: string) => Promise<void>
  logout: () => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

const STORAGE_KEY = 'playlearn_user'
const USERS_KEY = 'playlearn_users'

function loadUsers(): User[] {
  try {
    return JSON.parse(localStorage.getItem(USERS_KEY) || '[]')
  } catch {
    return []
  }
}

function saveUsers(users: User[]) {
  localStorage.setItem(USERS_KEY, JSON.stringify(users))
}

function ensureJoinedAt(user: User): User {
  if (user.joinedAt && !Number.isNaN(new Date(user.joinedAt).getTime())) return user
  return { ...user, joinedAt: new Date().toISOString() }
}

// อ่านตั้งแต่ render แรก ไม่อย่างนั้น refresh หน้าที่ต้อง login จะเด้งกลับหน้าแรก
function loadCurrentUser(): User | null {
  const stored = localStorage.getItem(STORAGE_KEY)
  if (!stored) return null
  try {
    const parsedUser = JSON.parse(stored) as User
    const loadedUser = ensureJoinedAt(parsedUser)
    if (loadedUser !== parsedUser) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(loadedUser))
      saveUsers(loadUsers().map((savedUser) =>
        savedUser.id === loadedUser.id ? { ...savedUser, joinedAt: loadedUser.joinedAt } : savedUser,
      ))
    }
    return loadedUser
  } catch {
    return null
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(loadCurrentUser)

  useEffect(() => {
    const expire = () => {
      setToken(null)
      clearServerBanks()
      localStorage.removeItem(STORAGE_KEY)
      setUser(null)
    }
    window.addEventListener(AUTH_EXPIRED_EVENT, expire)
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, expire)
  }, [])

  // บัญชีที่ถูกระงับหรือ token หมดอายุ: api() จะส่ง event ให้ออกจากระบบเอง
  useEffect(() => {
    if (getToken()) api('/api/auth/me').catch(() => {})
  }, [])

  const userName = user?.name
  useEffect(() => {
    if (userName && usesServerBanks()) {
      refreshServerBanks(userName).catch((error) => console.error('โหลดชุดคำถามไม่ได้', error))
    }
  }, [userName])

  const startSession = (data: AuthResponse, extra: Partial<User> = {}) => {
    const serverRole: Role = data.user.role === 'student' ? 'student' : 'teacher'
    const id = `${serverRole}_${data.user.user_id}`
    const users = loadUsers()
    const saved = users.find((u) => u.id === id)
    // วันเกิด โรงเรียน ฯลฯ ยังเก็บในเครื่อง
    const account: User = {
      joinedAt: new Date().toISOString(),
      ...saved,
      ...extra,
      id,
      name: data.user.username,
      email: data.user.email,
      role: saved?.role ?? serverRole,
      pin: '',
      isAdmin: data.user.role === 'super_admin',
    }
    saveUsers([...users.filter((u) => u.id !== id), account])
    clearServerBanks()
    setToken(data.token, serverRole === 'student')
    persist(account)
  }

  const login: AuthContextValue['login'] = async (email, password) => {
    const data = await api<AuthResponse>('/api/auth/login', { method: 'POST', body: { email, password } })
    startSession(data)
    return data.user.role === 'super_admin'
  }

  const register: AuthContextValue['register'] = async ({ username, email, password, role, ...extra }) => {
    const data = await api<AuthResponse>('/api/auth/register', { method: 'POST', body: { username, email, password, role } })
    startSession(data, extra)
  }

  const persist = (u: User | null) => {
    if (u) localStorage.setItem(STORAGE_KEY, JSON.stringify(u))
    else localStorage.removeItem(STORAGE_KEY)
    setUser(u)
  }

  const saveAccount = (updated: User) => {
    saveUsers([...loadUsers().filter((saved) => saved.id !== updated.id), updated])
    persist(updated)
  }

  const switchRole: AuthContextValue['switchRole'] = (role) => {
    if (user) saveAccount({ ...user, role })
  }

  const updateProfile: AuthContextValue['updateProfile'] = async ({ username, email, currentPassword }) => {
    if (!user) return
    const data = await api<Pick<AuthResponse, 'user'>>('/api/auth/me', {
      method: 'PATCH',
      body: { username, email, current_password: currentPassword },
    })
    renameLocalAuthor(user.name, data.user.username)
    saveAccount({ ...user, name: data.user.username, email: data.user.email })
  }

  const changePassword: AuthContextValue['changePassword'] = async (currentPassword, newPassword) => {
    await api('/api/auth/password', { method: 'PUT', body: { current_password: currentPassword, new_password: newPassword } })
  }

  const deleteAccount: AuthContextValue['deleteAccount'] = async (password) => {
    if (!user) return
    await api('/api/auth/me', { method: 'DELETE', body: { password } })
    saveUsers(loadUsers().filter((saved) => saved.id !== user.id))
    logout()
  }

  const logout = () => {
    setToken(null)
    clearServerBanks()
    persist(null)
  }

  return (
    <AuthContext.Provider value={{ user, login, register, switchRole, updateProfile, changePassword, deleteAccount, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
