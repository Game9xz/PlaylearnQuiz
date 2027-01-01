import { useCallback, useState } from 'react'
import Button from '../components/Button'
import { useToast } from '../components/Toast'
import { errorMessage } from '../api/http'
import { deleteUser, getTeacher, listTeachers, setTeacherStatus, type Teacher, type TeacherDetail } from '../api/admin'
import {
  confirmAction, Dialog, formatDate, LoadState, PAGE_SIZE, Pager, useLoad, useSearchPage,
} from './shared'
import Icon from '../components/Icon'

const ROLE_LABELS = { teacher: <><Icon name="co_present" /> ครู</>, student: <><Icon name="school" /> นักเรียน</> }

export default function Teachers() {
  const { toast } = useToast()
  const { input, setInput, search, page, setPage } = useSearchPage()
  const load = useCallback(() => listTeachers({ search, page, limit: PAGE_SIZE }), [search, page])
  const { data, error, reload } = useLoad(load)
  const [detail, setDetail] = useState<TeacherDetail>()

  const open = (teacher: Teacher) => {
    getTeacher(teacher.user_id)
      .then((result) => setDetail(result.user))
      .catch((problem) => toast(errorMessage(problem)))
  }

  const askStatus = (teacher: Teacher) => {
    const suspend = teacher.is_active
    let done = ''
    void confirmAction({
      title: suspend ? `ระงับบัญชี ${teacher.username}` : `ปลดระงับ ${teacher.username}`,
      detail: !suspend
        ? 'User จะกลับมาเข้าสู่ระบบได้อีกครั้ง'
        : teacher.role === 'student'
          ? 'นักเรียนจะใช้บัญชีนี้ไม่ได้ (ยังเข้าห้องด้วยรหัสห้องและชื่อได้)'
          : 'ครูจะถูกออกจากระบบทันที เกมที่กำลังเล่นจะจบ และห้องที่รอผู้เล่นจะถูกปิด',
      confirmLabel: suspend ? 'ระงับบัญชี' : 'ปลดระงับ',
      danger: suspend,
      run: async (reason) => {
        const result = await setTeacherStatus(teacher.user_id, !suspend, reason)
        done = !suspend
          ? 'ปลดระงับแล้ว'
          : teacher.role === 'student'
            ? 'ระงับแล้ว'
            : `ระงับแล้ว · จบเกม ${result.ended_games} · ปิดห้อง ${result.closed_rooms}`
        reload()
      },
    }).then(() => { if (done) toast(done) })
  }

  const askDelete = (teacher: Teacher) => {
    let done = ''
    void confirmAction({
      title: `ลบบัญชี ${teacher.username} ถาวร`,
      detail: teacher.role === 'student'
        ? `บัญชีนักเรียน ${teacher.email} จะถูกลบ กู้คืนไม่ได้`
        : `บัญชี ${teacher.email} รวมถึงชุดคำถาม ห้องเกม และประวัติเกมทั้งหมดจะถูกลบ กู้คืนไม่ได้`,
      confirmLabel: 'ลบถาวร',
      danger: true,
      run: async (reason) => {
        await deleteUser(teacher.user_id, reason)
        done = 'ลบบัญชีแล้ว'
        // ลบรายการสุดท้ายของหน้า ให้ถอยไปหน้าก่อน
        if (data?.users.length === 1 && page > 1) setPage(page - 1)
        else reload()
      },
    }).then(() => { if (done) toast(done) })
  }

  return (
    <>
      <div className="admin-toolbar">
        <h1 className="h2">User</h1>
        <input type="search" aria-label="ค้นหา User" placeholder="ค้นหาชื่อหรืออีเมล" value={input} maxLength={100} onChange={(e) => setInput(e.target.value)} />
      </div>
      <LoadState data={data} error={error} />
      {data && (
        <div className="admin-panel">
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>ชื่อผู้ใช้</th><th>อีเมล</th><th>บทบาท</th><th>สมัครเมื่อ</th><th>สถานะ</th><th /></tr></thead>
              <tbody>
                {data.users.map((teacher) => (
                  <tr key={teacher.user_id}>
                    <td>{teacher.username}</td>
                    <td>{teacher.email}</td>
                    <td><span className="admin-badge">{ROLE_LABELS[teacher.role]}</span></td>
                    <td>{formatDate(teacher.created_at)}</td>
                    <td><span className={`admin-badge ${teacher.is_active ? 'good' : 'bad'}`}>{teacher.is_active ? <><Icon name="check" /> ใช้งาน</> : <><Icon name="close" /> ถูกระงับ</>}</span></td>
                    <td className="admin-actions">
                      <Button variant="light" size="sm" onClick={() => open(teacher)}>ดู</Button>
                      <Button variant={teacher.is_active ? 'danger' : 'green'} size="sm" onClick={() => askStatus(teacher)}>
                        {teacher.is_active ? 'ระงับ' : 'ปลดระงับ'}
                      </Button>
                      <Button variant="danger" size="sm" onClick={() => askDelete(teacher)}>ลบ</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data.users.length === 0 && <p className="muted">ไม่พบ User</p>}
          <Pager page={page} total={data.total} onChange={setPage} />
        </div>
      )}

      {detail && (
        <Dialog title={detail.username} onClose={() => setDetail(undefined)}>
          <dl className="admin-facts">
            <dt>อีเมล</dt><dd>{detail.email}</dd>
            <dt>บทบาท</dt><dd>{ROLE_LABELS[detail.role]}</dd>
            <dt>สถานะ</dt><dd>{detail.is_active ? 'ใช้งาน' : 'ถูกระงับ'}</dd>
            <dt>สมัครเมื่อ</dt><dd>{formatDate(detail.created_at)}</dd>
            {/* ชุดคำถามของนักเรียนเก็บในเครื่อง และนักเรียนเปิดห้องไม่ได้ */}
            {detail.role === 'teacher' && (
              <>
                <dt>ชุดคำถาม</dt><dd>{detail.question_set_count} ชุด</dd>
                <dt>ห้องที่เคยเปิด</dt><dd>{detail.room_count} ห้อง</dd>
                <dt>ใช้งานล่าสุด</dt><dd>{formatDate(detail.last_activity_at)}</dd>
              </>
            )}
          </dl>
        </Dialog>
      )}
    </>
  )
}
