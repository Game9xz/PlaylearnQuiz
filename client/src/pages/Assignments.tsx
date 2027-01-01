import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Shell from '../components/Shell'
import Button from '../components/Button'
import { confirmDanger, useToast } from '../components/Toast'
import { deleteHomework, getHomeworks } from '../utils/homework'
import type { Homework } from '../types'
import Icon from '../components/Icon'

type HomeworkFilter = 'all' | 'active' | 'expired'

function getStatus(homework: Homework): { label: string; color: string; expired: boolean } {
  const remaining = homework.dueDate - Date.now()
  if (remaining <= 0) return { label: 'Past due', color: '#c0392b', expired: true }
  const hours = Math.ceil(remaining / (60 * 60 * 1000))
  if (hours < 24) return { label: `Due in ${hours} ${hours === 1 ? 'hour' : 'hours'}`, color: '#d34b42', expired: false }
  const days = Math.ceil(hours / 24)
  return { label: `Due in ${days} ${days === 1 ? 'day' : 'days'}`, color: '#d34b42', expired: false }
}

function formatGoal(homework: Homework): string {
  return `${homework.goalValue} ${homework.goalType === 'correct' ? 'correct' : 'questions'}`
}

export default function Assignments() {
  const navigate = useNavigate()
  const { toast } = useToast()
  const [homeworks, setHomeworks] = useState<Homework[]>([])
  const [filter, setFilter] = useState<HomeworkFilter>('all')
  const [selected, setSelected] = useState<string[]>([])
  const [openMenuId, setOpenMenuId] = useState<string | null>(null)

  const refresh = useCallback(() => setHomeworks(getHomeworks()), [])

  useEffect(() => {
    refresh()
    const intervalId = window.setInterval(refresh, 2000)
    window.addEventListener('storage', refresh)
    return () => {
      window.clearInterval(intervalId)
      window.removeEventListener('storage', refresh)
    }
  }, [refresh])

  const filtered = useMemo(() => homeworks.filter((homework) => {
    if (filter === 'all') return true
    const expired = homework.dueDate <= Date.now()
    return filter === 'expired' ? expired : !expired
  }), [filter, homeworks])

  const deleteSelected = async () => {
    if (selected.length === 0) return
    if (!(await confirmDanger(`ลบการบ้านที่เลือก ${selected.length} รายการ?`))) return
    selected.forEach(deleteHomework)
    setSelected([])
    refresh()
    toast('ลบการบ้านแล้ว')
  }

  const deleteOne = async (id: string) => {
    if (!(await confirmDanger('ลบการบ้านนี้?'))) return
    deleteHomework(id)
    setOpenMenuId(null)
    setSelected((current) => current.filter((item) => item !== id))
    refresh()
    toast('ลบการบ้านแล้ว')
  }

  const toggleSelected = (id: string) => {
    setSelected((current) => current.includes(id)
      ? current.filter((item) => item !== id)
      : [...current, id])
  }

  const toggleAll = () => {
    setSelected((current) => current.length === filtered.length
      ? []
      : filtered.map((homework) => homework.id))
  }

  return (
    <Shell title="Homework">
      <div className="assignment-page">
        <h1 className="h1 assignment-title">Homework <span aria-hidden="true">ⓘ</span></h1>
        {homeworks.length === 0 ? (
          <div className="assignment-empty">
            <div className="assignment-empty-art" aria-hidden="true"><Icon name="backpack" /> <Icon name="menu_book" /> <Icon name="computer" /></div>
            <p>Nothing here yet. Create and assign your<br className="desktop-break" /> first homework to get started.</p>
            <Button variant="cyan" onClick={() => navigate('/banks')}><Icon name="menu_book" /> Discover Sets</Button>
            <button className="assignment-help-link" onClick={() => navigate('/banks')}>Learn how to assign homework</button>
          </div>
        ) : (
          <>
            <div className="assignment-toolbar">
              <label className="assignment-filter">
                Filter by:
                <select value={filter} onChange={(event) => setFilter(event.target.value as HomeworkFilter)}>
                  <option value="all">All homework</option>
                  <option value="active">Active</option>
                  <option value="expired">Past due</option>
                </select>
              </label>
              <div className="assignment-actions">
                <Button variant="secondary" size="sm" onClick={refresh}>⟳ Update</Button>
                <Button variant="secondary" size="sm" disabled={selected.length === 0} onClick={deleteSelected}><Icon name="delete" /> Delete</Button>
              </div>
            </div>
            {filtered.length === 0 ? (
              <div className="panel assignment-no-results">No homework matches this filter.</div>
            ) : (
              <div className="panel assignment-table-wrap">
                <table className="assignment-table">
                  <thead>
                    <tr>
                      <th><input aria-label="Select all homework" type="checkbox" checked={selected.length === filtered.length} onChange={toggleAll} /></th>
                      <th>Homework Title</th>
                      <th>Total Players</th>
                      <th>Completion Goal</th>
                      <th>Status</th>
                      <th aria-label="Actions" />
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((homework) => {
                      const status = getStatus(homework)
                      return (
                        <tr key={homework.id}>
                          <td><input aria-label={`Select ${homework.title}`} type="checkbox" checked={selected.includes(homework.id)} onChange={() => toggleSelected(homework.id)} /></td>
                          <td>
                            <button className="assignment-title-link" onClick={() => navigate(`/homework/${homework.id}`)}>
                              <span className="assignment-document-icon" aria-hidden="true"><Icon name="description" /></span>
                              {homework.title}
                            </button>
                          </td>
                          <td><Icon name="group" /> {homework.submissions.length}</td>
                          <td><Icon name="check" /> {formatGoal(homework)}</td>
                          <td><span className="assignment-status" style={{ backgroundColor: status.color }}><Icon name="schedule" /> {status.label}</span></td>
                          <td className="assignment-menu-cell">
                            <button className="assignment-more" aria-label={`Actions for ${homework.title}`} onClick={() => setOpenMenuId(openMenuId === homework.id ? null : homework.id)}>•••</button>
                            {openMenuId === homework.id && (
                              <div className="assignment-menu">
                                <button onClick={() => navigate(`/homework/${homework.id}`)}>View results</button>
                                <button onClick={() => deleteOne(homework.id)}>Delete</button>
                              </div>
                            )}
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
