import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import Shell from '../components/Shell'
import Button from '../components/Button'
import { useToast } from '../components/Toast'
import { useAuth } from '../context/AuthContext'
import { getQuestionBanks } from '../utils/questionBanks'
import { createHomework } from '../utils/homework'
import type { GoalType } from '../types'
import Icon from '../components/Icon'

function toDatetimeLocal(ts: number): string {
  const d = new Date(ts)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export default function AssignHomework() {
  const { bankId } = useParams()
  const navigate = useNavigate()
  const { toast } = useToast()
  const { user } = useAuth()

  const bank = getQuestionBanks().find((b) => b.id === bankId)

  const [dueDate, setDueDate] = useState<string>(toDatetimeLocal(Date.now() + 24 * 60 * 60 * 1000))
  const [title, setTitle] = useState<string>(bank ? `${bank.title} HW` : 'Homework')
  const [goalType, setGoalType] = useState<GoalType>('correct')
  const [goalValue, setGoalValue] = useState<number>(10)
  const [allowStudentAccounts, setAllowStudentAccounts] = useState(true)
  const [allowAllGameModes, setAllowAllGameModes] = useState(true)

  if (!bank || bank.blocked) {
    return (
      <Shell title="Assign Homework">
        <div className="panel" style={{ textAlign: 'center', padding: 60 }}>
          <div style={{ fontSize: 48, marginBottom: 12 }}><Icon name="help" /></div>
          <p className="muted">{bank ? 'ชุดคำถามนี้ถูกแอดมินถอด ใช้สั่งการบ้านไม่ได้' : 'ไม่พบชุดคำถาม'}</p>
          <Button variant="primary" onClick={() => navigate('/banks')}>กลับไป My Sets</Button>
        </div>
      </Shell>
    )
  }

  const handleAssign = () => {
    const dueTs = new Date(dueDate).getTime()
    if (!Number.isFinite(dueTs) || dueTs <= Date.now()) {
      toast('กรุณาเลือกวันครบกำหนด')
      return
    }
    if (!title.trim()) {
      toast('กรุณาตั้งชื่อการบ้าน')
      return
    }
    if (!Number.isInteger(goalValue) || goalValue <= 0) {
      toast('กรุณากำหนดเป้าหมายมากกว่า 0')
      return
    }
    if (bank.questions.length === 0) {
      toast('ชุดคำถามนี้ยังไม่มีคำถาม กรุณาเพิ่มคำถามก่อน')
      return
    }
    const hw = createHomework({
      bankId: bank.id,
      bankTitle: bank.title,
      bankCover: bank.cover,
      bankQuestionCount: bank.questions.length,
      title: title.trim(),
      dueDate: dueTs,
      goalType,
      goalValue,
      allowStudentAccounts,
      allowAllGameModes,
      createdBy: user?.name ?? 'Teacher',
    })
    toast('สร้างการบ้านสำเร็จ!')
    navigate(`/homework/${hw.id}`)
  }

  return (
    <Shell title="Assign Homework">
      <div style={{ maxWidth: 820, margin: '0 auto' }}>
        <h1 className="h1" style={{ marginBottom: 20 }}>Assign Homework</h1>

        {/* Bank preview */}
        <div className="panel" style={{ display: 'flex', gap: 16, alignItems: 'center', marginBottom: 24 }}>
          <div
            className="assign-bank-cover"
            style={{ backgroundImage: bank.cover }}
          />
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 className="h2" style={{ margin: 0 }}>{bank.title}</h2>
            <div className="muted" style={{ fontSize: 14, marginTop: 4 }}>
              <Icon name="play_arrow" /> {bank.plays.toLocaleString()} &nbsp; <Icon name="star" /> 0 &nbsp; <Icon name="person" /> {bank.author}
            </div>
            <div style={{ marginTop: 8 }}>
              <span className="chip">{bank.questions.length} Questions</span>
            </div>
          </div>
        </div>

        {/* Settings */}
        <div className="panel">
          <h2 className="h2" style={{ marginTop: 0 }}>Homework Settings</h2>
          <p className="muted" style={{ marginTop: -6, marginBottom: 24 }}>
            Assigning Homework allows students to complete a game on their own time. You'll be given a link and QR code
            that is valid for the time specified below. When students use this link, they'll be able to play the game
            and answer questions. Then, you'll get live updates on their progress and performance.
          </p>

          <div className="stack" style={{ gap: 24 }}>
            {/* Due Date */}
            <div>
              <label className="h3">Due Date</label>
              <div className="muted" style={{ fontSize: 13, marginBottom: 6 }}>
                Schedule for up to 14 days (or up to 365 days for Plus users)
              </div>
              <input
                type="datetime-local"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                style={{ maxWidth: 320 }}
              />
            </div>

            {/* Homework Title */}
            <div>
              <label className="h3">Homework Title</label>
              <div className="muted" style={{ fontSize: 13, marginBottom: 6 }}>
                This will be the displayed name of the assignment
              </div>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Homework title"
              />
            </div>

            {/* Homework Goal */}
            <div>
              <label className="h3">Homework Goal</label>
              <div className="goal-toggle">
                <button
                  className={`goal-toggle-btn ${goalType === 'correct' ? 'active' : ''}`}
                  onClick={() => setGoalType('correct')}
                >
                  Correct Answers
                </button>
                <button
                  className={`goal-toggle-btn ${goalType === 'questions' ? 'active' : ''}`}
                  onClick={() => setGoalType('questions')}
                >
                  Questions
                </button>
              </div>
              <div className="muted" style={{ fontSize: 13, marginTop: 8, marginBottom: 6 }}>
                {goalType === 'correct'
                  ? 'Students must correctly answer this number of questions to complete the assignment'
                  : 'Students must answer this number of questions to complete the assignment'}
              </div>
              <input
                type="number"
                min={1}
                value={goalValue}
                onChange={(e) => setGoalValue(Math.max(1, Number(e.target.value) || 1))}
                style={{ width: 140 }}
              />
            </div>

            {/* Allow Student Accounts */}
            <div className="row-between">
              <div>
                <div className="h3">Allow Student Accounts</div>
                <div className="muted" style={{ fontSize: 13 }}>
                  Disabling this option will hide account creation options from students (enabled is recommended)
                </div>
              </div>
              <button
                className={`switch ${allowStudentAccounts ? 'on' : ''}`}
                onClick={() => setAllowStudentAccounts((v) => !v)}
                aria-label="toggle allow student accounts"
              />
            </div>

            {/* Allow All Game Modes */}
            <div className="row-between">
              <div>
                <div className="h3">Allow All Game Modes</div>
                <div className="muted" style={{ fontSize: 13 }}>
                  Students will be able to play any homework game mode when enabled
                </div>
              </div>
              <button
                className={`switch ${allowAllGameModes ? 'on' : ''}`}
                onClick={() => setAllowAllGameModes((v) => !v)}
                aria-label="toggle allow all game modes"
              />
            </div>
          </div>

          <div style={{ marginTop: 28 }}>
            <Button variant="cyan" onClick={handleAssign}>
              Assign Now
            </Button>
          </div>
        </div>
      </div>
    </Shell>
  )
}
