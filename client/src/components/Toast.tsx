import { createContext, useContext, type ReactNode } from 'react'
import Swal, { type SweetAlertIcon } from 'sweetalert2'

interface ToastContextValue {
  /** ไม่ระบุ icon จะเดาจากข้อความ */
  toast: (message: string, icon?: SweetAlertIcon) => void
}

const Alert = Swal.mixin({
  toast: true,
  position: 'top-end',
  showConfirmButton: false,
  timer: 2500,
  timerProgressBar: true,
  didOpen: (popup) => {
    popup.addEventListener('mouseenter', Swal.stopTimer)
    popup.addEventListener('mouseleave', Swal.resumeTimer)
  },
})

// ลำดับสำคัญ: "ถูกใช้แล้ว" ต้องเป็น error ก่อนจะไปเจอคำว่า "แล้ว"
function guessIcon(message: string): SweetAlertIcon {
  if (/กรุณา|ต้อง|ยังไม่|ขนาด|อยู่ระหว่างพัฒนา|ถูกปิด|รหัสห้องมี/.test(message)) return 'warning'
  // ข้อความภาษาอังกฤษล้วนคือ error ที่ส่งมาจาก server
  if (/ไม่|ผิด|ถูกระงับ|ถูกใช้|เต็ม|^[A-Za-z]/.test(message) && !/Coins \+|\+\d+ Coins/.test(message)) return 'error'
  if (/สำเร็จ|เรียบร้อย|แล้ว|✅|🎉|🎁/.test(message)) return 'success'
  return 'info'
}

const toast: ToastContextValue['toast'] = (message, icon) => {
  void Alert.fire({ title: message, icon: icon ?? guessIcon(message) })
}

const value: ToastContextValue = { toast }

const ToastContext = createContext<ToastContextValue | null>(null)

export function ToastProvider({ children }: { children: ReactNode }) {
  return <ToastContext.Provider value={value}>{children}</ToastContext.Provider>
}

export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used within ToastProvider')
  return ctx
}

/** กล่องยืนยันก่อนลบ ใช้แทน window.confirm */
export async function confirmDanger(title: string, confirmText = 'ลบ'): Promise<boolean> {
  const result = await Swal.fire({
    title,
    icon: 'warning',
    showCancelButton: true,
    confirmButtonText: confirmText,
    cancelButtonText: 'ยกเลิก',
    confirmButtonColor: '#e5484d',
    focusCancel: true,
    reverseButtons: true,
  })
  return result.isConfirmed
}
