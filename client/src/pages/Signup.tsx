import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../components/Toast'
import { errorMessage } from '../api/http'
import type { Role } from '../types'
import Icon from '../components/Icon'

type BirthDateParts = { day: string; month: string; year: string }

const MONTHS = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
]
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export default function Signup() {
  const location = useLocation()
  const navigate = useNavigate()
  const { register } = useAuth()
  const { toast } = useToast()

  const role = ((location.state as { role?: Role } | null)?.role ?? 'teacher') as Role
  const isTeacher = role === 'teacher'

  const [step, setStep] = useState(1)
  const [birthDate, setBirthDate] = useState<BirthDateParts>({ day: '', month: '', year: '' })
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [school, setSchool] = useState('')
  const [studentId, setStudentId] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)

  const currentYear = new Date().getFullYear()
  const years = Array.from({ length: currentYear - 1899 }, (_, index) => currentYear - index)
  const daysInMonth = birthDate.month
    ? new Date(Number(birthDate.year) || 2000, Number(birthDate.month), 0).getDate()
    : 31

  const updateBirthDate = (field: keyof BirthDateParts, value: string) => {
    setBirthDate((current) => {
      const updated = { ...current, [field]: value }
      if (updated.month && updated.day) {
        const maxDay = new Date(Number(updated.year) || 2000, Number(updated.month), 0).getDate()
        if (Number(updated.day) > maxDay) updated.day = ''
      }
      return updated
    })
  }

  const continueToNextStep = () => {
    if (step === 1) {
      const { day, month, year } = birthDate
      const parsedDate = new Date(Number(year), Number(month) - 1, Number(day))
      const isValidDate =
        Boolean(day && month && year) &&
        parsedDate.getFullYear() === Number(year) &&
        parsedDate.getMonth() === Number(month) - 1 &&
        parsedDate.getDate() === Number(day) &&
        parsedDate <= new Date()
      if (!isValidDate) {
        toast('กรุณาเลือกวันเดือนปีเกิดให้ถูกต้อง')
        return
      }
      setStep(2)
      return
    }

    const normalizedEmail = email.trim().toLowerCase()
    if (!EMAIL_PATTERN.test(normalizedEmail)) {
      toast('กรุณากรอกอีเมลให้ถูกต้อง')
      return
    }
    setEmail(normalizedEmail)
    setStep(3)
  }

  const birthDateValue = () =>
    `${birthDate.year}-${birthDate.month.padStart(2, '0')}-${birthDate.day.padStart(2, '0')}`

  const submit = async () => {
    if (name.trim().length < 3 || name.trim().length > 50) {
      toast('ชื่อผู้ใช้ต้องมี 3–50 ตัวอักษร')
      return
    }
    if (password.length < 8) {
      toast('รหัสผ่านต้องมีอย่างน้อย 8 ตัว')
      return
    }
    setBusy(true)
    try {
      await register({
        username: name.trim(),
        email: email.trim().toLowerCase(),
        password,
        role: isTeacher ? 'teacher' : 'student',
        dateOfBirth: birthDateValue(),
        school: isTeacher ? school.trim() || undefined : undefined,
        studentId: isTeacher ? undefined : studentId.trim() || undefined,
      })
      toast('สมัครสำเร็จ!')
      navigate('/dashboard', { replace: true })
    } catch (error) {
      toast(errorMessage(error))
      setBusy(false)
    }
  }

  return (
    <main className="login-page">
      <form
        className="login-card"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          if (step < 3) continueToNextStep()
          else if (!busy) void submit()
        }}
      >
        <div className="login-head">
          <Link to="/" className="login-logo">PlayLearn</Link>
          <h1>สมัครสมาชิก</h1>
          <p>ขั้นตอน {step} จาก 3</p>
          <span className="signup-role">{isTeacher ? 'คุณครู' : 'นักเรียน'}</span>
        </div>
        <div className="signup-steps" aria-hidden="true">
          {[1, 2, 3].map((n) => <i key={n} className={n <= step ? 'done' : ''} />)}
        </div>

        {step === 1 ? (
          <>
            <label>วันเดือนปีเกิด</label>
            <div className="signup-date">
              <select aria-label="วันเกิด" value={birthDate.day} onChange={(e) => updateBirthDate('day', e.target.value)}>
                <option value="">วัน</option>
                {Array.from({ length: daysInMonth }, (_, index) => index + 1).map((day) => (
                  <option key={day} value={day}>{day}</option>
                ))}
              </select>
              <select aria-label="เดือนเกิด" value={birthDate.month} onChange={(e) => updateBirthDate('month', e.target.value)}>
                <option value="">เดือน</option>
                {MONTHS.map((month, index) => (
                  <option key={month} value={index + 1}>{month}</option>
                ))}
              </select>
              <select aria-label="ปีเกิด ค.ศ." value={birthDate.year} onChange={(e) => updateBirthDate('year', e.target.value)}>
                <option value="">ปี ค.ศ.</option>
                {years.map((year) => <option key={year} value={year}>{year}</option>)}
              </select>
            </div>
            <p className="signup-help">เลือกปี ค.ศ. และต้องไม่เป็นวันที่ในอนาคต</p>
          </>
        ) : step === 2 ? (
          <>
            <label htmlFor="signup-email">อีเมล</label>
            <input id="signup-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@gmail.com" />
          </>
        ) : (
          <>
            <label htmlFor="signup-username">ชื่อผู้ใช้</label>
            <input id="signup-username" autoComplete="username" value={name} onChange={(e) => setName(e.target.value)} placeholder={isTeacher ? 'เช่น kru.somsak' : 'เช่น student123'} />

            <label htmlFor="signup-extra">{isTeacher ? 'โรงเรียน / มหาลัย' : 'รหัสนักเรียน'} <small>(ไม่จำเป็น)</small></label>
            {isTeacher ? (
              <input id="signup-extra" value={school} onChange={(e) => setSchool(e.target.value)} placeholder="เช่น โรงเรียนหรือมหาวิทยาลัย" />
            ) : (
              <input id="signup-extra" value={studentId} onChange={(e) => setStudentId(e.target.value)} placeholder="รหัส 5-10 หลัก" />
            )}

            <label htmlFor="signup-password">รหัสผ่าน <small>(อย่างน้อย 8 ตัว)</small></label>
            <div className="login-password">
              <input id="signup-password" type={showPassword ? 'text' : 'password'} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
              <button type="button" aria-pressed={showPassword} onClick={() => setShowPassword((value) => !value)}>
                {showPassword ? 'ซ่อน' : 'แสดง'}
              </button>
            </div>
          </>
        )}

        {/* key ต่างกันต่อขั้น กันกดรัวแล้วส่งฟอร์มขั้นถัดไปด้วยปุ่มเดิม */}
        <button key={step} type="submit" className="login-submit" disabled={busy}>
          {step < 3 ? <>ต่อไป <Icon name="arrow_forward" /></> : 'ยืนยันสมัคร'}
        </button>

        <p className="login-links">มีบัญชีอยู่แล้ว? <Link to="/login">เข้าสู่ระบบ</Link></p>
        <button type="button" className="login-back" onClick={() => (step === 1 ? navigate('/role-select') : setStep(step - 1))}>
          <Icon name="arrow_back" /> {step === 1 ? 'เลือกบทบาทใหม่' : 'ย้อนกลับ'}
        </button>
      </form>
    </main>
  )
}
