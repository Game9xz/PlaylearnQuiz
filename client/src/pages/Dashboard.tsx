import { useCallback, useEffect, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import Shell from '../components/Shell'
import Button from '../components/Button'
import { useAuth } from '../context/AuthContext'
import { useQuestionBanks, usesServerBanks } from '../utils/questionBanks'
import PublicLibrary from '../library/PublicLibrary'
import type { QuestionBank } from '../types'
import { useToast } from '../components/Toast'
import { addFavoriteChangeListener, getFavoriteBankIds, toggleFavoriteBank } from '../utils/favorites'
import Icon from '../components/Icon'

function BankCard({ bank, onClick, favorite, onToggleFavorite }: { bank: QuestionBank; onClick: () => void; favorite: boolean; onToggleFavorite: () => void }) {
  return (
    <div className="blooket-card" onClick={onClick}>
      <div className="card-cover" style={{ backgroundImage: bank.cover }}>
        {bank.verified && <span className="card-verified-badge"><Icon name="check" /> Verified</span>}
        <span className="card-q-count">{bank.questions.length} <Icon name="help" /></span>
        <button className={`favorite-heart ${favorite ? 'is-favorite' : ''}`} aria-label={favorite ? `Remove ${bank.title} from favorites` : `Add ${bank.title} to favorites`} aria-pressed={favorite} onClick={(event) => { event.stopPropagation(); onToggleFavorite() }}>
          <Icon name={favorite ? 'heart_check' : 'favorite'} />
        </button>
      </div>
      <div className="card-body">
        <div className="card-title">{bank.title}</div>
        <div className="card-author-row">
          <span><Icon name="person" /> {bank.author}</span>
          <span><Icon name="play_arrow" /> {bank.plays.toLocaleString()}</span>
        </div>
      </div>
    </div>
  )
}

export function Discover() {
  const { user } = useAuth()
  const { toast } = useToast()
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const banks = useQuestionBanks()
  const [favoriteIds, setFavoriteIds] = useState<string[]>(getFavoriteBankIds)
  const refreshFavorites = useCallback(() => setFavoriteIds(getFavoriteBankIds()), [])
  useEffect(() => addFavoriteChangeListener(refreshFavorites), [refreshFavorites])

  const filtered = banks.filter((b) =>
    b.title.toLowerCase().includes(query.toLowerCase()),
  )

  return (
    <Shell title={<>สวัสดี, {user?.name} <Icon name="waving_hand" /></>}>
      <div className="row" style={{ gap: 16, marginBottom: 24 }}>
        <Button variant="cyan" onClick={() => navigate('/banks')}>
          <Icon name="menu_book" /> ชุดคำถามของฉัน
        </Button>
        <Button variant="teacher" onClick={() => navigate('/host')}>
          <Icon name="sports_esports" /> สร้างห้องเล่น
        </Button>
      </div>

      <div className="discover-search-wrap">
        <input
          className="discover-search-input"
          placeholder="Search for a set..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button className="discover-search-btn"><Icon name="search" /></button>
      </div>

      <h2 className="h2"><Icon name="menu_book" /> {usesServerBanks() ? 'ชุดคำถามของฉัน' : 'แนะนำชุดคำถาม'}</h2>
      <div className="discover-grid">
        {filtered.map((bank) => (
          <BankCard
            key={bank.id}
            bank={bank}
            onClick={() => navigate(`/banks/${bank.id}`)}
            favorite={favoriteIds.includes(bank.id)}
            onToggleFavorite={() => setFavoriteIds(toggleFavoriteBank(bank.id, (message) => toast(message, 'error')))}
          />
        ))}
      </div>
      {usesServerBanks() && <PublicLibrary />}
    </Shell>
  )
}

export default function Dashboard() {
  const { user } = useAuth()
  if (user?.role === 'student') return <Navigate to="/discover" replace />
  return <Discover />
}
