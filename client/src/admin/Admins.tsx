import { useState, type FormEvent } from 'react'
import Swal from 'sweetalert2'
import Button from '../components/Button'
import { useToast } from '../components/Toast'
import { useAuth } from '../context/AuthContext'
import { errorMessage } from '../api/http'
import { createAdmin, listAdmins, removeAdmin, type AdminAccount } from '../api/admin'
import { Dialog, formatDate, LoadState, useLoad } from './shared'
import Icon from '../components/Icon'

const EMPTY = { username: '', email: '', password: '', current_password: '' }

const FIELDS = [
  { key: 'username', label: 'ชื่อผู้ใช้', type: 'text', autoComplete: 'off', minLength: 3 },
  { key: 'email', label: 'อีเมล', type: 'email', autoComplete: 'off', minLength: undefined },
  { key: 'password', label: 'รหัสผ่านของแอดมินใหม่ (8 ตัวขึ้นไป)', type: 'password', autoComplete: 'new-password', minLength: 8 },
  { key: 'current_password', label: 'รหัสผ่านของคุณ (ยืนยัน)', type: 'password', autoComplete: 'current-password', minLength: undefined },
] as const

/** รายชื่อผู้ดูแลระบบ เฉพาะแอดมินหลักเพิ่มและปลดได้ (ยืนยันรหัสผ่านตัวเอง) คนอื่นดูอย่างเดียว */
export default function Admins() {
  const { user } = useAuth()
  const { toast } = useToast()
  const { data, error, reload } = useLoad(listAdmins)
  /** null = ปิดกล่องเพิ่มแอดมิน */
  const [form, setForm] = useState<typeof EMPTY | null>(null)
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)

  const closeForm = () => {
    setForm(null)
    setFormError('')
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!form) return
    setBusy(true)
    setFormError('')
    try {
      await createAdmin(form)
      closeForm()
      reload()
      toast('เพิ่มแอดมินแล้ว')
    } catch (problem) {
      setFormError(errorMessage(problem))
    } finally {
      setBusy(false)
    }
  }

  const askRemove = async (admin: AdminAccount) => {
    const result = await Swal.fire({
      title: `ปลด ${admin.username} จากแอดมิน`,
      text: `บัญชี ${admin.email} จะกลายเป็นบัญชีครู และเข้าหน้าผู้ดูแลไม่ได้ทันที`,
      icon: 'warning',
      input: 'password',
      inputLabel: 'รหัสผ่านของคุณ (ยืนยัน)',
      inputAttributes: { autocomplete: 'current-password' },
      showCancelButton: true,
      confirmButtonText: 'ปลดแอดมิน',
      cancelButtonText: 'ยกเลิก',
      confirmButtonColor: '#e5484d',
      reverseButtons: true,
      showLoaderOnConfirm: true,
      allowOutsideClick: () => !Swal.isLoading(),
      preConfirm: async (password: string) => {
        try {
          await removeAdmin(admin.user_id, password)
        } catch (problem) {
          Swal.showValidationMessage(errorMessage(problem))
          return false
        }
        return true
      },
    })
    if (!result.isConfirmed) return
    reload()
    toast('ปลดแอดมินแล้ว')
  }

  return (
    <>
      <div className="admin-toolbar">
        <h1 className="h2">ผู้ดูแลระบบ</h1>
        {data?.can_manage && (
          <Button variant="green" size="sm" onClick={() => setForm(EMPTY)}><Icon name="person_add" /> เพิ่มแอดมิน</Button>
        )}
      </div>
      <LoadState data={data} error={error} />
      {data && !data.can_manage && <p className="muted">เพิ่มหรือปลดแอดมินได้เฉพาะแอดมินหลัก</p>}
      {data && (
        <div className="admin-panel">
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>ชื่อผู้ใช้</th><th>อีเมล</th><th>สมัครเมื่อ</th><th>สถานะ</th>{data.can_manage && <th />}</tr></thead>
              <tbody>
                {data.admins.map((admin) => {
                  const self = admin.email === user?.email
                  return (
                    <tr key={admin.user_id}>
                      <td>
                        {admin.username} {self && <span className="admin-badge">คุณ</span>} {admin.is_primary && <span className="admin-badge">แอดมินหลัก</span>}
                      </td>
                      <td>{admin.email}</td>
                      <td>{formatDate(admin.created_at)}</td>
                      <td><span className={`admin-badge ${admin.is_active ? 'good' : 'bad'}`}>{admin.is_active ? <><Icon name="check" /> ใช้งาน</> : <><Icon name="close" /> ถูกระงับ</>}</span></td>
                      {data.can_manage && (
                        <td className="admin-actions">
                          {!admin.is_primary && (
                            <Button variant="danger" size="sm" onClick={() => { void askRemove(admin) }}>ปลด</Button>
                          )}
                        </td>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {form && (
        <Dialog title="เพิ่มแอดมิน" onClose={closeForm} closeOnlyByButton>
          <form className="admin-form" onSubmit={(event) => { void submit(event) }}>
            {FIELDS.map((field) => (
              <label key={field.key}>
                <span className="h3">{field.label}</span>
                <input
                  type={field.type}
                  autoComplete={field.autoComplete}
                  minLength={field.minLength}
                  maxLength={field.type === 'password' ? undefined : field.key === 'username' ? 50 : 100}
                  required
                  value={form[field.key]}
                  onChange={(e) => setForm({ ...form, [field.key]: e.target.value })}
                />
              </label>
            ))}
            {formError && <p className="admin-error" role="alert">{formError}</p>}
            <div className="admin-dialog-actions">
              <Button type="submit" variant="green" size="sm" disabled={busy}>เพิ่มแอดมิน</Button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  )
}
