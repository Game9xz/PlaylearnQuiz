import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import Button from '../components/Button'
import Icon from '../components/Icon'
import QuestionPage from '../live/QuestionPage'
import { useCountdown } from '../live/LiveStage'
import {
  answerHomework,
  getHomeworkInfo,
  getHomeworkQuestion,
  startHomework,
  type HomeworkInfo,
  type HomeworkQuestion,
  type HomeworkState,
} from '../api/homework'
import { ApiError, errorMessage } from '../api/http'

interface Current {
  question: HomeworkQuestion
  index: number
  remainingMs: number
  receivedAt: number
}

interface Result {
  selected: string | null
  correct: boolean
  timedOut: boolean
  /** เวลาที่เหลือตอนตอบ (วินาที) ค้างไว้ระหว่างโชว์ผล */
  left: number
  key?: string
}

/** หน้าทำการบ้านของนักเรียน ไม่ต้อง login เครื่องจำ token ไว้จึงกลับมาทำต่อได้ */
export default function HomeworkPlay() {
  const { joinCode = '' } = useParams()
  const code = joinCode.toUpperCase()
  const storageKey = `playlearn_hw_${code}`
  const navigate = useNavigate()

  const [info, setInfo] = useState<HomeworkInfo | null>(null)
  const [state, setState] = useState<HomeworkState | null>(null)
  const [current, setCurrent] = useState<Current | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const token = useRef(localStorage.getItem(storageKey) ?? '')
  const sending = useRef(false)
  const timeLeft = useCountdown(current?.remainingMs ?? 0, current)

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const found = await getHomeworkInfo(code)
        const saved = token.current
          ? await startHomework(code, { token: token.current }).catch((problem) => {
              // การบ้านรู้จักเครื่องนี้ไม่ได้แล้ว และปิดรับแล้ว ก็แค่โชว์หน้าแรก
              if (problem instanceof ApiError && problem.status < 500) return null
              throw problem
            })
          : null
        if (!alive) return
        if (saved) {
          token.current = saved.token
          setState(saved.state)
        }
        setInfo(found)
      } catch (problem) {
        if (alive) setError(errorMessage(problem))
      }
    })()
    return () => { alive = false }
  }, [code])

  const load = useCallback(async () => {
    try {
      const data = await getHomeworkQuestion(code, token.current)
      setError('')
      setResult(null)
      setState(data.state)
      setCurrent(data.question ? { question: data.question, index: data.state.index, remainingMs: data.remaining_ms!, receivedAt: Date.now() } : null)
    } catch (problem) {
      setError(errorMessage(problem))
    }
  }, [code])

  const submit = useCallback(async (selected: string | null) => {
    if (!current || sending.current) return
    sending.current = true
    const left = Math.max(0, Math.ceil((current.remainingMs - (Date.now() - current.receivedAt)) / 1000))
    try {
      const data = await answerHomework(code, token.current, current.index, selected)
      setError('')
      setState(data.state)
      setResult({ selected, correct: data.correct, timedOut: data.timed_out, key: data.correct_option_key, left })
    } catch (problem) {
      // ข้อนี้ถูกบันทึกไปแล้ว หรือหมดเขต ให้ถามสถานะใหม่จาก server
      if (problem instanceof ApiError && problem.status === 409) await load()
      else setError(errorMessage(problem))
    } finally {
      sending.current = false
    }
  }, [code, current, load])

  // หมดเวลาแล้วยังไม่ตอบ
  useEffect(() => {
    if (!current || result) return
    const timer = window.setTimeout(() => { void submit(null) }, current.remainingMs + 200)
    return () => window.clearTimeout(timer)
  }, [current, result, submit])

  // โชว์ผลของข้อสักครู่แล้วไปข้อถัดไป
  useEffect(() => {
    if (!result) return
    const timer = window.setTimeout(() => {
      if (state?.done) setCurrent(null)
      else void load()
    }, result.key ? 3000 : 1500)
    return () => window.clearTimeout(timer)
  }, [result, state, load])

  const begin = async (retake = false) => {
    if (!token.current && !name.trim()) return setError('กรุณากรอกชื่อของคุณ')
    setBusy(true)
    try {
      const data = await startHomework(code, token.current ? { token: token.current, retake } : { name: name.trim() })
      token.current = data.token
      localStorage.setItem(storageKey, data.token)
      setState(data.state)
      await load()
    } catch (problem) {
      setError(errorMessage(problem))
    } finally {
      setBusy(false)
    }
  }

  const frame = (children: React.ReactNode) => (
    <main className="live-play" style={{ maxWidth: 1100, margin: '0 auto', padding: 20 }}>{children}</main>
  )
  const card = (children: React.ReactNode) =>
    frame(<div className="panel" style={{ maxWidth: 480, margin: '40px auto', textAlign: 'center' }}>{children}</div>)

  if (!info) {
    return card(
      <>
        <h2 className="h2">{error || 'กำลังโหลด...'}</h2>
        {error && <Button variant="primary" onClick={() => navigate('/')}>กลับหน้าแรก</Button>}
      </>,
    )
  }

  if (current && state) {
    return frame(
      <>
        <div className="row-between" style={{ marginBottom: 12 }}>
          <strong>{state.name} · {info.title}</strong>
        </div>
        {error && (
          <div className="panel" style={{ textAlign: 'center', marginBottom: 12 }}>
            <p>{error}</p>
            <Button variant="light" onClick={() => { void load() }}>ลองใหม่</Button>
          </div>
        )}
        <QuestionPage
          question={current.question}
          timeLeft={result ? result.left : timeLeft}
          status={<><Icon name="star" /> {state.score}</>}
          chips={[`ข้อ ${current.index + 1}/${state.total}`]}
          selected={result?.selected ?? undefined}
          correct={result?.key}
          feedback={result && {
            correct: result.correct,
            text: result.correct ? 'ถูกต้อง!' : result.timedOut ? 'หมดเวลา' : 'ยังไม่ถูก',
          }}
          onAnswer={result ? undefined : (key) => { void submit(key) }}
        />
      </>,
    )
  }

  if (state?.done) {
    return card(
      <>
        <div style={{ fontSize: 56 }}><Icon name="celebration" /></div>
        <h1 className="h1">{state.closed && state.index < state.total ? 'หมดเขตแล้ว' : 'ส่งการบ้านแล้ว'}</h1>
        <p className="muted">{state.name} · {info.title}</p>
        <div style={{ fontSize: 48, fontWeight: 900, color: 'var(--cyan)' }}>{state.score}/{state.total}</div>
        <p className="muted">ตอบถูก{state.best > state.score ? ` · คะแนนดีที่สุด ${state.best}/${state.total}` : ''}</p>
        {error && <p>{error}</p>}
        {state.can_retake && <Button variant="cyan" block disabled={busy} onClick={() => { void begin(true) }}>ทำอีกครั้ง</Button>}
      </>,
    )
  }

  return card(
    <>
      <div style={{ fontSize: 56 }}><Icon name="edit_note" /></div>
      <h1 className="h1" style={{ overflowWrap: 'anywhere' }}>{info.title}</h1>
      {info.closed ? (
        <p className="h3"><Icon name="alarm" /> การบ้านนี้หมดเขตแล้ว</p>
      ) : (
        <>
          <p className="muted">
            {info.total} ข้อ · จับเวลาทีละข้อ · หมดเขต {new Date(info.due_at).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })}
          </p>
          {!state && (
            <input
              value={name}
              maxLength={30}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') void begin() }}
              placeholder="กรอกชื่อของคุณ"
              style={{ marginBottom: 12 }}
            />
          )}
          {error && <p>{error}</p>}
          <Button variant="cyan" block disabled={busy} onClick={() => { void begin() }}>
            {state ? `ทำต่อ (ข้อ ${state.index + 1}/${state.total})` : 'เริ่มทำการบ้าน'}
          </Button>
        </>
      )}
    </>,
  )
}
