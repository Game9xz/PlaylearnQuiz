import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Shell from '../components/Shell'
import Button from '../components/Button'
import Icon from '../components/Icon'
import { confirmDanger, useToast } from '../components/Toast'
import { deleteHomework, listHomeworks, type HomeworkItem } from '../api/homework'
import { errorMessage } from '../api/http'
import { usesServerBanks } from '../utils/questionBanks'

type Filter = 'all' | 'active' | 'expired'

function getStatus(due: number): { label: string; color: string } {
  const hours = Math.ceil((due - Date.now()) / (60 * 60 * 1000))
  if (hours <= 0) return { label: 'หมดเขตแล้ว', color: '#8a8f9e' }
  return { label: hours < 24 ? `เหลือ ${hours} ชั่วโมง` : `เหลือ ${Math.ceil(hours / 24)} วัน`, color: '#d34b42' }
}

export default function Assignments() {
  const navigate = useNavigate()
  const { toast } = useToast()
  const teacher = usesServerBanks()
  const [homeworks, setHomeworks] = useState<HomeworkItem[] | null>(teacher ? null : [])
  const [error, setError] = useState('')
  const [filter, setFilter] = useState<Filter>('all')

  const refresh = useCallback(() => {
    if (!teacher) return
    listHomeworks()
      .then((list) => { setHomeworks(list); setError('') })
      .catch((problem) => setError(errorMessage(problem)))
  }, [teacher])

  useEffect(refresh, [refresh])

  const remove = async (id: string) => {
    if (!(await confirmDanger('ลบการบ้านนี้ถาวร? ผลของนักเรียนจะหายด้วย'))) return
    try {
      await deleteHomework(id)
      toast('ลบการบ้านแล้ว')
    } catch (problem) {
      toast(errorMessage(problem), 'error')
    }
    refresh()
  }

  const filtered = (homeworks ?? []).filter((homework) => {
    if (filter === 'all') return true
    const expired = new Date(homework.due_at).getTime() <= Date.now()
    return filter === 'expired' ? expired : !expired
  })

  return (
    <Shell title="Homework">
      <div className="assignment-page">
        {error && <div className="panel" style={{ textAlign: 'center' }}>{error}</div>}
        {!homeworks ? (
          !error && <div className="panel" style={{ textAlign: 'center' }}>กำลังโหลด...</div>
        ) : homeworks.length === 0 ? (
          <div className="assignment-empty">
            <div className="assignment-empty-art" aria-hidden="true"><Icon name="backpack" /> <Icon name="menu_book" /> <Icon name="computer" /></div>
            <p>{teacher ? 'ยังไม่มีการบ้าน เลือกชุดคำถามแล้วกด Assign' : 'การสั่งการบ้านใช้ได้เฉพาะบัญชีครู'}</p>
            {teacher && <Button variant="cyan" onClick={() => navigate('/banks')}><Icon name="menu_book" /> ชุดคำถามของฉัน</Button>}
          </div>
        ) : (
          <>
            <div className="assignment-toolbar">
              <label className="assignment-filter">
                แสดง:
                <select value={filter} onChange={(event) => setFilter(event.target.value as Filter)}>
                  <option value="all">ทั้งหมด</option>
                  <option value="active">ยังเปิดรับ</option>
                  <option value="expired">หมดเขตแล้ว</option>
                </select>
              </label>
              <div className="assignment-actions">
                <Button variant="secondary" size="sm" onClick={refresh}><Icon name="refresh" /> อัปเดต</Button>
              </div>
            </div>
            {filtered.length === 0 ? (
              <div className="panel assignment-no-results">ไม่มีการบ้านในตัวกรองนี้</div>
            ) : (
              <div className="panel assignment-table-wrap">
                <table className="assignment-table">
                  <thead>
                    <tr>
                      <th>ชื่อการบ้าน</th>
                      <th>นักเรียน</th>
                      <th>จำนวนข้อ</th>
                      <th>สถานะ</th>
                      <th aria-label="ลบ" />
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((homework) => {
                      const status = getStatus(new Date(homework.due_at).getTime())
                      return (
                        <tr key={homework.homework_id}>
                          <td>
                            <button className="assignment-title-link" onClick={() => navigate(`/homework/${homework.homework_id}`)}>
                              <span className="assignment-document-icon" aria-hidden="true"><Icon name="description" /></span>
                              {homework.title}
                            </button>
                          </td>
                          <td><Icon name="group" /> {homework.total_players}</td>
                          <td>{homework.total_questions}</td>
                          <td><span className="assignment-status" style={{ backgroundColor: status.color }}><Icon name="schedule" /> {status.label}</span></td>
                          <td>
                            <button className="assignment-more" aria-label={`ลบ ${homework.title}`} onClick={() => { void remove(homework.homework_id) }}><Icon name="delete" /></button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </Shell>
  )
}
