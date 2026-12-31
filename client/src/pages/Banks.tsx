import { useState, useRef, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import Shell from '../components/Shell'
import Button from '../components/Button'
import ImportDialog from '../library/ImportDialog'
import { useAuth } from '../context/AuthContext'
import {
  deleteQuestionBank,
  deleteServerBank,
  refreshServerBanks,
  saveQuestionBank,
  saveServerBank,
  useQuestionBanks,
  usesServerBanks,
} from '../utils/questionBanks'
import { validateBank } from '../api/questionSets'
import { errorMessage } from '../api/http'
import { getSelectedBlookId } from '../utils/blooks'
import { useToast } from '../components/Toast'
import { addFavoriteChangeListener, getFavoriteBankIds, toggleFavoriteBank } from '../utils/favorites'
import type { GameHostSettings, QuestionBank } from '../types'

const MORE_MENU = [
  { key: 'solo', label: 'Solo', icon: '👤' },
  { key: 'copy', label: 'Copy', icon: '📋' },
  { key: 'merge', label: 'Merge', icon: '🔀' },
  { key: 'share', label: 'Share', icon: '↗️' },
] as const

type MenuKey = (typeof MORE_MENU)[number]['key']

type Dialog =
  | { type: 'share'; bank: QuestionBank }
  | { type: 'merge'; bank: QuestionBank }
  | { type: 'delete'; bank: QuestionBank }
  | null

function timeAgo(timestamp?: number): string {
  if (!timestamp) return 'Edited recently'
  const seconds = Math.floor((Date.now() - timestamp) / 1000)
  if (seconds < 60) return 'Edited just now'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `Edited ${minutes} minute${minutes > 1 ? 's' : ''} ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `Edited ${hours} hour${hours > 1 ? 's' : ''} ago`
  const days = Math.floor(hours / 24)
  if (days < 30) return `Edited ${days} day${days > 1 ? 's' : ''} ago`
  const months = Math.floor(days / 30)
  return `Edited ${months} month${months > 1 ? 's' : ''} ago`
}

export default function Banks() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const { toast } = useToast()
  const banks = useQuestionBanks()
  // โหมดเก็บในเครื่องไม่มี event แจ้ง ต้องสั่ง render เองหลังแก้
  const [, setVersion] = useState(0)
  const [openMenuId, setOpenMenuId] = useState<string | null>(null)
  const [dialog, setDialog] = useState<Dialog>(null)
  const [mergeTargetId, setMergeTargetId] = useState('')
  const [importing, setImporting] = useState(false)
  const [favoriteIds, setFavoriteIds] = useState<string[]>(getFavoriteBankIds)
  const menuRef = useRef<HTMLDivElement>(null)
  useEffect(() => addFavoriteChangeListener(() => setFavoriteIds(getFavoriteBankIds())), [])

  const refreshBanks = () => setVersion((version) => version + 1)

  const persistBank = async (bank: QuestionBank, message: string) => {
    try {
      if (usesServerBanks()) {
        const problem = validateBank(bank)
        if (problem) {
          toast(problem)
          return
        }
        await saveServerBank(bank)
      } else {
        saveQuestionBank(bank)
        refreshBanks()
      }
      toast(message)
    } catch (error) {
      toast(errorMessage(error))
    }
  }

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpenMenuId(null)
      }
    }
    if (openMenuId) {
      document.addEventListener('mousedown', handleClickOutside)
      return () => document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [openMenuId])

  const myBanks = banks.filter((b) => b.author === user?.name || user?.role === 'teacher')

  const playSolo = (bank: QuestionBank) => {
    if (bank.questions.length === 0) {
      toast('ชุดคำถามนี้ยังไม่มีคำถาม')
      return
    }
    const name = user?.name ?? 'Player'
    const chosenBlook = user ? getSelectedBlookId(user.id) : ''
    const settings: GameHostSettings = {
      questionCount: bank.questions.length,
      matchType: 'solo',
      questionOrder: 'random',
      allowLateJoining: false,
      useRandomNames: false,
      mutePlayerSounds: true,
      allowStudentAccounts: true,
      chosenBlook,
    }
    navigate('/game', {
      state: {
        code: 'SOLO',
        bank,
        mode: 'classic',
        hostName: name,
        isHost: true,
        playerName: name,
        players: [{ id: `host_${name}`, name, avatar: chosenBlook || '👑' }],
        startedAt: new Date().toISOString(),
        settings,
      },
    })
  }

  const copyBank = (bank: QuestionBank) => {
    const copy: QuestionBank = {
      ...bank,
      id: crypto.randomUUID(),
      title: `${bank.title} (สำเนา)`,
      author: user?.name ?? bank.author,
      isPublic: false,
      plays: 0,
      editedAt: Date.now(),
      verified: false,
    }
    void persistBank(copy, `คัดลอก "${bank.title}" แล้ว`)
  }

  const mergeBanks = () => {
    if (dialog?.type !== 'merge') return
    const target = banks.find((b) => b.id === mergeTargetId)
    if (!target) {
      toast('กรุณาเลือกชุดคำถามที่จะรวม')
      return
    }
    const merged: QuestionBank = {
      ...dialog.bank,
      id: crypto.randomUUID(),
      title: `${dialog.bank.title} + ${target.title}`,
      author: user?.name ?? dialog.bank.author,
      isPublic: false,
      questions: [...dialog.bank.questions, ...target.questions],
      plays: 0,
      editedAt: Date.now(),
      verified: false,
    }
    void persistBank(merged, 'รวมชุดคำถามแล้ว')
    setDialog(null)
  }

  const shareLink = (bank: QuestionBank) => `${window.location.origin}/banks/${bank.id}`

  const copyShareLink = async (bank: QuestionBank) => {
    const link = shareLink(bank)
    try {
      await navigator.clipboard.writeText(link)
      toast('คัดลอกลิงก์แล้ว')
    } catch {
      toast(link)
    }
  }

  const confirmDelete = async () => {
    if (dialog?.type !== 'delete') return
    const { bank } = dialog
    setDialog(null)
    try {
      if (usesServerBanks()) {
        await deleteServerBank(bank.id)
      } else {
        deleteQuestionBank(bank.id)
        refreshBanks()
      }
      toast(`ลบ "${bank.title}" แล้ว`)
    } catch (error) {
      toast(errorMessage(error))
    }
  }

  const handleMenuAction = (key: MenuKey, bank: QuestionBank) => {
    setOpenMenuId(null)
    if (key === 'solo') playSolo(bank)
    else if (key === 'copy') copyBank(bank)
    else if (key === 'merge') {
      setMergeTargetId('')
      setDialog({ type: 'merge', bank })
    } else if (key === 'share') setDialog({ type: 'share', bank })
  }

  return (
    <Shell title="ชุดคำถามของฉัน">
      <div className="row-between" style={{ marginBottom: 20 }}>
        <h2 className="h2" style={{ margin: 0 }}>📚 My Sets</h2>
        <div className="row" style={{ gap: 8 }}>
          {usesServerBanks() && <Button variant="light" onClick={() => setImporting(true)}>📥 นำเข้า Excel</Button>}
          <Button variant="cyan" onClick={() => navigate('/banks/new')}>
            + สร้างชุดคำถาม
          </Button>
        </div>
      </div>

      {myBanks.length === 0 ? (
        <div className="panel" style={{ textAlign: 'center', padding: 60 }}>
          <div style={{ fontSize: 64, marginBottom: 12 }}>📭</div>
          <p className="muted">ยังไม่มีชุดคำถาม ลองสร้างชุดแรกของคุณ!</p>
        </div>
      ) : (
        <div className="sets-grid">
          {myBanks.map((bank) => (
            <div key={bank.id} className="set-card">
              <div className="set-card-cover" style={{ backgroundImage: bank.cover }}>
                <span className="set-card-q-badge">{bank.questions.length} Questions</span>
                <button
                  className={`favorite-heart ${favoriteIds.includes(bank.id) ? 'is-favorite' : ''}`}
                  aria-label={favoriteIds.includes(bank.id) ? `Remove ${bank.title} from favorites` : `Add ${bank.title} to favorites`}
                  aria-pressed={favoriteIds.includes(bank.id)}
                  onClick={() => setFavoriteIds(toggleFavoriteBank(bank.id, (message) => toast(message, 'error')))}
                >
                  {favoriteIds.includes(bank.id) ? '♥' : '♡'}
                </button>
              </div>
              <div className="set-card-info">
                <div className="set-card-title">{bank.title}</div>
                <div className="set-card-plays">{bank.plays.toLocaleString()} Plays</div>
                <div className="set-card-edited">{timeAgo(bank.editedAt)}</div>
                {bank.blocked && <div className="set-card-blocked">✕ ถูกแอดมินถอด ใช้เล่นไม่ได้</div>}
              </div>
              <div className="set-card-actions">
                <button
                  className="set-action-btn"
                  onClick={() => navigate(`/banks/${bank.id}`)}
                  title="แก้ไข"
                >
                  ✏️
                </button>
                <button
                  className="set-action-btn"
                  onClick={() => setDialog({ type: 'delete', bank })}
                  title="ลบ"
                >
                  🗑️
                </button>
                <div className="set-action-more" ref={openMenuId === bank.id ? menuRef : undefined}>
                  <button
                    className="set-action-btn"
                    onClick={() => setOpenMenuId(openMenuId === bank.id ? null : bank.id)}
                    title="เพิ่มเติม"
                    style={{ color: openMenuId === bank.id ? 'var(--cyan, #00d2d3)' : undefined }}
                  >
                    ⋯
                  </button>
                  {openMenuId === bank.id && (
                    <div className="set-more-menu">
                      {MORE_MENU.filter((item) => !bank.blocked || item.key === 'share').map((item) => (
                        <button
                          key={item.key}
                          className="set-more-item"
                          onClick={() => handleMenuAction(item.key, bank)}
                        >
                          <span className="set-more-icon">{item.icon}</span>
                          {item.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <div className="set-card-footer">
                <button
                  className="set-footer-btn set-assign"
                  onClick={() => navigate(`/assign/${bank.id}`)}
                  disabled={bank.blocked}
                >
                  <span style={{ marginRight: 6 }}>📄</span>Assign
                </button>
                <button
                  className="set-footer-btn set-host"
                  onClick={() => navigate('/host')}
                  disabled={bank.blocked}
                >
                  <span style={{ marginRight: 6 }}>▶</span>Host
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {importing && (
        <ImportDialog sets={myBanks} onClose={() => setImporting(false)} onImported={() => refreshServerBanks(user!.name)} />
      )}

      {dialog && (
        <div className="host-blooks-backdrop" onMouseDown={() => setDialog(null)}>
          <section
            className="host-blooks-dialog"
            role="dialog"
            aria-modal="true"
            onMouseDown={(event) => event.stopPropagation()}
          >
            {dialog.type === 'share' && (
              <>
                <div className="row-between">
                  <h2>แชร์ชุดคำถาม</h2>
                  <button type="button" aria-label="ปิด" onClick={() => setDialog(null)}>✕</button>
                </div>
                <p className="muted">{dialog.bank.title}</p>
                <div className="set-share-link">
                  <input readOnly value={shareLink(dialog.bank)} onFocus={(e) => e.target.select()} />
                  <Button variant="cyan" size="sm" onClick={() => copyShareLink(dialog.bank)}>
                    📋 คัดลอก
                  </Button>
                </div>
              </>
            )}

            {dialog.type === 'merge' && (
              <>
                <div className="row-between">
                  <h2>รวมชุดคำถาม</h2>
                  <button type="button" aria-label="ปิด" onClick={() => setDialog(null)}>✕</button>
                </div>
                <p className="muted">
                  รวม "{dialog.bank.title}" ({dialog.bank.questions.length} ข้อ) กับชุดคำถามที่เลือก
                </p>
                <div className="set-merge-list">
                  {banks.filter((b) => b.id !== dialog.bank.id && !b.blocked).length === 0 ? (
                    <p className="muted">ไม่มีชุดคำถามอื่นให้รวม</p>
                  ) : (
                    banks
                      .filter((b) => b.id !== dialog.bank.id && !b.blocked)
                      .map((b) => (
                        <label key={b.id} className={mergeTargetId === b.id ? 'chosen' : ''}>
                          <input
                            type="radio"
                            name="merge-target"
                            checked={mergeTargetId === b.id}
                            onChange={() => setMergeTargetId(b.id)}
                          />
                          <span>
                            <strong>{b.title}</strong>
                            <small>{b.questions.length} ข้อ</small>
                          </span>
                        </label>
                      ))
                  )}
                </div>
                <Button
                  variant="cyan"
                  block
                  disabled={!mergeTargetId}
                  onClick={mergeBanks}
                >
                  รวมชุดคำถาม
                </Button>
              </>
            )}

            {dialog.type === 'delete' && (
              <>
                <div className="row-between">
                  <h2>ยืนยันการลบ</h2>
                  <button type="button" aria-label="ปิด" onClick={() => setDialog(null)}>✕</button>
                </div>
                <p className="muted">
                  ต้องการลบ "{dialog.bank.title}" ใช่หรือไม่? การลบไม่สามารถย้อนกลับได้
                </p>
                <div className="set-dialog-actions">
                  <Button variant="light" block onClick={() => setDialog(null)}>ยกเลิก</Button>
                  <Button variant="pink" block onClick={confirmDelete}>🗑️ ลบ</Button>
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </Shell>
  )
}
