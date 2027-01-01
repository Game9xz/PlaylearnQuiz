import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import QRCode from 'qrcode'
import Shell from '../components/Shell'
import Button from '../components/Button'
import { confirmDanger, useToast } from '../components/Toast'
import { getHomeworkById, deleteHomework } from '../utils/homework'
import { getQuestionBanks } from '../utils/questionBanks'
import type { Homework } from '../types'
import Icon from '../components/Icon'

function formatDateTime(ts: number): string {
  const d = new Date(ts)
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  return `${months[d.getMonth()]} ${d.getDate()}, ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')} ${d.getHours() >= 12 ? 'PM' : 'AM'}`
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

export default function HomeworkResults() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { toast } = useToast()
  const [hw, setHw] = useState<Homework | null>(null)
  const [qrUrl, setQrUrl] = useState<string>('')
  const [shareOpen, setShareOpen] = useState(true)

  useEffect(() => {
    if (!id) return
    const h = getHomeworkById(id)
    if (!h) {
      toast('ไม่พบการบ้าน')
      navigate('/banks')
      return
    }
    setHw(h)
    const link = `${window.location.origin}/homework/play/${h.joinCode}`
    QRCode.toDataURL(link, { width: 220, margin: 1, color: { dark: '#000000', light: '#ffffff' } })
      .then((url) => setQrUrl(url))
      .catch(() => setQrUrl(''))
  }, [id, navigate, toast])

  useEffect(() => {
    if (!id) return
    const syncSubmissions = () => {
      const latest = getHomeworkById(id)
      if (latest) setHw(latest)
    }
    const intervalId = window.setInterval(syncSubmissions, 2000)
    window.addEventListener('storage', syncSubmissions)
    return () => {
      window.clearInterval(intervalId)
      window.removeEventListener('storage', syncSubmissions)
    }
  }, [id])

  const refresh = () => {
    if (!id) return
    const h = getHomeworkById(id)
    if (h) setHw(h)
  }

  const handleDelete = async () => {
    if (!id) return
    if (await confirmDanger('ลบการบ้านนี้?')) {
      deleteHomework(id)
      toast('ลบการบ้านแล้ว')
      navigate('/banks')
    }
  }

  const copyLink = () => {
    if (!hw) return
    const link = `${window.location.origin}/homework/play/${hw.joinCode}`
    if (!navigator.clipboard?.writeText) {
      toast('เบราว์เซอร์นี้ไม่รองรับการคัดลอกลิงก์')
      return
    }
    navigator.clipboard.writeText(link).then(
      () => toast('คัดลอกลิงก์แล้ว'),
      () => toast('ไม่สามารถคัดลอกได้'),
    )
  }

  const downloadCSV = () => {
    if (!hw) return
    const rows = [
      ['Student', 'Correct', 'Incorrect', 'Accuracy', 'Time Played', 'Completion'],
      ...hw.submissions.map((s) => {
        const incorrect = s.totalAnswered - s.correctCount
        const acc = s.totalAnswered > 0 ? `${((s.correctCount / s.totalAnswered) * 100).toFixed(1)}%` : '0%'
        const completed = s.completedAt ? 'Yes' : 'No'
        return [s.studentName, String(s.correctCount), String(incorrect), acc, formatDuration(s.timePlayed), completed]
      }),
    ]
    const csv = rows.map((r) => r.map((c) => `"${c}"`).join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${hw.title}-results.csv`
    a.click()
    URL.revokeObjectURL(url)
    toast('ดาวน์โหลด CSV แล้ว')
  }

  if (!hw) {
    return (
      <Shell title="Homework">
        <div className="panel" style={{ textAlign: 'center', padding: 60 }}>
          <div style={{ fontSize: 48 }}><Icon name="hourglass_empty" /></div>
        </div>
      </Shell>
    )
  }

  const bank = getQuestionBanks().find((b) => b.id === hw.bankId)
  const totalCorrect = hw.submissions.reduce((acc, s) => acc + s.correctCount, 0)
  const totalIncorrect = hw.submissions.reduce((acc, s) => acc + (s.totalAnswered - s.correctCount), 0)
  const totalAnswers = totalCorrect + totalIncorrect
  const totalStudents = hw.submissions.length
  const correctPct = totalAnswers > 0 ? Math.round((totalCorrect / totalAnswers) * 100) : 0

  // per-question stats
  const questionStats = (bank?.questions ?? []).map((q, i) => {
    const answers = hw.submissions.flatMap((submission) =>
      submission.questionResults.filter((result) => result.questionId === q.id),
    )
    const correct = answers.filter((result) => result.correct).length
    const incorrectPct = answers.length > 0 ? Math.round(((answers.length - correct) / answers.length) * 100) : 0
    return { index: i + 1, text: q.text, correct, total: answers.length, incorrectPct }
  })

  const circumference = 2 * Math.PI * 70
  const dashOffset = circumference - (correctPct / 100) * circumference

  const shareLink = `${window.location.origin}/homework/play/${hw.joinCode}`

  return (
    <Shell title="Homework Results">
      <div style={{ maxWidth: 1000, margin: '0 auto' }}>
        {/* Header */}
        <div className="row-between" style={{ alignItems: 'flex-start', marginBottom: 16 }}>
          <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
            <div
              style={{
                width: 56, height: 56, borderRadius: 14,
                background: 'linear-gradient(180deg,#fff5c2,#ffd93d)',
                border: '3px solid var(--line)',
                display: 'grid', placeItems: 'center', fontSize: 26,
              }}
            >
              <Icon name="description" />
            </div>
            <div>
              <h1 className="h1" style={{ margin: 0 }}>{hw.title}</h1>
              <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>
                <a
                  href="#"
                  onClick={(e) => { e.preventDefault(); navigate(`/banks/${hw.bankId}`) }}
                  style={{ color: 'var(--cyan)', textDecoration: 'none', fontWeight: 700 }}
                >
                  <Icon name="edit_note" /> View Question Set ({hw.bankTitle})
                </a>
              </div>
            </div>
          </div>
        </div>

        {/* Share Homework */}
        <div className="panel" style={{ marginBottom: 16 }}>
          <div className="row-between" onClick={() => setShareOpen((v) => !v)} style={{ cursor: 'pointer' }}>
            <span className="h3" style={{ margin: 0 }}>Share Homework</span>
            <span style={{ fontSize: 20, transform: shareOpen ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }}><Icon name="expand_more" /></span>
          </div>
          {shareOpen && (
            <div style={{ marginTop: 16, textAlign: 'center' }}>
              {qrUrl ? (
                <img
                  src={qrUrl}
                  alt="QR Code"
                  style={{ width: 200, height: 200, border: '8px solid #fff', borderRadius: 12, boxShadow: '0 4px 12px rgba(0,0,0,.1)' }}
                />
              ) : (
                <div style={{ width: 200, height: 200, background: '#eee', display: 'grid', placeItems: 'center', borderRadius: 12, margin: '0 auto' }}>
                  <Icon name="hourglass_empty" />
                </div>
              )}
              <p className="muted" style={{ fontSize: 13, marginTop: 12 }}>
                สแกน QR หรือเปิดลิงก์เพื่อเข้าทำการบ้าน
              </p>
              <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <a
                  href={shareLink}
                  target="_blank"
                  rel="noreferrer"
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: 8,
                    padding: '8px 14px', background: '#f5f7fa', border: '2px solid #e0e4e8',
                    borderRadius: 10, fontFamily: 'monospace', fontSize: 13,
                    color: '#555', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                  }}
                >
                  <Icon name="link" /> {shareLink}
                </a>
                <Button size="sm" variant="secondary" onClick={copyLink}><Icon name="content_copy" /> Copy link</Button>
              </div>
              <p className="muted" style={{ fontSize: 12, margin: '10px 0 0' }}>
                โหมดนี้บันทึกข้อมูลในเบราว์เซอร์นี้เท่านั้น ลิงก์/ผลลัพธ์ยังไม่ซิงก์ข้ามอุปกรณ์
              </p>
            </div>
          )}
        </div>

        {/* Stats */}
        <div style={{ display: 'grid', gridTemplateColumns: '240px 1fr', gap: 16, marginBottom: 16 }}>
          {/* Donut */}
          <div className="panel" style={{ display: 'grid', placeItems: 'center' }}>
            <svg width="180" height="180" viewBox="0 0 180 180">
              <circle cx="90" cy="90" r="70" fill="none" stroke="#e0e4e8" strokeWidth="22" />
              <circle
                cx="90" cy="90" r="70" fill="none" stroke="#7a8694"
                strokeWidth="22" strokeDasharray={circumference}
                strokeDashoffset={dashOffset} strokeLinecap="round"
                transform="rotate(-90 90 90)"
                style={{ transition: 'stroke-dashoffset .4s' }}
              />
              <text x="90" y="86" textAnchor="middle" fontSize="28" fontWeight="900" fill="#333">{correctPct}%</text>
              <text x="90" y="108" textAnchor="middle" fontSize="13" fontWeight="700" fill="#888">Correct</text>
            </svg>
          </div>

          {/* Stat cards */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div className="panel stat-card">
              <div className="stat-icon" style={{ background: '#ffe9c2' }}><Icon name="calendar_month" /></div>
              <div>
                <div className="stat-label">Due Date</div>
                <div className="stat-value">{formatDateTime(hw.dueDate)}</div>
              </div>
            </div>
            <div className="panel stat-card">
              <div className="stat-icon" style={{ background: '#d4f5e0' }}><Icon name="check_circle" /></div>
              <div>
                <div className="stat-label">Total Correct</div>
                <div className="stat-value">{totalCorrect}</div>
              </div>
            </div>
            <div className="panel stat-card">
              <div className="stat-icon" style={{ background: '#ffd6d6' }}><Icon name="cancel" /></div>
              <div>
                <div className="stat-label">Total Incorrect</div>
                <div className="stat-value">{totalIncorrect}</div>
              </div>
            </div>
            <div className="panel stat-card">
              <div className="stat-icon" style={{ background: '#e2d6ff' }}><Icon name="group" /></div>
              <div>
                <div className="stat-label">Total Students</div>
                <div className="stat-value">{totalStudents}</div>
              </div>
            </div>
            <div className="panel stat-card" style={{ gridColumn: '1 / -1' }}>
              <div className="stat-icon" style={{ background: '#d6eeff' }}><Icon name="help" /></div>
              <div>
                <div className="stat-label">Total Answers</div>
                <div className="stat-value">{totalAnswers}</div>
              </div>
            </div>
          </div>
        </div>

        {/* Action buttons */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, marginBottom: 24 }}>
          <Button variant="secondary" onClick={refresh}><Icon name="refresh" /> Update</Button>
          <Button variant="danger" onClick={handleDelete}><Icon name="delete" /> Delete</Button>
          <Button variant="secondary" onClick={downloadCSV}><Icon name="download" /> Download</Button>
        </div>

        {/* Leaderboard */}
        <div className="panel" style={{ marginBottom: 16 }}>
          <div className="row-between" style={{ marginBottom: 12 }}>
            <h2 className="h2" style={{ margin: 0 }}><Icon name="trophy" /> Leaderboard</h2>
            <Button size="sm" variant="primary" onClick={refresh}><Icon name="refresh" /> Refresh</Button>
          </div>
          {hw.submissions.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '32px 0', color: '#aaa' }}>No data found</div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Accuracy</th>
                    <th>Time Played</th>
                    <th>Completion</th>
                  </tr>
                </thead>
                <tbody>
                  {hw.submissions
                    .slice()
                    .sort((a, b) => b.correctCount - a.correctCount)
                    .map((s, i) => {
                      const acc = s.totalAnswered > 0 ? Math.round((s.correctCount / s.totalAnswered) * 100) : 0
                      return (
                        <tr key={s.id}>
                          <td>
                            <span style={{ fontWeight: 800, marginRight: 8 }}>#{i + 1}</span>
                            {s.studentName}
                          </td>
                          <td>{acc}%</td>
                          <td>{formatDuration(s.timePlayed)}</td>
                          <td>{s.completedAt ? <><Icon name="check_circle" /> Completed</> : <><Icon name="hourglass_empty" /> In Progress</>}</td>
                        </tr>
                      )
                    })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Questions */}
        <div className="panel">
          <h2 className="h2" style={{ marginTop: 0 }}><Icon name="help" /> Questions</h2>
          {questionStats.map((q) => {
            const qPct = q.total > 0 ? Math.round((q.correct / q.total) * 100) : 0
            const qCirc = 2 * Math.PI * 26
            const qDash = qCirc - (qPct / 100) * qCirc
            return (
              <div key={q.index} className="question-result-row">
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 13, color: '#888' }}>Question {q.index}</div>
                  <div style={{ fontWeight: 800, marginTop: 2 }}>{q.text}</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <svg width="64" height="64" viewBox="0 0 64 64">
                    <circle cx="32" cy="32" r="26" fill="none" stroke="#e0e4e8" strokeWidth="8" />
                    <circle
                      cx="32" cy="32" r="26" fill="none" stroke="#7a8694"
                      strokeWidth="8" strokeDasharray={qCirc} strokeDashoffset={qDash}
                      strokeLinecap="round" transform="rotate(-90 32 32)"
                    />
                    <text x="32" y="36" textAnchor="middle" fontSize="12" fontWeight="900" fill="#333">{q.correct}/{q.total}</text>
                  </svg>
                  <div style={{ textAlign: 'center' }}>
                    <div style={{ fontSize: 11, color: '#888' }}>Incorrect %</div>
                    <div style={{ fontWeight: 900, color: q.incorrectPct > 50 ? '#e74c3c' : '#888' }}>{q.incorrectPct}%</div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </Shell>
  )
}
