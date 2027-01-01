import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Shell from '../components/Shell'
import Button from '../components/Button'
import { useToast } from '../components/Toast'
import { useQuestionBanks, usesServerBanks } from '../utils/questionBanks'
import { addFavoriteChangeListener, getFavoriteBankIds, getFavoriteSets, toggleFavoriteBank } from '../utils/favorites'
import { coverStyle } from '../api/questionSets'
import { useSetPreview } from '../library/SetPreview'
import Icon from '../components/Icon'

type SortOption = 'plays' | 'recent' | 'name'

interface Item {
  id: string
  title: string
  author: string
  cover?: string
  verified?: boolean
  count: number
  /** ไม่มีสำหรับชุดบน server เพราะ server ไม่นับจำนวนครั้งที่เล่น */
  plays?: number
  time: number
  /** ของครูคนอื่น: เปิดดูและคัดลอกได้ แก้ไม่ได้ */
  others?: boolean
}

function BankCard({ bank, onOpen, onRemove }: { bank: Item; onOpen: () => void; onRemove: () => void }) {
  return (
    <article className="blooket-card favorite-bank-card" onClick={onOpen}>
      <div className="card-cover" style={{ backgroundImage: bank.cover }}>
        {bank.verified && <span className="card-verified-badge"><Icon name="check" /> Verified</span>}
        <span className="card-q-count">{bank.count} <Icon name="help" /></span>
        <button className="favorite-heart is-favorite" aria-label={`Remove ${bank.title} from favorites`} title="Remove from favorites" onClick={(event) => { event.stopPropagation(); onRemove() }}><Icon name="heart_check" /></button>
      </div>
      <div className="card-body">
        <div className="card-title">{bank.title}</div>
        <div className="card-author-row"><span><Icon name="person" /> {bank.author}</span>{bank.plays !== undefined && <span><Icon name="play_arrow" /> {bank.plays.toLocaleString()}</span>}</div>
      </div>
    </article>
  )
}

export default function Favorites() {
  const navigate = useNavigate()
  const { toast } = useToast()
  const live = usesServerBanks()
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<SortOption>(live ? 'recent' : 'plays')
  const [favoriteIds, setFavoriteIds] = useState<string[]>(getFavoriteBankIds)
  const [remote, setRemote] = useState(getFavoriteSets)
  const { open, dialog } = useSetPreview()

  const refresh = useCallback(() => {
    setFavoriteIds(getFavoriteBankIds())
    setRemote(getFavoriteSets())
  }, [])
  useEffect(() => addFavoriteChangeListener(refresh), [refresh])

  const banks = useQuestionBanks()
  const saved = useMemo<Item[]>(() => {
    if (live) {
      return (remote.sets ?? []).map((set) => ({
        id: String(set.set_id),
        title: set.title,
        author: set.owner_name,
        cover: coverStyle(set.cover_url),
        count: set.question_count,
        time: Date.parse(set.favorited_at),
        others: !set.is_mine,
      }))
    }
    const ids = new Set(favoriteIds)
    return banks
      .filter((bank) => ids.has(bank.id))
      .map((bank) => ({ ...bank, count: bank.questions.length, time: bank.editedAt ?? 0 }))
  }, [live, banks, remote, favoriteIds])

  const favorites = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase()
    return saved
      .filter((bank) => `${bank.title} ${bank.author}`.toLocaleLowerCase().includes(normalizedQuery))
      .sort((a, b) => {
        if (sort === 'name') return a.title.localeCompare(b.title)
        if (sort === 'recent') return b.time - a.time
        return (b.plays ?? 0) - (a.plays ?? 0)
      })
  }, [saved, query, sort])

  const remove = (id: string) => {
    setFavoriteIds(toggleFavoriteBank(id, (message) => toast(message, 'error')))
  }

  const openSet = (item: Item) => {
    if (item.others) open({ set_id: item.id, title: item.title, is_mine: false })
    else navigate(`/banks/${item.id}`)
  }

  const loading = live && !remote.sets && !remote.error

  return (
    <Shell title="Favorites">
      <div className="favorites-page">
        <header className="favorites-header">
          <div className="favorites-heading">
            <span className="favorites-heading-icon"><Icon name="heart_check" /></span>
            <div>
              <h1 className="favorites-title">Favorites</h1>
              <p className="favorites-subtitle">{saved.length} saved {saved.length === 1 ? 'set' : 'sets'} to revisit anytime</p>
            </div>
          </div>
          <div className="favorites-controls">
            <label className="favorites-search-wrap">
              <span className="favorites-search-icon" aria-hidden="true"><Icon name="search" /></span>
              <input
                className="favorites-search-input"
                placeholder="Search title or creator..."
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                aria-label="Search favorites"
              />
            </label>
            <select className="favorites-sort" value={sort} onChange={(event) => setSort(event.target.value as SortOption)} aria-label="Sort favorites">
              {!live && <option value="plays">Most played</option>}
              <option value="recent">{live ? 'Recently saved' : 'Recently updated'}</option>
              <option value="name">Name A–Z</option>
            </select>
          </div>
        </header>

        {live && remote.error && <p className="muted" role="alert">โหลดรายการโปรดไม่สำเร็จ: {remote.error}</p>}

        {loading ? (
          <p className="muted">กำลังโหลด...</p>
        ) : saved.length === 0 ? (
          <div className="favorites-empty favorites-modern-empty">
            <div className="favorites-empty-art" aria-hidden="true"><Icon name="favorite" /></div>
            <h2 className="favorites-empty-title">Save the sets you love</h2>
            <p className="favorites-empty-copy">Tap the heart on any set to keep it close. Your favorite sets will show up here.</p>
            <Button variant="cyan" size="lg" onClick={() => navigate('/dashboard')}>Explore question sets</Button>
          </div>
        ) : favorites.length === 0 ? (
          <div className="favorites-filter-empty">
            <p>No saved sets match “{query}”.</p>
            <button onClick={() => setQuery('')}>Clear search</button>
          </div>
        ) : (
          <section aria-label="Favorite question sets">
            <div className="favorites-result-count">Showing {favorites.length} {favorites.length === 1 ? 'set' : 'sets'}</div>
            <div className="discover-grid favorites-grid">
              {favorites.map((bank) => (
                <BankCard key={bank.id} bank={bank} onOpen={() => openSet(bank)} onRemove={() => remove(bank.id)} />
              ))}
            </div>
          </section>
        )}
      </div>
      {dialog}
    </Shell>
  )
}
