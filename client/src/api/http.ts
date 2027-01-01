/** ที่อยู่ของ backend ตั้งผ่าน VITE_API_URL ได้ (ดู .env.example) */
export const API_URL: string = import.meta.env.VITE_API_URL ?? 'http://localhost:5000'

const TOKEN_KEY = 'playlearn_token'
const STUDENT_KEY = 'playlearn_token_student'
export const AUTH_EXPIRED_EVENT = 'playlearn-auth-expired'

export const getToken = () => localStorage.getItem(TOKEN_KEY)
/** student = บัญชีนักเรียน ใช้ API ของครูไม่ได้ (ชุดคำถามของนักเรียนยังเก็บในเครื่อง) */
export function setToken(token: string | null, student = false) {
  if (token) localStorage.setItem(TOKEN_KEY, token)
  else localStorage.removeItem(TOKEN_KEY)
  if (token && student) localStorage.setItem(STUDENT_KEY, '1')
  else localStorage.removeItem(STUDENT_KEY)
}
export const isStudentToken = () => localStorage.getItem(STUDENT_KEY) === '1'

export class ApiError extends Error {
  /** errors = รายการแถวที่ผิดตอนนำเข้าไฟล์ */
  constructor(public status: number, message: string, public errors?: { row: number; message: string }[]) {
    super(message)
  }
}

async function request(path: string, options: { method?: string; body?: unknown }): Promise<Response> {
  const { method = 'GET', body } = options
  const token = getToken()
  const headers: Record<string, string> = {}
  if (token) headers.Authorization = `Bearer ${token}`

  // ไฟล์ (รูปภาพ) ส่งตรงๆ นอกนั้นส่งเป็น JSON
  let payload: BodyInit | undefined
  if (body instanceof Blob) {
    headers['Content-Type'] = body.type || 'application/octet-stream'
    payload = body
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
    payload = JSON.stringify(body)
  }

  let response: Response
  try {
    response = await fetch(`${API_URL}${path}`, { method, headers, body: payload })
  } catch {
    throw new ApiError(0, 'เชื่อมต่อ server ไม่ได้')
  }

  if (!response.ok) {
    const data = await response.json().catch(() => ({}))
    // token หมดอายุ (server ตั้งไว้ 1 วัน) หรือบัญชีถูกระงับ ให้ออกจากระบบ
    const suspended = response.status === 403 && data.message === 'Account is suspended'
    if (token && (response.status === 401 || suspended)) window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT))
    throw new ApiError(response.status, THAI_MESSAGES[data.message] ?? data.message ?? `คำขอล้มเหลว (${response.status})`, data.errors)
  }
  return response
}

/** ข้อความจาก server ที่ครูมีโอกาสเจอ แสดงเป็นภาษาไทย */
const THAI_MESSAGES: Record<string, string> = {
  'Homework not found': 'ไม่พบการบ้าน รหัสไม่ถูกต้องหรือถูกลบแล้ว',
  'Homework is closed': 'การบ้านนี้ปิดรับแล้ว',
  'This name is already used in this homework': 'มีคนใช้ชื่อนี้ทำการบ้านแล้ว ใช้ชื่ออื่น หรือทำต่อจากเครื่องเดิม',
  'Homework is full': 'การบ้านนี้มีผู้ทำเต็มแล้ว',
  'Question set has no questions': 'ชุดคำถามนี้ยังไม่มีคำถาม',
  'Too many requests, please try again later': 'ส่งคำขอถี่เกินไป รอสักครู่แล้วลองใหม่',
  'Account is suspended': 'บัญชีนี้ถูกระงับ',
  'User has a game in progress': 'ผู้ใช้กำลังมีเกมที่เล่นอยู่ ให้ปิดห้องก่อนแล้วค่อยลบ',
  "User's question sets are used by other teachers' rooms": 'ครูคนอื่นเคยเปิดห้องด้วยชุดคำถามของผู้ใช้นี้ จึงลบไม่ได้ ใช้การระงับแทน',
  'This question set was blocked by an admin': 'ชุดคำถามนี้ถูกแอดมินถอด ใช้เล่นไม่ได้',
  'This question set was removed from public by an admin': 'ชุดคำถามนี้ถูกแอดมินถอด เปิดเป็นสาธารณะไม่ได้',
}

export async function api<T>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const response = await request(path, options)
  return (await response.json().catch(() => ({}))) as T
}

/** ดาวน์โหลดไฟล์จาก endpoint ที่ต้องแนบ token */
export const apiFile = async (path: string) => (await request(path, {})).blob()

export const errorMessage = (error: unknown) => (error instanceof Error ? error.message : 'เกิดข้อผิดพลาด')

/** server เก็บรูปเป็น path เช่น /uploads/xxx.jpg */
export const assetUrl = (path?: string | null) =>
  path ? (path.startsWith('/') ? `${API_URL}${path}` : path) : undefined
