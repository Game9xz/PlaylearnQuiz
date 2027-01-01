import type { ReactNode } from 'react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { STUDENT_ITEMS, TEACHER_ITEMS } from './Sidebar'
import Icon from './Icon'
import { profileSrc } from '../live/avatars'

interface SearchItem {
  path: string
  label: string
  icon: string
}

const STUDENT_SEARCH_ITEMS: SearchItem[] = [
  { path: '/join', label: 'Join', icon: 'login' },
  { path: '/history', label: 'History', icon: 'history' },
  { path: '/assignments', label: 'Homework', icon: 'assignment' },
  { path: '/settings', label: 'Settings', icon: 'settings' },
  { path: '/profile', label: 'Profile', icon: 'person' },
]

const TEACHER_SEARCH_ITEMS: SearchItem[] = [
  { path: '/banks/new', label: 'Set Creator', icon: 'edit_square' },
  { path: '/settings', label: 'Settings', icon: 'settings' },
  { path: '/profile', label: 'Profile', icon: 'person' },
]

const SEARCH_TERMS: Record<string, string> = {
  Discover: 'discover explore ค้นหา ค้นพบ',
  'Set Creator': 'create set สร้างชุดคำถาม',
  'My Sets': 'my set ชุดคำถามของฉัน',
  Favorites: 'favorite saved รายการโปรด',
  History: 'ประวัติ',
  Homework: 'assignment การบ้าน',
  Settings: 'setting ตั้งค่า',
  Profile: 'โปรไฟล์ บัญชี',
  Play: 'host game เกม',
  Join: 'เข้าร่วม ห้อง เกม',
}

interface TopbarProps {
  title: ReactNode
}

export default function Topbar({ title }: TopbarProps) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [searchFocused, setSearchFocused] = useState(false)
  const isStudent = user?.role === 'student'
  const searchItems = useMemo(() => {
    const items = [
      ...(isStudent ? STUDENT_ITEMS : TEACHER_ITEMS),
      ...(isStudent ? STUDENT_SEARCH_ITEMS : TEACHER_SEARCH_ITEMS),
    ]
    return items.filter((item, index) => items.findIndex((other) => other.path === item.path) === index)
  }, [isStudent])
  const results = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase()
    if (!normalizedQuery) return []
    return searchItems
      .filter((item) => `${item.label} ${SEARCH_TERMS[item.label] ?? ''}`.toLocaleLowerCase().includes(normalizedQuery))
      .slice(0, 6)
  }, [query, searchItems])

  const openResult = (item: SearchItem) => {
    setQuery('')
    setSearchFocused(false)
    navigate(item.path)
  }

  return (
    <header className="teacher-topbar">
      <h1 className="page-title">{title}</h1>
      <div className="row" style={{ gap: 12 }}>
        <div
          className="topbar-search-container"
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setSearchFocused(false)
          }}
        >
          <div className="search-bar">
            <span aria-hidden="true"><Icon name="search" /></span>
            <input
              aria-label="Search navigation"
              aria-autocomplete="list"
              aria-controls="topbar-search-results"
              aria-expanded={searchFocused && query.trim().length > 0}
              placeholder="Search..."
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onFocus={() => setSearchFocused(true)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && results[0]) openResult(results[0])
                if (event.key === 'Escape') {
                  setQuery('')
                  setSearchFocused(false)
                }
              }}
            />
          </div>
          {searchFocused && query.trim().length > 0 && (
            <div className="topbar-search-results" id="topbar-search-results" role="listbox">
              {results.length > 0 ? results.map((item) => (
                <button
                  type="button"
                  className="topbar-search-result"
                  key={item.path}
                  role="option"
                  aria-selected="false"
                  onClick={() => openResult(item)}
                >
                  <span aria-hidden="true"><Icon name={item.icon} /></span>
                  <span>{item.label}</span>
                </button>
              )) : (
                <div className="topbar-search-empty">No matching pages</div>
              )}
            </div>
          )}
        </div>
        <button type="button" className="topbar-profile" onClick={() => navigate('/profile')} title="โปรไฟล์">
          {user && <img src={profileSrc(user.id)} alt="" />}
          <strong>{user?.name}</strong>
        </button>
      </div>
    </header>
  )
}
