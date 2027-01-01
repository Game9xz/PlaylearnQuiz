import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import QRCode from 'qrcode'
import Shell from '../components/Shell'
import Button from '../components/Button'
import Icon from '../components/Icon'
import { confirmDanger, useToast } from '../components/Toast'
import { deleteHomework, downloadHomeworkExcel, getHomeworkReport, homeworkLink, type HomeworkReport } from '../api/homework'
import { errorMessage } from '../api/http'

const formatDate = (value: string) => new Date(value).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })
const formatDuration = (seconds: number | null) =>
  seconds === null ? '—' : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0)

export default function HomeworkResults() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const { toast } = useToast()
  const [report, setReport] = useState<HomeworkReport | null>(null)
  const [error, setError] = useState('')
  const [qr, setQr] = useState('')
  const code = report?.homework.code

  const refresh = useCallback(() => {
    getHomeworkReport(id)
      .then((data) => { setReport(data); setError('') })
      .catch((problem) => setError(errorMessage(problem)))
  }, [id])

  // นักเรียนทำอยู่ ผลจึงขยับเอง
  useEffect(() => {
    refresh()
    const timer = window.setInterval(refresh, 10000)
    return () => window.clearInterval(timer)
  }, [refresh])

  useEffect(() => {
    if (!code) return
    QRCode.toDataURL(homeworkLink(code), { width: 220, margin: 1 }).then(setQr).catch(() => setQr(''))
  }, [code])

  if (!report) {
    return (
      <Shell title="ผลการบ้าน">
        <div className="panel" style={{ textAlign: 'center', padding: 60 }}>
          <p>{error || 'กำลังโหลด...'}</p>
          <Button variant="light" onClick={() => navigate('/assignments')}>กลับไป Homework</Button>
        </div>
      </Shell>
    )
  }

  const { homework, players, questions } = report
  const total = questions.length
  const closed = new Date(homework.due_at).getTime() <= Date.now()
  const link = homeworkLink(homework.code)

  const copy = () => {
    if (!navigator.clipboard?.writeText) return toast('เบราว์เซอร์นี้ไม่รองรับการคัดลอกลิงก์')
    navigator.clipboard.writeText(link).then(() => toast('คัดลอกลิงก์แล้ว'), () => toast('ไม่สามารถคัดลอกได้'))
  }

  const download = () => {
    downloadHomeworkExcel(id, homework.code).catch((problem) => toast(errorMessage(problem), 'error'))
  }

  const remove = async () => {
    if (!(await confirmDanger('ลบการบ้านนี้ถาวร? ผลของนักเรียนจะหายด้วย'))) return
    try {
      await deleteHomework(id)
      navigate('/assignments', { replace: true })
    } catch (problem) {
      toast(errorMessage(problem), 'error')
    }
  }

  return (
    <Shell title="ผลการบ้าน">
      <div style={{ maxWidth: 1000, margin: '0 auto' }}>
        <Link className="hy-back" to="/assignments"><Icon name="arrow_back" /> กลับไป Homework</Link>
        <h1 className="h1" style={{ margin: '8px 0 2px' }}>{homework.title}</h1>
        <p className="muted" style={{ marginTop: 0 }}>
          {homework.set_title ?? 'ชุดคำถามถูกลบแล้ว'} · {total} ข้อ · {closed ? 'หมดเขตแล้ว' : 'หมดเขต'} {formatDate(homework.due_at)}
        </p>

        <div className="panel" style={{ marginBottom: 16, textAlign: 'center' }}>
          {!closed && qr && <img src={qr} alt="QR สำหรับเข้าทำการบ้าน" style={{ width: 200, height: 200 }} />}
          <p className="h2" style={{ margin: '4px 0', letterSpacing: 4 }}>{homework.code}</p>
          <p className="muted" style={{ overflowWrap: 'anywhere' }}><Icon name="link" /> {link}</p>
          <div style={{ display: 'flex', justifyContent: 'center', gap: 8, flexWrap: 'wrap' }}>
            <Button size="sm" variant="secondary" onClick={copy}><Icon name="content_copy" /> คัดลอกลิงก์</Button>
            <Button size="sm" variant="secondary" onClick={download}><Icon name="download" /> ดาวน์โหลด Excel</Button>
            <Button size="sm" variant="danger" onClick={() => { void remove() }}><Icon name="delete" /> ลบ</Button>
          </div>
        </div>

        <div className="panel hy-card">
          <div className="row-between">
            <h2 className="h2"><Icon name="group" /> นักเรียน {players.length} คน</h2>
            <Button size="sm" variant="light" onClick={refresh}><Icon name="refresh" /> อัปเดต</Button>
          </div>
          {players.length === 0 ? (
            <p className="muted" style={{ textAlign: 'center' }}>ยังไม่มีนักเรียนเข้าทำ</p>
          ) : (
            <table className="hy-table">
              <thead>
                <tr><th>ชื่อ</th><th>ตอบถูก</th><th>เวลาที่ใช้</th><th>จำนวนรอบ</th><th>สถานะ</th></tr>
              </thead>
              <tbody>
                {players.map((player) => (
                  <tr key={player.name}>
                    <td>{player.name}</td>
                    <td>{player.correct}/{total} ({percent(player.correct, total)}%)</td>
                    <td>{formatDuration(player.duration_seconds)}</td>
                    <td>{player.attempts}</td>
                    <td>
                      {player.finished
                        ? <><Icon name="check_circle" /> ส่งแล้ว</>
                        : <><Icon name="hourglass_empty" /> {closed ? 'ทำไม่จบ' : 'กำลังทำ'}</>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="panel">
          <h2 className="h2" style={{ marginTop: 0 }}><Icon name="help" /> ผลรายข้อ</h2>
          {questions.map((question, index) => (
            <div key={index} className="question-result-row">
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="muted" style={{ fontSize: 13 }}>ข้อ {index + 1} · เฉลย: {question.correct_text}</div>
                <div style={{ fontWeight: 800, overflowWrap: 'anywhere' }}>{question.question_text}</div>
              </div>
              <div style={{ textAlign: 'right', fontWeight: 900 }}>
                ถูก {question.correct}/{question.answered}
                <div className="muted" style={{ fontSize: 12 }}>ผิด {percent(question.answered - question.correct, question.answered)}%</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </Shell>
  )
}
