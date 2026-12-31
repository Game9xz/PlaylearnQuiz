import { useCallback, useState } from 'react'
import Button from '../components/Button'
import { useToast } from '../components/Toast'
import { useAuth } from '../context/AuthContext'
import { errorMessage } from '../api/http'
import { copySet, previewSet, searchPublicSets, type PreviewQuestion, type PublicSet } from '../api/library'
import { refreshServerBanks } from '../utils/questionBanks'
import { Dialog, LoadState, Pager, useLoad, useSearchPage } from '../admin/shared'
import '../admin/admin.css'

/** ชุดคำถามสาธารณะของครูทุกคน ดูคำถามแล้วคัดลอกมาเป็นชุดส่วนตัวของตัวเอง */
export default function PublicLibrary() {
  const { user } = useAuth()
  const { toast } = useToast()
  const { input, setInput, search, page, setPage } = useSearchPage()
  const load = useCallback(() => searchPublicSets(search, page), [search, page])
  const { data, error } = useLoad(load)
  const [preview, setPreview] = useState<{ set: PublicSet; questions: PreviewQuestion[] }>()
  const [copying, setCopying] = useState(false)

  const open = (set: PublicSet) => {
    previewSet(set.set_id)
      .then((questions) => setPreview({ set, questions }))
      .catch((problem) => toast(errorMessage(problem), 'error'))
  }

  const copy = async (set: PublicSet) => {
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

  return (
    <section style={{ marginTop: 32 }}>
      <h2 className="h2">🌏 คลังชุดคำถามสาธารณะ</h2>
      <input type="search" aria-label="ค้นหาชุดคำถามสาธารณะ" placeholder="ค้นหาชื่อหรือคำอธิบาย" maxLength={100} value={input} onChange={(e) => setInput(e.target.value)} style={{ marginBottom: 14 }} />
      <LoadState data={data} error={error} />
      {data && (
        <div className="admin-panel">
          {data.questionSets.length === 0 && <p className="muted">ไม่พบชุดคำถาม</p>}
          <div className="admin-table-wrap">
            <table className="admin-table">
              <tbody>
                {data.questionSets.map((set) => (
                  <tr key={set.set_id}>
                    <td><strong>{set.title}</strong>{set.description ? <div className="muted">{set.description}</div> : null}</td>
                    <td>👤 {set.is_mine ? 'ของฉัน' : set.owner_name}</td>
                    <td>{set.question_count} ข้อ</td>
                    <td className="admin-actions">
                      <Button variant="light" size="sm" onClick={() => open(set)}>ดูคำถาม</Button>
                      {!set.is_mine && <Button variant="cyan" size="sm" disabled={copying} onClick={() => copy(set)}>คัดลอก</Button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={page} total={data.total} size={data.page_size} onChange={setPage} />
        </div>
      )}

      {preview && (
        <Dialog title={preview.set.title} onClose={() => setPreview(undefined)}>
          <ol className="admin-questions">
            {preview.questions.map((question) => (
              <li key={question.question_id}>
                <strong>{question.question_text}</strong> <small className="muted">({question.time_limit} วินาที)</small>
                <ul>
                  {question.options.map((option) => (
                    <li key={option.option_id} className={option.is_correct ? 'correct' : ''}>
                      {option.option_text}{option.is_correct ? ' ✓' : ''}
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
      )}
    </section>
  )
}
