import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Shell from '../components/Shell'
import Button from '../components/Button'
import { useQuestionBanks } from '../utils/questionBanks'
import { addFavoriteChangeListener, getFavoriteBankIds, removeFavoriteBank } from '../utils/favorites'
import type { QuestionBank } from '../types'

type SortOption = 'plays' | 'recent' | 'name'

function BankCard({ bank, onOpen, onRemove }: { bank: QuestionBank; onOpen: () => void; onRemove: () => void }) {
  return (
    <article className="blooket-card favorite-bank-card" onClick={onOpen}>
      <div className="card-cover" style={{ backgroundImage: bank.cover }}>
        {bank.verified && <span className="card-verified-badge">✓ Verified</span>}
        <span className="card-q-count">{bank.questions.length} ❓</span>
        <button className="favorite-heart is-favorite" aria-label={`Remove ${bank.title} from favorites`} title="Remove from favorites" onClick={(event) => { event.stopPropagation(); onRemove() }}>♥</button>
      </div>
      <div className="card-body">
        <div className="card-title">{bank.title}</div>
        <div className="card-author-row"><span>👤 {bank.author}</span><span>▶ {bank.plays.toLocaleString()}</span></div>
      </div>
    </article>
  )
}

export default function Favorites() {
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<SortOption>('plays')
  const [favoriteIds, setFavoriteIds] = useState<string[]>(getFavoriteBankIds)

  const refresh = useCallback(() => setFavoriteIds(getFavoriteBankIds()), [])
  useEffect(() => addFavoriteChangeListener(refresh), [refresh])

  const banks = useQuestionBanks()
  const favorites = useMemo(() => {
    const ids = new Set(favoriteIds)
    const normalizedQuery = query.trim().toLocaleLowerCase()
    return banks
      .filter((bank) => ids.has(bank.id))
      .filter((bank) => `${bank.title} ${bank.author}`.toLocaleLowerCase().includes(normalizedQuery))
      .sort((a, b) => {
        if (sort === 'name') return a.title.localeCompare(b.title)
        if (sort === 'recent') return (b.editedAt ?? 0) - (a.editedAt ?? 0)
        return b.plays - a.plays
      })
  }, [banks, favoriteIds, query, sort])

  const remove = (id: string) => {
    setFavoriteIds(removeFavoriteBank(id))
  }

  return (
    <Shell title="Favorites">
      <div className="favorites-page">
        <header className="favorites-header">
          <div className="favorites-heading">
            <span className="favorites-heading-icon">♥</span>
            <div>
              <h1 className="favorites-title">Favorites</h1>
              <p className="favorites-subtitle">{favoriteIds.length} saved {favoriteIds.length === 1 ? 'set' : 'sets'} to revisit anytime</p>
            </div>
          </div>
          <div className="favorites-controls">
            <label className="favorites-search-wrap">
              <span className="favorites-search-icon" aria-hidden="true">⌕</span>
              <input
                className="favorites-search-input"
                placeholder="Search title or creator..."
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                aria-label="Search favorites"
              />
            </label>
            <select className="favorites-sort" value={sort} onChange={(event) => setSort(event.target.value as SortOption)} aria-label="Sort favorites">
              <option value="plays">Most played</option>
              <option value="recent">Recently updated</option>
              <option value="name">Name A–Z</option>
            </select>
          </div>
        </header>

        {favoriteIds.length === 0 ? (
          <div className="favorites-empty favorites-modern-empty">
            <div className="favorites-empty-art" aria-hidden="true">♡</div>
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
                <BankCard key={bank.id} bank={bank} onOpen={() => navigate(`/banks/${bank.id}`)} onRemove={() => remove(bank.id)} />
              ))}
            </div>
          </section>
        )}
      </div>
    </Shell>
  )
}
