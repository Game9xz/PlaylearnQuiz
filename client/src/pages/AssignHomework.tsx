import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import Shell from '../components/Shell'
import Button from '../components/Button'
import Icon from '../components/Icon'
import { useToast } from '../components/Toast'
import { createHomework } from '../api/homework'
import { errorMessage } from '../api/http'
import { getQuestionBanks, usesServerBanks } from '../utils/questionBanks'

function toDatetimeLocal(ts: number): string {
  const d = new Date(ts)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export default function AssignHomework() {
  const { bankId } = useParams()
  const navigate = useNavigate()
  const { toast } = useToast()

  const bank = getQuestionBanks().find((b) => b.id === bankId)

  const [dueDate, setDueDate] = useState(() => toDatetimeLocal(Date.now() + 24 * 60 * 60 * 1000))
  const [title, setTitle] = useState(bank ? `การบ้าน ${bank.title}`.slice(0, 100) : '')
  const [allowRetake, setAllowRetake] = useState(false)
  const [showAnswer, setShowAnswer] = useState(true)
  const [busy, setBusy] = useState(false)

  const problem = !usesServerBanks()
    ? 'การสั่งการบ้านใช้ได้เฉพาะบัญชีครู'
    : !bank
      ? 'ไม่พบชุดคำถาม'
      : bank.blocked
        ? 'ชุดคำถามนี้ถูกแอดมินถอด ใช้สั่งการบ้านไม่ได้'
        : ''

  if (!bank || problem) {
    return (
      <Shell title="สั่งการบ้าน">
        <div className="panel" style={{ textAlign: 'center', padding: 60 }}>
          <div style={{ fontSize: 48, marginBottom: 12 }}><Icon name="help" /></div>
          <p className="muted">{problem}</p>
          <Button variant="primary" onClick={() => navigate('/banks')}>กลับไป My Sets</Button>
        </div>
      </Shell>
    )
  }

  const assign = async () => {
    const due = new Date(dueDate)
    if (!(due.getTime() > Date.now())) return toast('กรุณาเลือกวันครบกำหนด')
    if (!title.trim()) return toast('กรุณาตั้งชื่อการบ้าน')
    if (bank.questions.length === 0) return toast('ชุดคำถามนี้ยังไม่มีคำถาม กรุณาเพิ่มคำถามก่อน')

    setBusy(true)
    try {
      const homework = await createHomework({
        set_id: bank.id,
        title: title.trim(),
        due_at: due.toISOString(),
        allow_retake: allowRetake,
        show_answer: showAnswer,
      })
      toast('สร้างการบ้านสำเร็จ!')
      navigate(`/homework/${homework.homework_id}`)
    } catch (error) {
      toast(errorMessage(error), 'error')
      setBusy(false)
    }
  }

  const toggle = (label: string, hint: string, value: boolean, change: (next: boolean) => void) => (
    <div className="row-between">
      <div>
        <div className="h3">{label}</div>
        <div className="muted" style={{ fontSize: 13 }}>{hint}</div>
      </div>
      <button type="button" className={`switch ${value ? 'on' : ''}`} onClick={() => change(!value)} aria-label={label} aria-pressed={value} />
    </div>
  )

  return (
    <Shell title="สั่งการบ้าน">
      <div style={{ maxWidth: 820, margin: '0 auto' }}>
        <div className="panel" style={{ display: 'flex', gap: 16, alignItems: 'center', marginBottom: 16 }}>
          <div className="assign-bank-cover" style={{ backgroundImage: bank.cover }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 className="h2" style={{ margin: 0 }}>{bank.title}</h2>
            <div className="muted" style={{ fontSize: 14, marginTop: 4 }}><Icon name="help" /> {bank.questions.length} ข้อ</div>
          </div>
        </div>

        <div className="panel">
          <div className="stack" style={{ gap: 24 }}>
            <div>
              <label className="h3" htmlFor="hw-title" style={{ display: 'block' }}>ชื่อการบ้าน</label>
              <input id="hw-title" value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} />
            </div>
            <div>
              <label className="h3" htmlFor="hw-due" style={{ display: 'block' }}>หมดเขตส่ง</label>
              <input id="hw-due" type="datetime-local" value={dueDate} onChange={(e) => setDueDate(e.target.value)} style={{ maxWidth: 320 }} />
            </div>
            {toggle('ให้ทำซ้ำได้', 'นักเรียนทำใหม่ได้จนถึงหมดเขต ระบบเก็บคะแนนรอบที่ดีที่สุด', allowRetake, setAllowRetake)}
            {toggle('เฉลยเมื่อตอบผิด', 'แสดงข้อที่ถูกทันทีหลังนักเรียนตอบผิด', showAnswer, setShowAnswer)}
          </div>
          <div style={{ marginTop: 28 }}>
            <Button variant="cyan" disabled={busy} onClick={() => { void assign() }}>สั่งการบ้าน</Button>
          </div>
        </div>
      </div>
    </Shell>
  )
}
