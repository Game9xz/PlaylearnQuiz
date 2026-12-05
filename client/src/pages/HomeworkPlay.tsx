import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import Shell from '../components/Shell'
import Button from '../components/Button'
import { useToast } from '../components/Toast'
import { getHomeworkByJoinCode, addSubmission } from '../utils/homework'
import { MOCK_BANKS } from '../data/mockData'
import type { QuestionResult } from '../types'

export default function HomeworkPlay() {
  const { joinCode } = useParams()
  const navigate = useNavigate()
  const { toast } = useToast()

  const hw = joinCode ? getHomeworkByJoinCode(joinCode) : undefined
  const bank = hw ? MOCK_BANKS.find((b) => b.id === hw.bankId) : undefined

  const [step, setStep] = useState<'name' | 'play' | 'done'>('name')
  const [studentName, setStudentName] = useState('')
  const [currentQ, setCurrentQ] = useState(0)
  const [results, setResults] = useState<QuestionResult[]>([])
  const [startTime, setStartTime] = useState<number | null>(null)

  if (!hw || !bank) {
    return (
      <Shell title="Join Homework">
        <div className="panel" style={{ textAlign: 'center', padding: 60, maxWidth: 480, margin: '40px auto' }}>
          <div style={{ fontSize: 56, marginBottom: 12 }}>🔍</div>
          <h2 className="h2">ไม่พบการบ้าน</h2>
          <p className="muted">โค้ดเข้าร่วมไม่ถูกต้อง หรือการบ้านถูกลบแล้ว</p>
          <Button variant="primary" onClick={() => navigate('/')} style={{ marginTop: 16 }}>กลับหน้าแรก</Button>
        </div>
      </Shell>
    )
  }

  if (bank.questions.length === 0) {
    return (
      <Shell title="Join Homework">
        <div className="panel" style={{ maxWidth: 480, margin: '40px auto', textAlign: 'center' }}>
          <h2 className="h2">ชุดคำถามนี้ยังไม่มีคำถาม</h2>
          <p className="muted">กรุณาแจ้งครูให้เพิ่มคำถามก่อนเริ่มทำการบ้าน</p>
        </div>
      </Shell>
    )
  }

  const isExpired = Date.now() > hw.dueDate

  const startPlay = () => {
    if (!studentName.trim()) {
      toast('กรุณากรอกชื่อของคุณ')
      return
    }
    setStartTime(Date.now())
    setStep('play')
  }

  const answerQuestion = (correct: boolean) => {
    const q = bank.questions[currentQ]
    const next: QuestionResult[] = [...results, { questionId: q.id, questionText: q.text, correct }]
    setResults(next)

    const goalReached = hw.goalType === 'correct'
      ? next.filter((result) => result.correct).length >= hw.goalValue
      : next.length >= hw.goalValue
    if (goalReached) {
      finishPlay(next)
    } else {
      setCurrentQ((currentQ + 1) % bank.questions.length)
    }
  }

  const finishPlay = (finalResults: QuestionResult[]) => {
    const correctCount = finalResults.filter((r) => r.correct).length
    const startedAt = startTime ?? Date.now()
    const timePlayed = Math.round((Date.now() - startedAt) / 1000)
    addSubmission(hw!.id, {
      studentId: `guest_${Date.now()}`,
      studentName: studentName.trim(),
      startedAt,
      completedAt: Date.now(),
      correctCount,
      totalAnswered: finalResults.length,
      timePlayed,
      questionResults: finalResults,
    })
    setStep('done')
  }

  // ---- Step: enter name ----
  if (step === 'name') {
    return (
      <Shell title="Join Homework">
        <div className="panel" style={{ maxWidth: 480, margin: '40px auto', textAlign: 'center' }}>
          <div style={{ fontSize: 56, marginBottom: 8 }}>📝</div>
          <h1 className="h1" style={{ marginBottom: 4 }}>{hw.title}</h1>
          <p className="muted" style={{ marginBottom: 16 }}>{bank.title}</p>
          {isExpired ? (
            <div style={{ padding: 16, background: '#ffeaea', borderRadius: 12, color: '#c0392b', fontWeight: 800 }}>
              ⏰ การบ้านนี้ครบกำหนดแล้ว
            </div>
          ) : (
            <>
              <p className="muted" style={{ marginBottom: 16 }}>
                มี {bank.questions.length} ข้อ · เป้าหมาย {hw.goalValue} {hw.goalType === 'correct' ? 'ข้อที่ตอบถูก' : 'ข้อที่ตอบ'} · ครบกำหนด {new Date(hw.dueDate).toLocaleString()}
              </p>
              <input
                value={studentName}
                onChange={(e) => setStudentName(e.target.value)}
                placeholder="กรอกชื่อของคุณ"
                style={{ marginBottom: 12 }}
              />
              <Button variant="cyan" block onClick={startPlay}>เริ่มทำการบ้าน</Button>
            </>
          )}
        </div>
      </Shell>
    )
  }

  // ---- Step: done ----
  if (step === 'done') {
    const correct = results.filter((r) => r.correct).length
    const total = results.length
    const pct = total > 0 ? Math.round((correct / total) * 100) : 0
    return (
      <Shell title="เสร็จสิ้น">
        <div className="panel" style={{ maxWidth: 480, margin: '40px auto', textAlign: 'center' }}>
          <div style={{ fontSize: 64, marginBottom: 8 }}>{pct >= 70 ? '🎉' : pct >= 50 ? '👍' : '💪'}</div>
          <h1 className="h1">เสร็จสิ้น!</h1>
          <div style={{ fontSize: 48, fontWeight: 900, color: 'var(--cyan)', margin: '12px 0' }}>{correct}/{total}</div>
          <p className="muted">คำตอบถูกต้อง {pct}%</p>
          <Button variant="primary" onClick={() => navigate('/')} style={{ marginTop: 16 }}>กลับหน้าแรก</Button>
        </div>
      </Shell>
    )
  }

  // ---- Step: play ----
  const q = bank.questions[currentQ]
  return (
    <Shell title="ทำการบ้าน">
      <div style={{ maxWidth: 720, margin: '0 auto' }}>
        <div className="row-between" style={{ marginBottom: 12 }}>
          <span className="h3" style={{ margin: 0 }}>ข้อ {currentQ + 1} / {bank.questions.length}</span>
          <span className="h3" style={{ margin: 0, color: 'var(--cyan)' }}>
            {hw.goalType === 'correct'
              ? `✅ ${results.filter((result) => result.correct).length}/${hw.goalValue}`
              : `📝 ${results.length}/${hw.goalValue}`}
          </span>
        </div>
        <div className="panel">
          <h2 className="h2" style={{ marginTop: 0 }}>{q.text}</h2>
          <div className="stack" style={{ gap: 10 }}>
            {q.answers.map((a) => (
              <button
                key={a.id}
                className="ans-chip"
                onClick={() => answerQuestion(a.correct)}
                style={{ justifyContent: 'flex-start', cursor: 'pointer' }}
              >
                {a.text}
              </button>
            ))}
          </div>
        </div>
      </div>
    </Shell>
  )
}
