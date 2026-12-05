import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Role, User } from '../types'

interface AuthContextValue {
  user: User | null
  login: (name: string, pin: string) => boolean
  signup: (data: { name: string; email: string; dateOfBirth: string; role: Role; school?: string; subject?: string; studentId?: string; pin: string }) => void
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

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)

  useEffect(() => {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored) {
      try {
        setUser(JSON.parse(stored))
      } catch {
        /* ignore */
      }
    }
  }, [])

  const persist = (u: User | null) => {
    if (u) localStorage.setItem(STORAGE_KEY, JSON.stringify(u))
    else localStorage.removeItem(STORAGE_KEY)
    setUser(u)
  }

  const signup: AuthContextValue['signup'] = (data) => {
    const users = loadUsers()
    const newUser: User = {
      id: crypto.randomUUID(),
      name: data.name,
      role: data.role,
      email: data.email,
      dateOfBirth: data.dateOfBirth,
      school: data.school,
      subject: data.subject,
      studentId: data.studentId,
      pin: data.pin,
      coins: 50,
    }
    users.push(newUser)
    saveUsers(users)
    persist(newUser)
  }

  const login: AuthContextValue['login'] = (name, pin) => {
    const users = loadUsers()
    const found = users.find((u) => u.name === name && u.pin === pin)
    if (found) {
      persist(found)
      return true
    }
    return false
  }

  const logout = () => persist(null)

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
    <AuthContext.Provider value={{ user, login, signup, logout, addCoins, spendCoins }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
