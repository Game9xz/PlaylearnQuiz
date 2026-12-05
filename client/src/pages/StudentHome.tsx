import { useCallback, useEffect, useState } from 'react'
import Shell from '../components/Shell'
import Button from '../components/Button'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../components/Toast'
import { BLOOK_PACKS, BLOOK_SKINS } from '../data/mockData'
import { addBlookChangeListener, getOwnedBlookIds, getSelectedBlookId, selectBlook } from '../utils/blooks'

const LEVEL = 1
const XP = 0
const XP_NEED = 100

interface StudentHomeProps {
  showDailyBonus?: boolean
}

export default function StudentHome({ showDailyBonus = true }: StudentHomeProps) {
  const { user, addCoins } = useAuth()
  const { toast } = useToast()

  const [showFree, setShowFree] = useState(false)
  const [showPacks, setShowPacks] = useState(true)
  const [ownedIds, setOwnedIds] = useState<string[]>(() => user ? getOwnedBlookIds(user.id) : [])
  const [selected, setSelected] = useState(() => user ? getSelectedBlookId(user.id) : 'Fox')
  const [bonusUsed, setBonusUsed] = useState(
    () => localStorage.getItem(`playlearn_bonus_${user?.id}`) === new Date().toDateString(),
  )

  const refreshBlooks = useCallback(() => {
    if (!user) return
    setOwnedIds(getOwnedBlookIds(user.id))
    setSelected(getSelectedBlookId(user.id))
  }, [user])
  useEffect(() => addBlookChangeListener(refreshBlooks), [refreshBlooks])

  const ownedCount = ownedIds.length

  const packs = BLOOK_PACKS.map((pack) => ({
    name: pack.name,
    skins: pack.skins
      .map((id) => BLOOK_SKINS.find((s) => s.id === id))
      .filter((s): s is (typeof BLOOK_SKINS)[number] => !!s && (!showFree || s.price === 0 || ownedIds.includes(s.id))),
  })).filter((pack) => pack.skins.length > 0)

  const claimBonus = () => {
    if (bonusUsed) {
      toast('รับไปแล้ววันนี้!')
      return
    }
    addCoins(100)
    localStorage.setItem(`playlearn_bonus_${user?.id}`, new Date().toDateString())
    setBonusUsed(true)
    toast('+100 Coins 🎁')
  }

  const pickSkin = (id: string, name: string) => {
    if (!user || !ownedIds.includes(id)) {
      toast(`ปลดล็อก ${name} ในร้านค้า`)
      return
    }
    selectBlook(user.id, id)
    setSelected(id)
    toast(`เลือก ${name} แล้ว`)
  }

  return (
    <Shell title="My Blooks">
      <div className="student-blooks-page">
        <div className="student-blooks-main">
          <div className="student-blooks-header">
            <h1>My Blooks</h1>
            <div className="student-blooks-filters">
              <label>
                <input
                  type="checkbox"
                  checked={showFree}
                  onChange={(e) => setShowFree(e.target.checked)}
                />
                Show Free Blooks
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={showPacks}
                  onChange={(e) => setShowPacks(e.target.checked)}
                />
                Show Packs
              </label>
            </div>
          </div>

          <div className="student-blook-collection">
            <div className={`student-pack-list ${showPacks ? '' : 'flat-view'}`}>
              {packs.map((pack) => (
                <section className="student-blook-pack" key={pack.name}>
                  <h2>{pack.name}</h2>
                  <div className="student-blook-tiles">
                    {pack.skins.map((skin) => {
                      const owned = ownedIds.includes(skin.id)
                      return (
                      <button
                        key={skin.id}
                        type="button"
                        className={`student-blook-tile ${owned ? 'owned' : 'locked'}${
                          skin.id === selected ? ' selected' : ''
                        }`}
                        title={
                          owned
                            ? `${skin.name} — คลิกเพื่อเลือก`
                            : `${skin.name} — ${skin.price} Coins`
                        }
                        onClick={() => pickSkin(skin.id, skin.name)}
                      >
                        {owned ? skin.emoji : '🔒'}
                      </button>
                      )
                    })}
                  </div>
                </section>
              ))}
              {!packs.length && <div className="student-blook-empty">ไม่มี Blooks ในตัวกรองนี้</div>}
            </div>
          </div>
        </div>

        <aside className="student-blook-profile">
          <div className="student-blook-ribbon">
            <span>0</span>
            <small>Blook Score</small>
          </div>
          <div className="student-blook-currencies">
            <div>
              <span className="currency-icon">◆</span>
              <b>{ownedCount}</b>
              <small>Blooks</small>
            </div>
            <div>
              <span className="currency-icon green">◆</span>
              <b>{LEVEL}</b>
              <small>Level</small>
            </div>
            <div>
              <span className="currency-icon blue">◆</span>
              <b>0</b>
              <small>Games</small>
            </div>
            <div>
              <span className="currency-icon orange">◆</span>
              <b>0</b>
              <small>Tasks</small>
            </div>
          </div>
          <div className="student-blook-summary">
            <div>
              <b>{ownedCount}</b>
              <span>Blooks</span>
            </div>
            <div>
              <b>🪙 {user?.coins ?? 0}</b>
              <span>Value</span>
            </div>
          </div>
          <div className="student-blook-xp">
            <div>
              <span>XP Progress</span>
              <b>
                {XP} / {XP_NEED} XP
              </b>
            </div>
            <div className="progress-wrap">
              <div className="progress-bar" style={{ width: `${(XP / XP_NEED) * 100}%` }} />
            </div>
          </div>
          {showDailyBonus && (
            <>
              <Button
                variant="primary"
                size="sm"
                className="student-daily-bonus"
                onClick={claimBonus}
              >
                🎁 รับ Daily Bonus +100 Coins
              </Button>
              <div className="student-blook-greeting">สวัสดี {user?.name} 👋</div>
            </>
          )}
        </aside>
      </div>
    </Shell>
  )
}
