import { useState } from 'react'
import Button from '../components/Button'
import { useToast } from '../components/Toast'
import { ApiError, errorMessage } from '../api/http'
import { downloadTemplate, importAsNewSet, importQuestions } from '../api/library'
import { Dialog } from '../admin/shared'
import '../admin/admin.css'
import Icon from '../components/Icon'

interface Props {
  sets: { id: string; title: string }[]
  onClose: () => void
  onImported: () => Promise<void>
}

/** นำเข้าคำถามจาก .xlsx / .csv เข้าชุดใหม่หรือต่อท้ายชุดเดิม (server ตรวจทั้งไฟล์ ผิดข้อเดียวไม่นำเข้าเลย) */
export default function ImportDialog({ sets, onClose, onImported }: Props) {
  const { toast } = useToast()
  const [target, setTarget] = useState('')
  const [title, setTitle] = useState('')
  const [file, setFile] = useState<File>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [rows, setRows] = useState<{ row: number; message: string }[]>([])

  const submit = async () => {
    if (!file) return setError('กรุณาเลือกไฟล์')
    if (!target && !title.trim()) return setError('กรุณาตั้งชื่อชุดคำถาม')
    setBusy(true)
    setError('')
    setRows([])
    try {
      const { imported } = target ? await importQuestions(target, file) : await importAsNewSet(title.trim(), file)
      await onImported().catch(() => {})
      toast(`นำเข้าสำเร็จ ${imported} ข้อ`, 'success')
      onClose()
    } catch (problem) {
      setError(errorMessage(problem))
      if (problem instanceof ApiError) setRows(problem.errors ?? [])
      setBusy(false)
    }
  }

  return (
    <Dialog title="นำเข้าคำถามจาก Excel" onClose={onClose}>
      <p className="muted">รองรับ .xlsx และ .csv ไม่เกิน 1 MB</p>
      <Button variant="light" size="sm" onClick={() => downloadTemplate().catch((problem) => toast(errorMessage(problem), 'error'))}>
        <Icon name="download" /> ดาวน์โหลดไฟล์ตัวอย่าง
      </Button>

      <label className="h3" htmlFor="import-target" style={{ display: 'block', marginTop: 14 }}>นำเข้าไปที่</label>
      <select id="import-target" value={target} onChange={(e) => setTarget(e.target.value)}>
        <option value="">+ ชุดคำถามใหม่</option>
        {sets.map((set) => <option key={set.id} value={set.id}>ต่อท้าย: {set.title}</option>)}
      </select>
      {!target && (
        <input aria-label="ชื่อชุดคำถามใหม่" placeholder="ชื่อชุดคำถามใหม่" maxLength={150} value={title} onChange={(e) => setTitle(e.target.value)} style={{ marginTop: 10 }} />
      )}
      <input type="file" aria-label="ไฟล์คำถาม" accept=".xlsx,.csv" onChange={(e) => setFile(e.target.files?.[0])} style={{ marginTop: 10 }} />

      {error && <p className="admin-error" role="alert">{error}</p>}
      {rows.length > 0 && (
        <ul className="admin-error">
          {rows.map((item, index) => <li key={index}>แถว {item.row}: {item.message}</li>)}
        </ul>
      )}
      <div className="admin-dialog-actions">
        <Button variant="light" onClick={onClose}>ยกเลิก</Button>
        <Button variant="cyan" disabled={busy} onClick={submit}>นำเข้า</Button>
      </div>
    </Dialog>
  )
}
