import { useCallback, useState } from 'react'
import Button from '../components/Button'
import { useToast } from '../components/Toast'
import { useAuth } from '../context/AuthContext'
import { errorMessage } from '../api/http'
import { copySet, previewSet, type PreviewQuestion } from '../api/library'
import { refreshServerBanks } from '../utils/questionBanks'
import { Dialog } from '../admin/shared'
import '../admin/admin.css'
import Icon from '../components/Icon'

export interface PreviewTarget {
  set_id: number | string
  title: string
  is_mine: boolean
}

/** ดูคำถามของชุดสาธารณะ และคัดลอกมาเป็นชุดส่วนตัว (ใช้ในคลังสาธารณะและรายการโปรด) */
export function useSetPreview() {
  const { user } = useAuth()
  const { toast } = useToast()
  const [preview, setPreview] = useState<{ set: PreviewTarget; questions: PreviewQuestion[] }>()
  const [copying, setCopying] = useState(false)

  const open = useCallback((set: PreviewTarget) => {
    previewSet(set.set_id)
      .then((questions) => setPreview({ set, questions }))
      .catch((problem) => toast(errorMessage(problem), 'error'))
  }, [toast])

  const copy = async (set: PreviewTarget) => {
    setCopying(true)
    try {
      await copySet(set.set_id)
      await refreshServerBanks(user!.name).catch(() => {})
      toast(`คัดลอก "${set.title}" ไว้ในชุดคำถามของฉันแล้ว`, 'success')
      setPreview(undefined)
    } catch (problem) {
      toast(errorMessage(problem), 'error')
    } finally {
      setCopying(false)
    }
  }

  const dialog = preview && (
    <Dialog title={preview.set.title} onClose={() => setPreview(undefined)}>
      <ol className="admin-questions">
        {preview.questions.map((question) => (
          <li key={question.question_id}>
            <strong>{question.question_text}</strong> <small className="muted">({question.time_limit} วินาที)</small>
            <ul>
              {question.options.map((option) => (
                <li key={option.option_id} className={option.is_correct ? 'correct' : ''}>
                  {option.option_text}{option.is_correct && <> <Icon name="check" /></>}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
      {!preview.set.is_mine && (
        <div className="admin-dialog-actions">
          <Button variant="cyan" disabled={copying} onClick={() => copy(preview.set)}>คัดลอกมาเป็นของฉัน</Button>
        </div>
      )}
    </Dialog>
  )

  return { open, copy, copying, dialog }
}
