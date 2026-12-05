import { useMemo, useState } from 'react'
import Shell from '../components/Shell'
import Button from '../components/Button'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../components/Toast'
import { BLOOK_SKINS } from '../data/mockData'
import { addOwnedBlook, getOwnedBlookIds } from '../utils/blooks'

type ShopFilter = 'all' | 'affordable' | 'owned'

export default function Shop() {
  const { user, spendCoins } = useAuth()
  const { toast } = useToast()
  const [filter, setFilter] = useState<ShopFilter>('all')
  const [query, setQuery] = useState('')
  const [ownedIds, setOwnedIds] = useState<string[]>(() => user ? getOwnedBlookIds(user.id) : [])

  const visibleSkins = useMemo(() => BLOOK_SKINS
    .filter((skin) => {
      if (filter === 'owned') return ownedIds.includes(skin.id)
      if (filter === 'affordable') return !ownedIds.includes(skin.id) && skin.price <= (user?.coins ?? 0)
      return true
    })
    .filter((skin) => `${skin.name} ${skin.badge}`.toLowerCase().includes(query.trim().toLowerCase())),
  [filter, ownedIds, query, user?.coins])

  const buySkin = (skinId: string, name: string, price: number) => {
    if (!user || getOwnedBlookIds(user.id).includes(skinId)) return
    if (!spendCoins(price)) {
      toast('Coins ไม่พอสำหรับซื้อสกินนี้')
      return
    }
    addOwnedBlook(user.id, skinId)
    setOwnedIds(getOwnedBlookIds(user.id))
    toast(`ซื้อ ${name} สำเร็จ! 🎉`)
  }

  return (
    <Shell title="Blook Shop">
      <div className="blook-shop-page">
        <section className="blook-shop-hero">
          <div>
            <span className="blook-shop-eyebrow">PLAYLEARN STORE</span>
            <h1>Find your next favorite.</h1>
            <p>สะสมสกินที่ชอบ ใช้ Coins แลก แล้วพกคาแรกเตอร์ของคุณไปทุกเกม</p>
          </div>
          <div className="blook-shop-wallet"><span>🪙</span><div><small>YOUR BALANCE</small><strong>{user?.coins ?? 0} <small>Coins</small></strong></div></div>
          <div className="blook-shop-showcase" aria-hidden="true">🦊　🐸　🐲</div>
        </section>

        <div className="blook-shop-toolbar">
          <div>
            <h2>เลือกสกินของคุณ</h2>
            <p>{ownedIds.length} สกินในคอลเลกชัน · ซื้อแล้วเป็นของคุณถาวร</p>
          </div>
          <label className="blook-shop-search">
            <span aria-hidden="true">⌕</span>
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="ค้นหาสกิน..." aria-label="ค้นหาสกิน" />
          </label>
        </div>

        <div className="blook-shop-filters" role="group" aria-label="กรองสกิน">
          {([
            ['all', 'ทั้งหมด'],
            ['affordable', 'ซื้อได้ตอนนี้'],
            ['owned', 'ของฉัน'],
          ] as const).map(([value, label]) => (
            <button key={value} className={filter === value ? 'active' : ''} onClick={() => setFilter(value)}>{label}</button>
          ))}
        </div>

        {visibleSkins.length === 0 ? (
          <div className="blook-shop-empty">ไม่พบสกินที่ตรงกับการค้นหา ลองเปลี่ยนตัวกรองหรือคำค้นดูนะ</div>
        ) : (
          <div className="blook-shop-grid">
            {visibleSkins.map((skin) => {
              const owned = ownedIds.includes(skin.id)
              const canAfford = (user?.coins ?? 0) >= skin.price
              return (
                <article className={`blook-shop-card ${owned ? 'is-owned' : ''}`} key={skin.id}>
                  <div className={`blook-shop-art skin-${skin.id.toLowerCase()}`}>
                    <span>{skin.emoji}</span>
                    <span className="blook-shop-rarity">{skin.badge}</span>
                    {owned && <span className="blook-shop-owned-mark">✓ Owned</span>}
                  </div>
                  <div className="blook-shop-card-info">
                    <div className="blook-shop-name">{skin.name}</div>
                    <div className="blook-shop-price">{skin.price === 0 ? 'Free' : <>🪙 {skin.price}</>}</div>
                    <Button
                      variant={owned ? 'secondary' : canAfford ? 'cyan' : 'light'}
                      size="sm"
                      block
                      disabled={owned || !canAfford}
                      onClick={() => buySkin(skin.id, skin.name, skin.price)}
                    >
                      {owned ? 'อยู่ในคอลเลกชัน' : canAfford ? 'ซื้อสกิน' : 'Coins ไม่พอ'}
                    </Button>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </div>
    </Shell>
  )
}
