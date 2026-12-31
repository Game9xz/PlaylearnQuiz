import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Shell from '../components/Shell'
import Button from '../components/Button'
import { useAuth } from '../context/AuthContext'
import { GAME_MODES, BLOOK_SKINS } from '../data/mockData'
import { useQuestionBanks, usesServerBanks } from '../utils/questionBanks'
import { createRoom as createServerRoom } from '../api/rooms'
import { errorMessage } from '../api/http'
import { useToast } from '../components/Toast'
import { getOwnedBlookIds, getSelectedBlookId } from '../utils/blooks'
import type { GameHostSettings, GameMode } from '../types'

type BooleanSetting =
  | 'allowLateJoining'
  | 'useRandomNames'
  | 'mutePlayerSounds'
  | 'allowStudentAccounts'

function defaultSettings(questionCount: number, mode: GameMode, chosenBlook = ''): GameHostSettings {
  return {
    questionCount: Math.min(Math.max(questionCount, 1), 15),
    matchType: mode === 'coop-boss-battle' ? 'teams' : 'solo',
    questionOrder: 'random',
    allowLateJoining: true,
    useRandomNames: true,
    mutePlayerSounds: true,
    allowStudentAccounts: true,
    chosenBlook,
  }
}

function shuffle<T>(items: T[]): T[] {
  for (let index = items.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1))
    ;[items[index], items[swapIndex]] = [items[swapIndex], items[index]]
  }
  return items
}

const GAME_MINUTES = [3, 5, 7, 10]
/** Tower Defense ต้องตอบ 30 ข้อถึงจะครบ 10 ระลอก จึงไม่มี 3 นาที */
const TD_MINUTES = [5, 7, 10]
const defaultMinutes = (mode: GameMode) => (mode === 'tower-defense' ? 10 : 7)

/** ชื่อโหมดฝั่งหน้าเว็บ -> ฝั่ง server */
const LIVE_MODES = {
  classic: 'classic',
  racing: 'racing',
  goldquest: 'gold_quest',
  'coop-boss-battle': 'coop_boss',
  'tower-defense': 'tower_defense',
} as const

export default function Host() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const { toast } = useToast()
  // ชุดที่ admin ถอดเอามาเปิดห้องไม่ได้ ไม่ต้องให้เลือก
  const banks = useQuestionBanks().filter((item) => !item.blocked)
  const [creating, setCreating] = useState(false)
  const [gameMinutes, setGameMinutes] = useState(7)
  const [bankId, setBankId] = useState(banks[0]?.id ?? '')
  const [mode, setMode] = useState<GameMode>('classic')
  const [step, setStep] = useState<'select' | 'settings'>('select')
  const ownedBlookIds = user ? getOwnedBlookIds(user.id) : []
  const defaultChosenBlook = user ? getSelectedBlookId(user.id) : ''
  const [settings, setSettings] = useState<GameHostSettings>(
    () => defaultSettings(banks[0]?.questions.length ?? 1, 'classic', defaultChosenBlook),
  )
  const [editingBlooks, setEditingBlooks] = useState(false)

  const bank = banks.find((item) => item.id === bankId) ?? banks[0]
  const selectedMode = GAME_MODES.find((gameMode) => gameMode.id === mode) ?? GAME_MODES[0]
  const maxQuestions = Math.max(1, bank?.questions.length ?? 0)
  const questionCount = Math.min(settings.questionCount, maxQuestions)
  const chosenBlookName = BLOOK_SKINS.find((skin) => skin.id === settings.chosenBlook)?.name ?? ''

  const updateBooleanSetting = (key: BooleanSetting, value: boolean) => {
    setSettings((current) => ({ ...current, [key]: value }))
  }

  const selectBank = (id: string) => {
    const nextBank = banks.find((item) => item.id === id)
    setBankId(id)
    if (nextBank) {
      setSettings((current) => ({
        ...current,
        questionCount: Math.min(Math.max(nextBank.questions.length, 1), 15),
      }))
    }
  }

  const selectMode = (nextMode: GameMode) => {
    setMode(nextMode)
    setGameMinutes(defaultMinutes(nextMode))
    if (nextMode === 'coop-boss-battle') {
      setSettings((current) => ({ ...current, matchType: 'teams' }))
    }
  }

  const liveMode = LIVE_MODES[mode]
  const isTimed = liveMode === 'gold_quest' || liveMode === 'coop_boss' || liveMode === 'tower_defense'
  const isLive = usesServerBanks()

  const createLiveRoom = async () => {
    if (!bank) return
    setCreating(true)
    try {
      const room = await createServerRoom({
        set_id: bank.id,
        game_mode: liveMode,
        shuffle_questions: settings.questionOrder === 'random',
        game_minutes: gameMinutes,
      })
      navigate(`/live/host/${room.room_code}`)
    } catch (error) {
      toast(errorMessage(error))
      setCreating(false)
    }
  }

  const chooseBlook = (blookId: string) => {
    setSettings((current) => ({ ...current, chosenBlook: blookId }))
  }

  const createRoom = () => {
    if (!bank || bank.questions.length === 0) return
    if (isLive) {
      void createLiveRoom()
      return
    }

    const selectedQuestions = [...bank.questions]
    if (settings.questionOrder === 'random') shuffle(selectedQuestions)
    const configuredBank = {
      ...bank,
      questions: selectedQuestions.slice(0, questionCount),
    }
    const code = Math.random().toString(36).slice(2, 8).toUpperCase()
    navigate('/lobby', {
      state: {
        code,
        bank: configuredBank,
        mode,
        hostName: user?.name ?? 'Host',
        isHost: true,
        settings: { ...settings, questionCount },
      },
    })
  }

  const resetSettings = () => {
    setSettings(defaultSettings(bank?.questions.length ?? 1, mode, defaultChosenBlook))
    setGameMinutes(defaultMinutes(mode))
  }

  return (
    <Shell title="สร้างห้องเล่น">
      <div className="host-flow">
        {step === 'select' ? (
          <>
            <div className="panel">
              <h1 className="h1">🎮 สร้างห้องใหม่</h1>
              <p className="muted">เลือกชุดคำถามและโหมดเกมเพื่อเปิดห้อง</p>

              <div className="stack" style={{ marginTop: 18 }}>
                <div>
                  <label className="h3" htmlFor="host-bank-select">📚 ชุดคำถาม</label>
                  <select id="host-bank-select" value={bank?.id ?? ''} onChange={(event) => selectBank(event.target.value)}>
                    {banks.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.title} ({item.questions.length} ข้อ)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="h3">🕹️ โหมดเกม</label>
                  <div className="host-mode-grid">
                    {GAME_MODES.map((gameMode) => (
                      <button
                        type="button"
                        key={gameMode.id}
                        onClick={() => selectMode(gameMode.id)}
                        className={`host-mode-option ${mode === gameMode.id ? 'selected' : ''}`}
                        aria-pressed={mode === gameMode.id}
                      >
                        <div style={{ fontSize: 36 }}>{gameMode.emoji}</div>
                        <div style={{ fontSize: 15, fontWeight: 900, marginTop: 6 }}>{gameMode.name}</div>
                        <div style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 700, marginTop: 2 }}>{gameMode.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="banner" style={{ marginTop: 20 }}>
              <h3>สรุปห้อง</h3>
              <p>{bank?.title ?? 'ยังไม่มีชุดคำถาม'} · {selectedMode.name}</p>
              <span className="banner-code">{bank?.questions.length ?? 0} ข้อ</span>
            </div>

            <Button
              variant="green"
              size="lg"
              block
              disabled={!bank || bank.questions.length === 0}
              onClick={() => setStep('settings')}
            >
              ⚙️ ตั้งค่าเกมต่อ
            </Button>
          </>
        ) : (
          <div className="host-settings-card">
            <div className="host-settings-heading">
              <div>
                <span>ตั้งค่าห้องเล่น</span>
                <h1>{bank?.title ?? 'ชุดคำถาม'}</h1>
              </div>
              <div className="host-settings-mode">{selectedMode.emoji} {selectedMode.name}</div>
            </div>

            <div className="host-settings-body">
              <Button variant="cyan" size="lg" block disabled={creating || !bank || bank.questions.length === 0} onClick={createRoom}>
                Host Now
              </Button>

              {isLive && <p className="muted">เกมออนไลน์ใช้คำถามทั้งชุด ตั้งได้เฉพาะลำดับคำถาม</p>}

              {!isLive && (
              <section className="host-settings-section">
                <label htmlFor="question-count-range">Number of Questions</label>
                <div className="host-question-count">
                  <input
                    id="question-count-range"
                    type="range"
                    min={1}
                    max={maxQuestions}
                    value={questionCount}
                    disabled={!bank || bank.questions.length === 0}
                    onChange={(event) => setSettings((current) => ({ ...current, questionCount: Number(event.target.value) }))}
                  />
                  <input
                    aria-label="จำนวนคำถาม"
                    type="number"
                    min={1}
                    max={maxQuestions}
                    value={questionCount}
                    disabled={!bank || bank.questions.length === 0}
                    onChange={(event) => {
                      const value = Number(event.target.value)
                      if (Number.isFinite(value)) {
                        setSettings((current) => ({
                          ...current,
                          questionCount: Math.max(1, Math.min(value, maxQuestions)),
                        }))
                      }
                    }}
                  />
                  <span>/ {bank?.questions.length ?? 0}</span>
                </div>
              </section>
              )}

              <h2 className="host-settings-subtitle">{selectedMode.name} Settings</h2>

              <section className="host-settings-section">
                {isLive && isTimed && (
                <div className="host-setting-line">
                  <div>
                    <strong>เวลาเกม</strong>
                    <small>{liveMode === 'coop_boss' ? 'ต้องปราบบอสให้ทันเวลา' : liveMode === 'tower_defense' ? 'คะแนน = ดาเมจของป้อม จบเกมบวกเลือดฐาน × 5' : 'หมดเวลาแล้วเกมจบเอง'}</small>
                  </div>
                  <div className="host-segmented">
                    {(liveMode === 'tower_defense' ? TD_MINUTES : GAME_MINUTES).map((minutes) => (
                      <button
                        key={minutes}
                        type="button"
                        className={gameMinutes === minutes ? 'active' : ''}
                        aria-pressed={gameMinutes === minutes}
                        onClick={() => setGameMinutes(minutes)}
                      >
                        {minutes} นาที
                      </button>
                    ))}
                  </div>
                </div>
                )}

                {!isLive && (
                <div className="host-setting-line">
                  <div>
                    <strong>Match Type</strong>
                    {mode === 'coop-boss-battle' && <small>โหมด Co-op ต้องเล่นเป็นทีม</small>}
                  </div>
                  <div className="host-segmented">
                    <button
                      type="button"
                      className={settings.matchType === 'solo' ? 'active' : ''}
                      aria-pressed={settings.matchType === 'solo'}
                      disabled={mode === 'coop-boss-battle'}
                      onClick={() => setSettings((current) => ({ ...current, matchType: 'solo' }))}
                    >
                      Solo
                    </button>
                    <button
                      type="button"
                      className={settings.matchType === 'teams' ? 'active' : ''}
                      aria-pressed={settings.matchType === 'teams'}
                      onClick={() => setSettings((current) => ({ ...current, matchType: 'teams' }))}
                    >
                      Teams
                    </button>
                  </div>
                </div>
                )}

                <div className="host-setting-line host-order-setting">
                  <div>
                    <strong>Question Ordering</strong>
                    <small>สุ่มลำดับคำถาม หรือเรียงตามชุดคำถามเดิม</small>
                  </div>
                  <div className="host-segmented">
                    <button
                      type="button"
                      className={settings.questionOrder === 'random' ? 'active' : ''}
                      aria-pressed={settings.questionOrder === 'random'}
                      onClick={() => setSettings((current) => ({ ...current, questionOrder: 'random' }))}
                    >
                      Random
                    </button>
                    <button
                      type="button"
                      className={settings.questionOrder === 'ordered' ? 'active' : ''}
                      aria-pressed={settings.questionOrder === 'ordered'}
                      onClick={() => setSettings((current) => ({ ...current, questionOrder: 'ordered' }))}
                    >
                      Ordered
                    </button>
                  </div>
                </div>

                {!isLive && (<>
                <label className="host-toggle-row">
                  <span><strong>Allow Late Joining</strong><small>เปิดให้เพิ่มผู้เล่นใน Lobby ก่อนเริ่มเกม</small></span>
                  <input
                    type="checkbox"
                    checked={settings.allowLateJoining}
                    onChange={(event) => updateBooleanSetting('allowLateJoining', event.target.checked)}
                  />
                </label>
                <label className="host-toggle-row">
                  <span><strong>Use Random Names</strong><small>ซ่อนชื่อผู้เล่นจำลองด้วยชื่อสุ่มใน Lobby</small></span>
                  <input
                    type="checkbox"
                    checked={settings.useRandomNames}
                    onChange={(event) => updateBooleanSetting('useRandomNames', event.target.checked)}
                  />
                </label>
                <label className="host-toggle-row">
                  <span><strong>Mute Player Sounds</strong><small>ปิดเสียงผู้เล่นในห้องเกม</small></span>
                  <input
                    type="checkbox"
                    checked={settings.mutePlayerSounds}
                    onChange={(event) => updateBooleanSetting('mutePlayerSounds', event.target.checked)}
                  />
                </label>
                <label className="host-toggle-row">
                  <span><strong>Allow Student Accounts</strong><small>อนุญาตให้บัญชีนักเรียนเข้าร่วม</small></span>
                  <input
                    type="checkbox"
                    checked={settings.allowStudentAccounts}
                    onChange={(event) => updateBooleanSetting('allowStudentAccounts', event.target.checked)}
                  />
                </label>

                <div className="host-setting-line host-chosen-blooks">
                  <div>
                    <strong>Choose Blooks</strong>
                    <small>{settings.chosenBlook ? `เลือก ${chosenBlookName || settings.chosenBlook} แล้ว` : 'ยังไม่ได้เลือก'}</small>
                  </div>
                  <Button variant="light" size="sm" onClick={() => setEditingBlooks(true)}>Choose Blooks</Button>
                </div>
                </>)}
              </section>

              <div className="host-settings-footer">
                <Button variant="light" onClick={() => setStep('select')}>← กลับไปเลือกเกม</Button>
                <button type="button" className="host-settings-reset" onClick={resetSettings}>Reset to Defaults</button>
              </div>
            </div>

            {editingBlooks && (
              <div className="host-blooks-backdrop">
                <section className="host-blooks-dialog" role="dialog" aria-modal="true" aria-labelledby="blooks-dialog-title">
                  <div className="row-between">
                    <h2 id="blooks-dialog-title">เลือก Blook ที่จะใช้เล่น</h2>
                    <button type="button" aria-label="ปิด" onClick={() => setEditingBlooks(false)}>✕</button>
                  </div>
                  <p className="muted">เลือกได้ตัวเดียว · Blook ที่ยังไม่มีจะถูกปิดไว้ (เทา)</p>
                  <div className="host-blooks-grid">
                    {BLOOK_SKINS.map((skin) => {
                      const owned = ownedBlookIds.includes(skin.id)
                      return (
                        <label
                          key={skin.id}
                          className={`${settings.chosenBlook === skin.id ? 'chosen' : ''}${owned ? '' : ' locked'}`}
                        >
                          <input
                            type="radio"
                            name="chosen-blook"
                            checked={settings.chosenBlook === skin.id}
                            disabled={!owned}
                            onChange={() => chooseBlook(skin.id)}
                          />
                          <span className={owned ? '' : 'locked-emoji'}>{skin.emoji}</span>
                          <strong>{skin.id}</strong>
                        </label>
                      )
                    })}
                  </div>
                  <Button variant="cyan" block onClick={() => setEditingBlooks(false)}>เสร็จแล้ว</Button>
                </section>
              </div>
            )}
          </div>
        )}
      </div>
    </Shell>
  )
}
