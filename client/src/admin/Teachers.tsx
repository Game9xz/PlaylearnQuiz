import { useCallback, useState } from 'react'
import Button from '../components/Button'
import { useToast } from '../components/Toast'
import { errorMessage } from '../api/http'
import { getTeacher, listTeachers, setTeacherStatus, type Teacher, type TeacherDetail } from '../api/admin'
import {
  ConfirmDialog, Dialog, formatDate, LoadState, PAGE_SIZE, Pager, useLoad, useSearchPage, type PendingAction,
} from './shared'

export default function Teachers() {
  const { toast } = useToast()
  const { input, setInput, search, page, setPage } = useSearchPage()
  const load = useCallback(() => listTeachers({ search, page, limit: PAGE_SIZE }), [search, page])
  const { data, error, reload } = useLoad(load)
  const [detail, setDetail] = useState<TeacherDetail>()
  const [action, setAction] = useState<PendingAction>()

  const open = (teacher: Teacher) => {
    getTeacher(teacher.user_id)
      .then((result) => setDetail(result.user))
      .catch((problem) => toast(errorMessage(problem)))
  }

  const askStatus = (teacher: Teacher) => {
    const suspend = teacher.is_active
    setAction({
      title: suspend ? `ระงับบัญชี ${teacher.username}` : `ปลดระงับ ${teacher.username}`,
      detail: suspend
        ? 'ครูจะถูกออกจากระบบทันที เกมที่กำลังเล่นจะจบ และห้องที่รอผู้เล่นจะถูกปิด'
        : 'ครูจะกลับมาเข้าสู่ระบบได้อีกครั้ง',
      confirmLabel: suspend ? 'ระงับบัญชี' : 'ปลดระงับ',
      danger: suspend,
      run: async (reason) => {
        const result = await setTeacherStatus(teacher.user_id, !suspend, reason)
        toast(suspend
          ? `ระงับแล้ว · จบเกม ${result.ended_games} · ปิดห้อง ${result.closed_rooms}`
          : 'ปลดระงับแล้ว')
        reload()
      },
    })
  }

  return (
    <>
      <div className="admin-toolbar">
        <h1 className="h2">ครู</h1>
        <input type="search" aria-label="ค้นหาครู" placeholder="ค้นหาชื่อหรืออีเมล" value={input} maxLength={100} onChange={(e) => setInput(e.target.value)} />
      </div>
      <LoadState data={data} error={error} />
      {data && (
        <div className="admin-panel">
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>ชื่อผู้ใช้</th><th>อีเมล</th><th>สมัครเมื่อ</th><th>สถานะ</th><th /></tr></thead>
              <tbody>
                {data.users.map((teacher) => (
                  <tr key={teacher.user_id}>
                    <td>{teacher.username}</td>
                    <td>{teacher.email}</td>
                    <td>{formatDate(teacher.created_at)}</td>
                    <td><span className={`admin-badge ${teacher.is_active ? 'good' : 'bad'}`}>{teacher.is_active ? '✓ ใช้งาน' : '✕ ถูกระงับ'}</span></td>
                    <td className="admin-actions">
                      <Button variant="light" size="sm" onClick={() => open(teacher)}>ดู</Button>
                      <Button variant={teacher.is_active ? 'danger' : 'green'} size="sm" onClick={() => askStatus(teacher)}>
                        {teacher.is_active ? 'ระงับ' : 'ปลดระงับ'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data.users.length === 0 && <p className="muted">ไม่พบครู</p>}
          <Pager page={page} total={data.total} onChange={setPage} />
        </div>
      )}

      {detail && (
        <Dialog title={detail.username} onClose={() => setDetail(undefined)}>
          <dl className="admin-facts">
            <dt>อีเมล</dt><dd>{detail.email}</dd>
            <dt>สถานะ</dt><dd>{detail.is_active ? 'ใช้งาน' : 'ถูกระงับ'}</dd>
            <dt>สมัครเมื่อ</dt><dd>{formatDate(detail.created_at)}</dd>
            <dt>ชุดคำถาม</dt><dd>{detail.question_set_count} ชุด</dd>
            <dt>ห้องที่เคยเปิด</dt><dd>{detail.room_count} ห้อง</dd>
            <dt>ใช้งานล่าสุด</dt><dd>{formatDate(detail.last_activity_at)}</dd>
          </dl>
        </Dialog>
      )}
      {action && <ConfirmDialog action={action} onClose={() => setAction(undefined)} />}
    </>
  )
}
