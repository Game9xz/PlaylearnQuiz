import { io } from 'socket.io-client'
import { API_URL } from './http'

/** ครูส่ง token มาด้วย ผู้เล่นไม่ต้อง (ยืนยันตัวตนตอน join-room) */
export const createSocket = (token?: string | null) => io(API_URL, { auth: token ? { token } : {} })
