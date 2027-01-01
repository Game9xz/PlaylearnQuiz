/** ของที่ทุกแท็บของหน้า admin ใช้ร่วมกัน */
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import Swal from 'sweetalert2'
import Button from '../components/Button'
import { errorMessage } from '../api/http'
import Icon from '../components/Icon'

export const PAGE_SIZE = 20

export const formatDate = (value: string | null) =>
  value ? new Date(value).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' }) : '-'

/** ชื่อโหมดตามที่ server ใช้ */
export const MODE_LABELS: Record<string, string> = {
  classic: 'Classic',
  racing: 'Racing',
  gold_quest: 'Gold Quest',
  coop_boss: 'Co-op Boss',
  tower_defense: 'Tower Defense',
}

/** โหลดข้อมูลใหม่เมื่อ load เปลี่ยน (ครอบ load ด้วย useCallback เสมอ) */
export function useLoad<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T>()
  const [error, setError] = useState('')
  const [version, setVersion] = useState(0)

  useEffect(() => {
    // คำตอบของคำค้นเก่าอาจมาทีหลัง ต้องทิ้ง
    let active = true
    setError('')
    load()
      .then((result) => { if (active) setData(result) })
      .catch((reason) => { if (active) setError(errorMessage(reason)) })
    return () => { active = false }
  }, [load, version])

  const reload = useCallback(() => setVersion((value) => value + 1), [])
  return { data, error, reload }
}

/** ค้นหา + เลขหน้า: พิมพ์หยุดแล้วค่อยค้น และกลับไปหน้า 1 */
export function useSearchPage() {
  const [input, setInput] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)

  useEffect(() => {
    const timer = setTimeout(() => {
      if (input.trim() === search) return
      setSearch(input.trim())
      setPage(1)
    }, 350)
    return () => clearTimeout(timer)
  }, [input, search])

  return { input, setInput, search, page, setPage }
}

export function LoadState({ data, error }: { data: unknown; error: string }) {
  if (error) return <p className="admin-error" role="alert">{error}</p>
  if (!data) return <p className="muted">กำลังโหลด...</p>
  return null
}

export function Pager({ page, total, size = PAGE_SIZE, onChange }: { page: number; total: number; size?: number; onChange: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / size))
  return (
    <div className="admin-pager">
      <Button variant="light" size="sm" disabled={page <= 1} onClick={() => onChange(page - 1)}><Icon name="arrow_back" /> ก่อนหน้า</Button>
      <span className="muted">หน้า {page} / {pages} · ทั้งหมด {total} รายการ</span>
      <Button variant="light" size="sm" disabled={page >= pages} onClick={() => onChange(page + 1)}>ถัดไป <Icon name="arrow_forward" /></Button>
    </div>
  )
}

/** closeOnlyByButton: กล่องที่มีฟอร์ม ปิดได้จากกากบาทเท่านั้น กันพลาดแล้วข้อมูลที่พิมพ์หาย */
export function Dialog({ title, onClose, closeOnlyByButton, children }: { title: string; onClose: () => void; closeOnlyByButton?: boolean; children: ReactNode }) {
  useEffect(() => {
    if (closeOnlyByButton) return
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, closeOnlyByButton])

  return (
    <div className="admin-backdrop" onClick={closeOnlyByButton ? undefined : onClose}>
      <section className="admin-dialog" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="admin-dialog-head">
          <h2 className="h2">{title}</h2>
          <button type="button" aria-label="ปิด" onClick={onClose}><Icon name="close" /></button>
        </div>
        {children}
      </section>
    </div>
  )
}

export interface PendingAction {
  title: string
  detail: string
  confirmLabel: string
  danger?: boolean
  run: (reason: string) => Promise<void>
}

/** ยืนยันก่อนระงับ/ถอด/ปิด เหตุผลจะถูกเก็บใน admin_logs ถ้าทำไม่สำเร็จกล่องจะค้างไว้ให้ลองใหม่ */
export async function confirmAction(action: PendingAction): Promise<void> {
  await Swal.fire({
    title: action.title,
    text: action.detail,
    icon: action.danger ? 'warning' : 'question',
    input: 'text',
    inputLabel: 'เหตุผล (ไม่บังคับ)',
    inputAttributes: { maxlength: '500' },
    showCancelButton: true,
    confirmButtonText: action.confirmLabel,
    cancelButtonText: 'ยกเลิก',
    confirmButtonColor: action.danger ? '#e5484d' : '#01a3a4',
    reverseButtons: true,
    showLoaderOnConfirm: true,
    allowOutsideClick: () => !Swal.isLoading(),
    preConfirm: async (reason: string) => {
      try {
        await action.run(reason.trim())
      } catch (problem) {
        Swal.showValidationMessage(errorMessage(problem))
        return false
      }
      return true
    },
  })
}
