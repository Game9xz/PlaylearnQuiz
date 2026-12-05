import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import Shell from '../components/Shell'
import Button from '../components/Button'
import ImageCropper from '../components/ImageCropper'
import { useToast } from '../components/Toast'
import { MOCK_BANKS } from '../data/mockData'
import type { Question, QuestionBank } from '../types'

function makeId() {
  return Math.random().toString(36).slice(2, 10)
}

const DEFAULT_COVER = 'linear-gradient(135deg,#00d2d3,#01a3a4)'

export default function BankEditor() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { toast } = useToast()

  const existing = id && id !== 'new' ? MOCK_BANKS.find((b) => b.id === id) : null

  const [bank, setBank] = useState<QuestionBank>(
    existing ?? {
      id: 'new',
      title: '',
      description: '',
      author: 'ฉัน',
      questions: [],
      isPublic: true,
      plays: 0,
      cover: DEFAULT_COVER,
    },
  )

  const [cropSrc, setCropSrc] = useState<string | null>(null)

  const updateBank = (patch: Partial<QuestionBank>) => setBank((b) => ({ ...b, ...patch }))

  const addQuestion = () => {
    const newQ: Question = {
      id: makeId(),
      text: '',
      timeLimit: 20,
      answers: [
        { id: makeId(), text: '', correct: true },
        { id: makeId(), text: '', correct: false },
        { id: makeId(), text: '', correct: false },
        { id: makeId(), text: '', correct: false },
      ],
    }
    updateBank({ questions: [...bank.questions, newQ] })
  }

  const updateQuestion = (qid: string, patch: Partial<Question>) => {
    updateBank({
      questions: bank.questions.map((q) => (q.id === qid ? { ...q, ...patch } : q)),
    })
  }

  const setCorrect = (qid: string, aid: string) => {
    updateBank({
      questions: bank.questions.map((q) =>
        q.id === qid
          ? { ...q, answers: q.answers.map((a) => ({ ...a, correct: a.id === aid })) }
          : q,
      ),
    })
  }

  const removeQuestion = (qid: string) => {
    updateBank({ questions: bank.questions.filter((q) => q.id !== qid) })
  }

  const handleCoverUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/')) {
      toast('กรุณาเลือกไฟล์รูปภาพเท่านั้น')
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      toast('รูปภาพขนาดไม่เกิน 5MB')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      setCropSrc(reader.result as string)
    }
    reader.readAsDataURL(file)
    e.target.value = ''
  }

  const confirmCoverCrop = (croppedDataUrl: string) => {
    updateBank({ cover: `url("${croppedDataUrl}")` })
    setCropSrc(null)
    toast('ตัดรูปและเพิ่มหน้าปกสำเร็จ')
  }

  const cancelCoverCrop = () => setCropSrc(null)

  const removeCover = () => {
    updateBank({ cover: DEFAULT_COVER })
  }

  const save = () => {
    if (!bank.title.trim()) {
      toast('กรุณาตั้งชื่อชุดคำถาม')
      return
    }
    if (bank.questions.length === 0) {
      toast('เพิ่มคำถามอย่างน้อย 1 ข้อ')
      return
    }
    toast('บันทึกชุดคำถามสำเร็จ! ✅')
    navigate('/banks')
  }

  const isImageCover = bank.cover?.startsWith('url(')

  return (
    <Shell title="แก้ไขชุดคำถาม">
      <div className="panel" style={{ maxWidth: 900, margin: '0 auto' }}>
        <div className="stack">
          <div>
            <label className="h3">รูปหน้าปก</label>
            <div className="cover-upload-section">
              {bank.cover && (
                <div className="cover-preview" style={{ backgroundImage: bank.cover }}>
                  {isImageCover ? null : (
                    <span className="cover-default-label">หน้าปก</span>
                  )}
                  {bank.cover && (
                    <button
                      className="cover-remove-btn"
                      onClick={removeCover}
                      title="ลบรูปหน้าปก"
                    >
                      ✕
                    </button>
                  )}
                </div>
              )}
              <label className="cover-upload-btn">
                <span style={{ fontSize: 22 }}>🖼️</span>
                <span>{isImageCover ? 'เปลี่ยนรูป' : 'เพิ่มรูปหน้าปก'}</span>
                <span style={{ fontSize: 11, opacity: 0.7 }}>(jpg, png สูงสุด 5MB)</span>
                <input
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={handleCoverUpload}
                />
              </label>
            </div>
          </div>
          <div>
            <label className="h3">ชื่อชุดคำถาม</label>
            <input
              value={bank.title}
              onChange={(e) => updateBank({ title: e.target.value })}
              placeholder="เช่น ความรู้ทั่วไปชั้นประถม"
            />
          </div>
          <div>
            <label className="h3">คำอธิบาย</label>
            <textarea
              value={bank.description}
              onChange={(e) => updateBank({ description: e.target.value })}
              placeholder="อธิบายเนื้อหาของชุดคำถาม"
              style={{ minHeight: 80, resize: 'vertical' }}
            />
          </div>
          <div className="row-between">
            <span className="h3" style={{ margin: 0 }}>สาธารณะ (Public)</span>
            <button
              className={`switch ${bank.isPublic ? 'on' : ''}`}
              onClick={() => updateBank({ isPublic: !bank.isPublic })}
            />
          </div>
        </div>
      </div>

      <div style={{ maxWidth: 900, margin: '24px auto 0' }}>
        <div className="row-between" style={{ marginBottom: 16 }}>
          <h2 className="h2" style={{ margin: 0 }}>คำถาม ({bank.questions.length})</h2>
          <Button variant="secondary" onClick={addQuestion}>+ เพิ่มคำถาม</Button>
        </div>

        {bank.questions.map((q, idx) => (
          <div key={q.id} className="panel" style={{ marginBottom: 16 }}>
            <div className="row-between" style={{ marginBottom: 14 }}>
              <span style={{
                display: 'inline-grid', placeItems: 'center', width: 40, height: 40,
                borderRadius: 14, background: 'linear-gradient(180deg,var(--yellow),var(--yellow-deep))',
                border: '3px solid var(--line)', fontWeight: 900,
              }}>
                {idx + 1}
              </span>
              <Button size="sm" variant="danger" onClick={() => removeQuestion(q.id)}>ลบ</Button>
            </div>
            <input
              value={q.text}
              onChange={(e) => updateQuestion(q.id, { text: e.target.value })}
              placeholder="พิมพ์คำถาม..."
              style={{ marginBottom: 14 }}
            />
            <div className="row-between" style={{ marginBottom: 14 }}>
              <label className="h3" style={{ margin: 0 }}>⏱️ เวลา (วินาที)</label>
              <input
                type="number"
                min={5}
                max={120}
                value={q.timeLimit}
                onChange={(e) => updateQuestion(q.id, { timeLimit: Number(e.target.value) || 20 })}
                style={{ width: 100, textAlign: 'center' }}
              />
            </div>
            <div className="stack">
              {q.answers.map((a) => (
                <div key={a.id} className={`ans-chip ${a.correct ? 'correct' : ''}`}>
                  <button className="opt-dot" onClick={() => setCorrect(q.id, a.id)} />
                  <input
                    value={a.text}
                    onChange={(e) =>
                      updateQuestion(q.id, {
                        answers: q.answers.map((x) => (x.id === a.id ? { ...x, text: e.target.value } : x)),
                      })
                    }
                    placeholder="ตัวเลือก..."
                    style={{ border: 'none', background: 'transparent', padding: 0, minHeight: 0 }}
                  />
                  {a.correct && <span style={{ fontSize: 12, color: 'var(--green-deep)' }}>✓ ถูก</span>}
                </div>
              ))}
            </div>
          </div>
        ))}

        <div className="row" style={{ gap: 12, justifyContent: 'flex-end' }}>
          <Button variant="light" onClick={() => navigate('/banks')}>ยกเลิก</Button>
          <Button variant="primary" onClick={save}>💾 บันทึก</Button>
        </div>
      </div>
      {cropSrc && (
        <ImageCropper
          src={cropSrc}
          onConfirm={confirmCoverCrop}
          onCancel={cancelCoverCrop}
        />
      )}
    </Shell>
  )
}
