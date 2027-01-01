import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import Shell from '../components/Shell'
import Button from '../components/Button'
import { useToast } from '../components/Toast'
import { getHomeworkByJoinCode, addSubmission } from '../utils/homework'
import { getQuestionBanks } from '../utils/questionBanks'
import type { QuestionResult } from '../types'
import { addGameHistory } from '../utils/history'
import Icon from '../components/Icon'

export default function HomeworkPlay() {
  const { joinCode } = useParams()
  const navigate = useNavigate()
  const { toast } = useToast()

  const hw = joinCode ? getHomeworkByJoinCode(joinCode) : undefined
  const bank = hw ? getQuestionBanks().find((b) => b.id === hw.bankId) : undefined

  const [step, setStep] = useState<'name' | 'play' | 'done'>('name')
  const [studentName, setStudentName] = useState('')
  const [currentQ, setCurrentQ] = useState(0)
  const [results, setResults] = useState<QuestionResult[]>([])
  const [startTime, setStartTime] = useState<number | null>(null)

  if (!hw || !bank) {
    return (
      <Shell title="Join Homework">
        <div className="panel" style={{ textAlign: 'center', padding: 60, maxWidth: 480, margin: '40px auto' }}>
          <div style={{ fontSize: 56, marginBottom: 12 }}><Icon name="search" /></div>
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

  const answerQuestion = (correct: boolean, selectedAnswerId: string, selectedAnswerText: string) => {
    const q = bank.questions[currentQ]
    const next: QuestionResult[] = [...results, {
      questionId: q.id,
      questionText: q.text,
      correct,
      selectedAnswerId,
      selectedAnswerText,
    }]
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
    const endedAt = Date.now()
    const playerId = `guest_${endedAt}`
    const playerName = studentName.trim()
    addSubmission(hw!.id, {
      studentId: playerId,
      studentName: playerName,
      startedAt,
      completedAt: endedAt,
      correctCount,
      totalAnswered: finalResults.length,
      timePlayed,
      questionResults: finalResults,
    })
    addGameHistory({
      title: hw.title,
      mode: 'Homework',
      code: hw.joinCode,
      playerCount: 1,
      bankId: hw.bankId,
      bankTitle: hw.bankTitle,
      hostName: 'ครู',
      startedAt: new Date(startedAt).toISOString(),
      endedAt: new Date(endedAt).toISOString(),
      durationSeconds: timePlayed,
      players: [{
        id: playerId,
        name: playerName,
        avatar: '',
        score: correctCount,
        correctAnswers: correctCount,
        totalAnswered: finalResults.length,
      }],
      questions: bank.questions.map((question) => ({
        id: question.id,
        text: question.text,
        timeLimit: question.timeLimit,
        answers: question.answers,
      })),
      answerHistory: finalResults.map((result) => ({
        questionId: result.questionId,
        questionText: result.questionText,
        answers: [{
          playerId,
          playerName,
          selectedAnswerId: result.selectedAnswerId,
          selectedAnswerText: result.selectedAnswerText,
          correct: result.correct,
          answeredAt: new Date(endedAt).toISOString(),
        }],
      })),
    })
    setStep('done')
  }

  // ---- Step: enter name ----
  if (step === 'name') {
    return (
      <Shell title="Join Homework">
        <div className="panel" style={{ maxWidth: 480, margin: '40px auto', textAlign: 'center' }}>
          <div style={{ fontSize: 56, marginBottom: 8 }}><Icon name="edit_note" /></div>
          <h1 className="h1" style={{ marginBottom: 4 }}>{hw.title}</h1>
          <p className="muted" style={{ marginBottom: 16 }}>{bank.title}</p>
          {isExpired ? (
            <div style={{ padding: 16, background: '#ffeaea', borderRadius: 12, color: '#c0392b', fontWeight: 800 }}>
              <Icon name="alarm" /> การบ้านนี้ครบกำหนดแล้ว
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
          <div style={{ fontSize: 64, marginBottom: 8 }}><Icon name={pct >= 70 ? 'celebration' : pct >= 50 ? 'thumb_up' : 'fitness_center'} /></div>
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
              ? <><Icon name="check_circle" /> {results.filter((result) => result.correct).length}/{hw.goalValue}</>
              : <><Icon name="edit_note" /> {results.length}/{hw.goalValue}</>}
          </span>
        </div>
        <div className="panel">
          <h2 className="h2" style={{ marginTop: 0 }}>{q.text}</h2>
          {q.image && <img className="homework-question-image" src={q.image} alt="ภาพประกอบคำถาม" />}
          <div className="stack" style={{ gap: 10 }}>
            {q.answers.map((a) => (
              <button
                key={a.id}
                className="ans-chip"
                onClick={() => answerQuestion(a.correct, a.id, a.text)}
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
