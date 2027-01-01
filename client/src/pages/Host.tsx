import { useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import Shell from '../components/Shell'
import Button from '../components/Button'
import { GAME_MODES } from '../data/mockData'
import { useQuestionBanks, usesServerBanks } from '../utils/questionBanks'
import { createRoom as createServerRoom } from '../api/rooms'
import { errorMessage } from '../api/http'
import { useToast } from '../components/Toast'
import type { GameMode } from '../types'
import Icon from '../components/Icon'

const GAME_MINUTES = [3, 5, 7, 10]
const NEXT_SECONDS = [3, 5, 7, 10]
const DEFAULT_NEXT_SECONDS = 5
/** Tower Defense ต้องตอบ 30 ข้อถึงจะครบ 10 ระลอก จึงไม่มี 3 นาที */
const TD_MINUTES = [5, 7, 10]
const defaultMinutes = (mode: GameMode) => (mode === 'tower-defense' ? 10 : 7)

/** ข้อมูลในการ์ดด้านขวาของหน้าเลือกโหมด */
const MODE_INFO: Record<GameMode, { pace: string; skill: string; time: string }> = {
  classic: { pace: 'ครูคุมจังหวะ', skill: 'ตอบเร็วและแม่น', time: 'ตามจำนวนข้อ' },
  racing: { pace: 'ตอบตามจังหวะตัวเอง', skill: 'แม่นและเร็ว', time: 'ตามจำนวนข้อ' },
  goldquest: { pace: 'ตอบตามจังหวะตัวเอง', skill: 'ความรู้และดวง', time: '3–10 นาที' },
  'coop-boss-battle': { pace: 'ตอบตามจังหวะตัวเอง', skill: 'ทีมเวิร์ก', time: '3–10 นาที' },
  'tower-defense': { pace: 'ตอบตามจังหวะตัวเอง', skill: 'วางแผน', time: '5–10 นาที' },
}
const modeLogo = (mode: GameMode) => `/game-art/gamemode/${mode}.png`

/** ชื่อโหมดฝั่งหน้าเว็บ -> ฝั่ง server */
const LIVE_MODES = {
  classic: 'classic',
  racing: 'racing',
  goldquest: 'gold_quest',
  'coop-boss-battle': 'coop_boss',
  'tower-defense': 'tower_defense',
} as const

export default function Host() {
  const navigate = useNavigate()
  // ชุดคำถามมาจากปุ่ม Host ในหน้าชุดคำถาม หน้านี้ไม่มีให้เลือกเอง
  const pickedBankId = (useLocation().state as { bankId?: string } | null)?.bankId
  const { toast } = useToast()
  // ชุดที่ admin ถอดเอามาเปิดห้องไม่ได้ ไม่ต้องให้เลือก
  const banks = useQuestionBanks().filter((item) => !item.blocked)
  const [creating, setCreating] = useState(false)
  const [gameMinutes, setGameMinutes] = useState(7)
  const [mode, setMode] = useState<GameMode>('classic')
  const [step, setStep] = useState<'select' | 'settings'>('select')
  const [shuffle, setShuffle] = useState(true)
  const [showAnswer, setShowAnswer] = useState(true)
  const [autoNext, setAutoNext] = useState(false)
  const [nextSeconds, setNextSeconds] = useState(DEFAULT_NEXT_SECONDS)

  const bank = banks.find((item) => item.id === pickedBankId)
  const selectedMode = GAME_MODES.find((gameMode) => gameMode.id === mode) ?? GAME_MODES[0]
  const selectMode = (nextMode: GameMode) => {
    setMode(nextMode)
    setGameMinutes(defaultMinutes(nextMode))
  }

  const liveMode = LIVE_MODES[mode]
  const isTimed = liveMode === 'gold_quest' || liveMode === 'coop_boss' || liveMode === 'tower_defense'

  const createRoom = async () => {
    if (!bank || bank.questions.length === 0) return
    setCreating(true)
    try {
      const room = await createServerRoom({
        set_id: bank.id,
        game_mode: liveMode,
        shuffle_questions: shuffle,
        game_minutes: gameMinutes,
        show_answer: showAnswer,
        auto_next_seconds: liveMode === 'classic' && autoNext ? nextSeconds : null,
      })
      navigate(`/live/host/${room.room_code}`)
    } catch (error) {
      toast(errorMessage(error))
      setCreating(false)
    }
  }

  const resetSettings = () => {
    setShuffle(true)
    setShowAnswer(true)
    setAutoNext(false)
    setNextSeconds(DEFAULT_NEXT_SECONDS)
    setGameMinutes(defaultMinutes(mode))
  }

  // เปิดห้องได้เฉพาะครู บัญชีอื่นเข้าร่วมด้วยรหัสห้อง
  if (!usesServerBanks()) return <Navigate to="/join" replace />

  if (!pickedBankId) {
    return (
      <Shell title="สร้างห้องเล่น">
        <div className="panel" style={{ textAlign: "center", padding: 48 }}>
          <h2 className="h2"><Icon name="menu_book" /> เลือกชุดคำถามก่อน</h2>
          <p className="muted">ไปที่ชุดคำถาม แล้วกดปุ่ม Host ของชุดที่จะเล่น</p>
          <Button variant="green" size="lg" onClick={() => navigate("/banks")}>ไปเลือกชุดคำถาม</Button>
        </div>
      </Shell>
    )
  }

  return (
    <Shell title="สร้างห้องเล่น">
      <div className={`host-flow${step === 'select' ? ' is-picker' : ''}`}>
        {step === 'select' ? (
          <div className="mode-picker">
            <section className="mode-picker-list">
              <h1 className="mode-picker-title">เลือกโหมดเกม</h1>
              <div className="mode-picker-grid">
                {GAME_MODES.map((gameMode) => (
                  <button
                    type="button"
                    key={gameMode.id}
                    onClick={() => selectMode(gameMode.id)}
                    className={`mode-tile${mode === gameMode.id ? ' selected' : ''}`}
                    aria-pressed={mode === gameMode.id}
                  >
                    <img src={modeLogo(gameMode.id)} alt={gameMode.name} />
                  </button>
                ))}
              </div>
              <button type="button" className="mode-picker-back" onClick={() => navigate('/banks')}>
                <Icon name="arrow_back" /> กลับไปเลือกชุดคำถาม
              </button>
            </section>

            <aside className="mode-detail">
              <img className="mode-detail-logo" src={modeLogo(mode)} alt="" />
              <h2>{selectedMode.name}</h2>
              <p className="mode-detail-desc">{selectedMode.desc}</p>
              <dl className="mode-detail-facts">
                <div><dt>จังหวะ</dt><dd>{MODE_INFO[mode].pace}</dd></div>
                <div><dt>ทักษะ</dt><dd>{MODE_INFO[mode].skill}</dd></div>
                <div><dt>เวลาเกม</dt><dd>{MODE_INFO[mode].time}</dd></div>
                <div><dt>คำถาม</dt><dd>{bank ? `${bank.questions.length} ข้อ` : '...'}</dd></div>
              </dl>
              <Button
                variant="green"
                size="lg"
                block
                disabled={!bank || bank.questions.length === 0}
                onClick={() => setStep('settings')}
              >
                <Icon name="settings" /> ตั้งค่าเกมต่อ
              </Button>
            </aside>
          </div>
        ) : (
          <div className="host-settings-card">
            <div className="host-settings-heading">
              <div>
                <span>ตั้งค่าห้องเล่น</span>
                <h1>{bank?.title ?? 'ชุดคำถาม'}</h1>
              </div>
              <img className="host-settings-logo" src={modeLogo(mode)} alt={selectedMode.name} />
            </div>

            <div className="host-settings-body">
              <Button variant="cyan" size="lg" block disabled={creating || !bank || bank.questions.length === 0} onClick={createRoom}>
                Host Now
              </Button>

              <p className="muted">เกมออนไลน์ใช้คำถามทั้งชุด</p>

              <h2 className="host-settings-subtitle">{selectedMode.name} Settings</h2>

              <section className="host-settings-section">
                {isTimed && (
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

                <div className="host-setting-line host-order-setting">
                  <div>
                    <strong>Question Ordering</strong>
                    <small>สุ่มลำดับคำถาม หรือเรียงตามชุดคำถามเดิม</small>
                  </div>
                  <div className="host-segmented">
                    <button
                      type="button"
                      className={shuffle ? 'active' : ''}
                      aria-pressed={shuffle}
                      onClick={() => setShuffle(true)}
                    >
                      Random
                    </button>
                    <button
                      type="button"
                      className={shuffle ? '' : 'active'}
                      aria-pressed={!shuffle}
                      onClick={() => setShuffle(false)}
                    >
                      Ordered
                    </button>
                  </div>
                </div>

                <div className="host-setting-line">
                  <div>
                    <strong>เฉลยเมื่อตอบผิด</strong>
                    <small>{liveMode === 'classic' ? 'โชว์ข้อที่ถูกบนจอนักเรียนตอนจบข้อ' : 'โชว์ข้อที่ถูกให้คนที่ตอบผิดเห็นทันที'}</small>
                  </div>
                  <div className="host-segmented">
                    {[true, false].map((value) => (
                      <button key={String(value)} type="button" className={showAnswer === value ? 'active' : ''} aria-pressed={showAnswer === value} onClick={() => setShowAnswer(value)}>
                        {value ? 'เปิด' : 'ปิด'}
                      </button>
                    ))}
                  </div>
                </div>

                {liveMode === 'classic' && (
                  <div className="host-setting-line">
                    <div>
                      <strong>การไปข้อถัดไป</strong>
                      <small>อัตโนมัติ: ครูยังกดข้ามหรือหยุดไว้อธิบายได้</small>
                    </div>
                    <div className="host-segmented">
                      {[false, true].map((value) => (
                        <button key={String(value)} type="button" className={autoNext === value ? 'active' : ''} aria-pressed={autoNext === value} onClick={() => setAutoNext(value)}>
                          {value ? 'ไปต่ออัตโนมัติ' : 'ครูกดเอง'}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {liveMode === 'classic' && autoNext && (
                  <div className="host-setting-line">
                    <div>
                      <strong>เว้นช่วงก่อนข้อถัดไป</strong>
                      <small>เวลาดูเฉลยและอันดับหลังจบข้อ</small>
                    </div>
                    <div className="host-segmented">
                      {NEXT_SECONDS.map((seconds) => (
                        <button key={seconds} type="button" className={nextSeconds === seconds ? 'active' : ''} aria-pressed={nextSeconds === seconds} onClick={() => setNextSeconds(seconds)}>
                          {seconds} วินาที
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </section>

              <div className="host-settings-footer">
                <Button variant="light" onClick={() => setStep('select')}><Icon name="arrow_back" /> กลับไปเลือกเกม</Button>
                <button type="button" className="host-settings-reset" onClick={resetSettings}>Reset to Defaults</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </Shell>
  )
}
