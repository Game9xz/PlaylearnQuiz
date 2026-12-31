import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { api, AUTH_EXPIRED_EVENT, getToken, setToken } from '../api/http'
import { clearServerBanks, refreshServerBanks, usesServerBanks } from '../utils/questionBanks'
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
  updateUser: (updates: Partial<Pick<User, 'name' | 'email' | 'role' | 'pin'>>) => boolean
  deleteAccount: () => void
  logout: () => void
  addCoins: (amount: number) => void
  spendCoins: (amount: number) => boolean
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
    // coins, วันเกิด ฯลฯ ยังเก็บในเครื่อง
    const account: User = {
      joinedAt: new Date().toISOString(),
      coins: 50,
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

  const updateUser: AuthContextValue['updateUser'] = (updates) => {
    if (!user) return false
    const users = loadUsers()
    const normalizedName = updates.name?.trim()
    const normalizedEmail = updates.email?.trim().toLowerCase()
    if (normalizedName && users.some((savedUser) =>
      savedUser.id !== user.id && savedUser.name.trim().toLowerCase() === normalizedName.toLowerCase(),
    )) return false
    if (normalizedEmail && users.some((savedUser) =>
      savedUser.id !== user.id && savedUser.email?.trim().toLowerCase() === normalizedEmail,
    )) return false

    const updated = {
      ...user,
      ...updates,
      ...(normalizedName ? { name: normalizedName } : {}),
      ...(normalizedEmail ? { email: normalizedEmail } : {}),
    }
    const existingUserIndex = users.findIndex((savedUser) => savedUser.id === user.id)
    if (existingUserIndex >= 0) users[existingUserIndex] = updated
    else users.push(updated)
    saveUsers(users)
    persist(updated)
    return true
  }

  const deleteAccount: AuthContextValue['deleteAccount'] = () => {
    if (!user) return
    saveUsers(loadUsers().filter((savedUser) => savedUser.id !== user.id))
    localStorage.removeItem(`playlearn_blooks_${user.id}`)
    localStorage.removeItem(`playlearn_selected_blook_${user.id}`)
    localStorage.removeItem(`playlearn_bonus_${user.id}`)
    persist(null)
  }

  const logout = () => {
    setToken(null)
    clearServerBanks()
    persist(null)
  }

  const addCoins: AuthContextValue['addCoins'] = (amount) => {
    if (!user || !Number.isFinite(amount) || amount <= 0) return
    const updated = { ...user, coins: user.coins + amount }
    const users = loadUsers().map((u) => (u.id === user.id ? updated : u))
    saveUsers(users)
    persist(updated)
  }

  const spendCoins: AuthContextValue['spendCoins'] = (amount) => {
    if (!user || !Number.isFinite(amount) || amount <= 0 || user.coins < amount) return false
    const updated = { ...user, coins: user.coins - amount }
    const users = loadUsers().map((u) => (u.id === user.id ? updated : u))
    saveUsers(users)
    persist(updated)
    return true
  }

  return (
    <AuthContext.Provider value={{ user, login, register, updateUser, deleteAccount, logout, addCoins, spendCoins }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
