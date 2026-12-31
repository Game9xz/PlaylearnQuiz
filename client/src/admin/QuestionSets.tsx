import { useCallback, useState } from 'react'
import Button from '../components/Button'
import { useToast } from '../components/Toast'
import { assetUrl, errorMessage } from '../api/http'
import { getSet, listSets, setSetBlocked, type AdminSet, type AdminSetDetail, type SetFilter } from '../api/admin'
import {
  ConfirmDialog, Dialog, formatDate, LoadState, PAGE_SIZE, Pager, useLoad, useSearchPage, type PendingAction,
} from './shared'

export default function QuestionSets() {
  const { toast } = useToast()
  const { input, setInput, search, page, setPage } = useSearchPage()
  const [filter, setFilter] = useState<SetFilter>('all')
  const load = useCallback(() => listSets({ search, filter, page, limit: PAGE_SIZE }), [search, filter, page])
  const { data, error, reload } = useLoad(load)
  const [detail, setDetail] = useState<AdminSetDetail>()
  const [action, setAction] = useState<PendingAction>()

  const open = (set: AdminSet) => {
    getSet(set.set_id)
      .then((result) => setDetail(result.questionSet))
      .catch((problem) => toast(errorMessage(problem)))
  }

  const askBlock = (set: AdminSet) => {
    const block = !set.is_blocked
    setAction({
      title: block ? `ถอด “${set.title}”` : `ปลดล็อก “${set.title}”`,
      detail: block
        ? 'ชุดคำถามจะถูกเอาออกจากสาธารณะ และเจ้าของเปิดสาธารณะเองไม่ได้จนกว่าจะปลดล็อก'
        : 'เจ้าของจะเปิดเป็นสาธารณะได้อีกครั้ง (ระบบไม่เปิดให้อัตโนมัติ)',
      confirmLabel: block ? 'ถอดชุดคำถาม' : 'ปลดล็อก',
      danger: block,
      run: async (reason) => {
        await setSetBlocked(set.set_id, block, reason)
        toast(block ? 'ถอดชุดคำถามแล้ว' : 'ปลดล็อกแล้ว')
        reload()
      },
    })
  }

  return (
    <>
      <div className="admin-toolbar">
        <h1 className="h2">ชุดคำถาม</h1>
        <select aria-label="กรองชุดคำถาม" value={filter} onChange={(e) => { setFilter(e.target.value as SetFilter); setPage(1) }}>
          <option value="all">ทั้งหมด</option>
          <option value="public">สาธารณะ</option>
          <option value="blocked">ถูกถอด</option>
        </select>
        <input type="search" aria-label="ค้นหาชุดคำถาม" placeholder="ค้นหาชื่อชุดหรือชื่อครู" value={input} maxLength={100} onChange={(e) => setInput(e.target.value)} />
      </div>
      <LoadState data={data} error={error} />
      {data && (
        <div className="admin-panel">
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>ชื่อชุด</th><th>เจ้าของ</th><th>จำนวนข้อ</th><th>สร้างเมื่อ</th><th>สถานะ</th><th /></tr></thead>
              <tbody>
                {data.question_sets.map((set) => (
                  <tr key={set.set_id}>
                    <td>{set.title}</td>
                    <td>{set.username}</td>
                    <td>{set.question_count}</td>
                    <td>{formatDate(set.created_at)}</td>
                    <td>
                      <span className={`admin-badge ${set.is_blocked ? 'bad' : set.is_public ? 'good' : ''}`}>
                        {set.is_blocked ? '✕ ถูกถอด' : set.is_public ? '✓ สาธารณะ' : 'ส่วนตัว'}
                      </span>
                    </td>
                    <td className="admin-actions">
                      <Button variant="light" size="sm" onClick={() => open(set)}>ดูคำถาม</Button>
                      <Button variant={set.is_blocked ? 'green' : 'danger'} size="sm" onClick={() => askBlock(set)}>
                        {set.is_blocked ? 'ปลดล็อก' : 'ถอด'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data.question_sets.length === 0 && <p className="muted">ไม่พบชุดคำถาม</p>}
          <Pager page={page} total={data.total} onChange={setPage} />
        </div>
      )}

      {detail && (
        <Dialog title={detail.title} onClose={() => setDetail(undefined)}>
          <p className="muted">โดย {detail.username}{detail.description ? ` · ${detail.description}` : ''}</p>
          {detail.questions.length === 0 && <p className="muted">ยังไม่มีคำถาม</p>}
          <ol className="admin-questions">
            {detail.questions.map((question) => (
              <li key={question.question_id}>
                <strong>{question.question_text}</strong> <small className="muted">({question.time_limit} วินาที)</small>
                {question.image_url && <img src={assetUrl(question.image_url)} alt="รูปประกอบคำถาม" />}
                <ul>
                  {question.options.map((option) => (
                    <li key={option.option_key} className={option.is_correct ? 'correct' : ''}>
                      {option.option_key}. {option.option_text}{option.is_correct ? ' ✓' : ''}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </Dialog>
      )}
      {action && <ConfirmDialog action={action} onClose={() => setAction(undefined)} />}
    </>
  )
}
