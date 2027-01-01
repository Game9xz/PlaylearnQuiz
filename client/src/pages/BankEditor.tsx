import { useState, type ChangeEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import Shell from '../components/Shell'
import Button from '../components/Button'
import ImageCropper from '../components/ImageCropper'
import { useToast } from '../components/Toast'
import { useAuth } from '../context/AuthContext'
import { getQuestionBanks, saveQuestionBank, saveServerBank, usesServerBanks } from '../utils/questionBanks'
import { validateBank } from '../api/questionSets'
import { errorMessage } from '../api/http'
import type { Question, QuestionBank, QuestionType } from '../types'
import Icon from '../components/Icon'

function makeId() {
  return Math.random().toString(36).slice(2, 10)
}

const DEFAULT_COVER = 'linear-gradient(135deg,#00d2d3,#01a3a4)'
const MAX_IMAGE_FILE_SIZE = 12 * 1024 * 1024
const MAX_COMPRESSED_IMAGE_LENGTH = 650_000

async function compressQuestionImage(file: File): Promise<string> {
  const source = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result)
      else reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'))
    }
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'))
    reader.readAsDataURL(file)
  })

  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const loadedImage = new Image()
    loadedImage.onload = () => resolve(loadedImage)
    loadedImage.onerror = () => reject(new Error('ไฟล์รูปภาพนี้เปิดไม่ได้'))
    loadedImage.src = source
  })

  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) throw new Error('เบราว์เซอร์ไม่รองรับการประมวลผลรูปภาพ')

  for (const maxSide of [1200, 900, 680]) {
    const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight))
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    for (const quality of [0.82, 0.68, 0.55]) {
      const compressed = canvas.toDataURL('image/jpeg', quality)
      if (compressed.length <= MAX_COMPRESSED_IMAGE_LENGTH) return compressed
    }
  }
  throw new Error('รูปภาพยังมีขนาดใหญ่เกินไป กรุณาเลือกภาพอื่น')
}

export default function BankEditor() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { toast } = useToast()
  const { user } = useAuth()

  const existing = id && id !== 'new' ? getQuestionBanks().find((b) => b.id === id) : null

  const [bank, setBank] = useState<QuestionBank>(
    existing ?? {
      id: makeId(),
      title: '',
      description: '',
      author: user?.name ?? 'ฉัน',
      questions: [],
      isPublic: false,
      plays: 0,
      cover: DEFAULT_COVER,
    },
  )

  const [cropSrc, setCropSrc] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const online = usesServerBanks()

  const updateBank = (patch: Partial<QuestionBank>) => setBank((current) => ({ ...current, ...patch }))

  const addQuestion = () => {
    const newQ: Question = {
      id: makeId(),
      text: '',
      timeLimit: 20,
      type: 'multiple-choice',
      answers: [
        { id: makeId(), text: '', correct: true },
        { id: makeId(), text: '', correct: false },
        { id: makeId(), text: '', correct: false },
        { id: makeId(), text: '', correct: false },
      ],
    }
    setBank((current) => ({ ...current, questions: [...current.questions, newQ] }))
  }

  const updateQuestion = (qid: string, patch: Partial<Question>) => {
    setBank((current) => ({
      ...current,
      questions: current.questions.map((question) => (question.id === qid ? { ...question, ...patch } : question)),
    }))
  }

  const setCorrect = (qid: string, aid: string) => {
    setBank((current) => ({
      ...current,
      questions: current.questions.map((question) =>
        question.id === qid
          ? { ...question, answers: question.answers.map((answer) => ({ ...answer, correct: answer.id === aid })) }
          : question,
      ),
    }))
  }

  const changeQuestionType = (qid: string, type: QuestionType) => {
    setBank((current) => ({
      ...current,
      questions: current.questions.map((question) => {
        if (question.id !== qid) return question
        if ((question.type ?? 'multiple-choice') === type) return question
        const firstText = question.answers.find((answer) => answer.text.trim())?.text ?? ''
        if (type === 'fill-blank') {
          return { ...question, type, answers: [{ id: makeId(), text: firstText, correct: true }] }
        }
        return {
          ...question,
          type,
          answers: [
            { id: makeId(), text: firstText, correct: true },
            { id: makeId(), text: '', correct: false },
            { id: makeId(), text: '', correct: false },
            { id: makeId(), text: '', correct: false },
          ],
        }
      }),
    }))
  }

  const setFillBlankAnswers = (qid: string, value: string) => {
    const lines = value.split('\n')
    setBank((current) => ({
      ...current,
      questions: current.questions.map((question) => {
        if (question.id !== qid) return question
        const previous = question.answers
        return {
          ...question,
          answers: lines.map((line, index) => ({
            id: previous[index]?.id ?? makeId(),
            text: line,
            correct: true,
          })),
        }
      }),
    }))
  }

  const removeQuestion = (qid: string) => {
    setBank((current) => ({
      ...current,
      questions: current.questions.filter((question) => question.id !== qid),
    }))
  }

  const uploadQuestionImage = async (qid: string, event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) {
      toast('กรุณาเลือกไฟล์รูปภาพเท่านั้น')
      return
    }
    if (file.size > MAX_IMAGE_FILE_SIZE) {
      toast('รูปภาพต้นฉบับต้องมีขนาดไม่เกิน 12MB')
      return
    }
    try {
      const image = await compressQuestionImage(file)
      updateQuestion(qid, { image })
      toast('เพิ่มรูปประกอบคำถามแล้ว')
    } catch (error) {
      toast(error instanceof Error ? error.message : 'ไม่สามารถเพิ่มรูปภาพได้')
    }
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

  const save = async () => {
    if (!bank.title.trim()) {
      toast('กรุณาตั้งชื่อชุดคำถาม')
      return
    }
    if (bank.questions.length === 0) {
      toast('เพิ่มคำถามอย่างน้อย 1 ข้อ')
      return
    }
    // ชุดที่ถูกถอดต้องบันทึกเป็นส่วนตัว ไม่งั้น server ปฏิเสธ
    const next = { ...bank, title: bank.title.trim(), isPublic: bank.isPublic && !bank.blocked, editedAt: Date.now() }
    if (online) {
      const problem = validateBank(next)
      if (problem) {
        toast(problem)
        return
      }
      setSaving(true)
      try {
        await saveServerBank(next, setBank)
      } catch (error) {
        toast(`บันทึกไม่ได้: ${errorMessage(error)}`)
        setSaving(false)
        return
      }
      toast('บันทึกชุดคำถามสำเร็จ!')
      navigate('/banks')
      return
    }
    try {
      saveQuestionBank(next)
    } catch (error) {
      if (error instanceof DOMException && error.name === 'QuotaExceededError') {
        toast('พื้นที่จัดเก็บเต็ม กรุณาลดขนาดหรือลบรูปภาพบางรูปก่อนบันทึก')
      } else {
        toast(error instanceof Error ? `บันทึกไม่ได้: ${error.message}` : 'ไม่สามารถบันทึกชุดคำถามได้')
      }
      return
    }
    toast('บันทึกชุดคำถามสำเร็จ!')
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
                      <Icon name="close" />
                    </button>
                  )}
                </div>
              )}
              <label className="cover-upload-btn">
                <span style={{ fontSize: 22 }}><Icon name="image" /></span>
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
              type="button"
              aria-label="สาธารณะ"
              aria-pressed={bank.isPublic && !bank.blocked}
              className={`switch ${bank.isPublic && !bank.blocked ? 'on' : ''}`}
              disabled={bank.blocked}
              onClick={() => updateBank({ isPublic: !bank.isPublic })}
            />
          </div>
          <small className="muted">
            {bank.blocked
              ? 'ชุดนี้ถูกแอดมินถอด แก้ไขได้ แต่เปิดสาธารณะหรือนำไปเล่นไม่ได้จนกว่าจะปลดล็อก'
              : 'เมื่อเปิดสาธารณะ ครูคนอื่นจะเห็นคำถามพร้อมเฉลย และคัดลอกไปใช้ได้'}
          </small>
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
            <div className={`question-image-field ${q.image ? 'has-image' : ''}`}>
              {q.image && (
                <div className="question-image-preview">
                  <img src={q.image} alt={`ภาพประกอบข้อ ${idx + 1}`} />
                  <Button size="sm" variant="danger" onClick={() => updateQuestion(q.id, { image: undefined })}>
                    ลบรูป
                  </Button>
                </div>
              )}
              <label className="question-image-upload">
                <span><Icon name="image" /> {q.image ? 'เปลี่ยนรูปประกอบ' : 'เพิ่มรูปประกอบคำถาม'}</span>
                <small>JPG, PNG หรือภาพอื่น ๆ · ไม่เกิน 12MB</small>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(event) => { void uploadQuestionImage(q.id, event) }}
                />
              </label>
            </div>
            <div className="row-between" style={{ marginBottom: 14 }}>
              <label className="h3" style={{ margin: 0 }}><Icon name="timer" /> เวลา (วินาที)</label>
              <input
                type="number"
                min={5}
                max={120}
                value={q.timeLimit}
                onChange={(e) => updateQuestion(q.id, { timeLimit: Number(e.target.value) || 20 })}
                style={{ width: 100, textAlign: 'center' }}
              />
            </div>
            <div className="row" style={{ gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
              <button
                type="button"
                className={`type-toggle ${(q.type ?? 'multiple-choice') === 'multiple-choice' ? 'active' : ''}`}
                onClick={() => changeQuestionType(q.id, 'multiple-choice')}
              >
                <Icon name="radio_button_checked" /> เลือกตอบ
              </button>
              {!online && (
                <button
                  type="button"
                  className={`type-toggle ${q.type === 'fill-blank' ? 'active' : ''}`}
                  onClick={() => changeQuestionType(q.id, 'fill-blank')}
                >
                  <Icon name="edit" /> เติมคำในช่องว่าง
                </button>
              )}
            </div>
            {q.type === 'fill-blank' ? (
              <div className="stack">
                <label className="h3" style={{ margin: 0 }}>คำตอบที่ถูก (บรรทัดละ 1 คำตอบ)</label>
                <textarea
                  value={q.answers.map((a) => a.text).join('\n')}
                  onChange={(e) => setFillBlankAnswers(q.id, e.target.value)}
                  placeholder={'color\ncolour'}
                  style={{ minHeight: 90, resize: 'vertical' }}
                />
                <small className="muted">ตรวจแบบไม่สนตัวพิมพ์เล็ก-ใหญ่ และตัดช่องว่างหัวท้ายให้อัตโนมัติ · ใส่ได้หลายคำตอบ</small>
              </div>
            ) : (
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
                    {a.correct && <span style={{ fontSize: 12, color: 'var(--green-deep)' }}><Icon name="check" /> ถูก</span>}
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}

        <div className="row" style={{ gap: 12, justifyContent: 'flex-end' }}>
          <Button variant="light" onClick={() => navigate('/banks')}>ยกเลิก</Button>
          <Button variant="primary" onClick={() => { void save() }} disabled={saving}><Icon name="save" /> {saving ? 'กำลังบันทึก...' : 'บันทึก'}</Button>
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
