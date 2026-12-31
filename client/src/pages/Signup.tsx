import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import Button from '../components/Button'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../components/Toast'
import { errorMessage } from '../api/http'
import type { Role } from '../types'

type BirthDateParts = { day: string; month: string; year: string }

const MONTHS = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
]
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export default function Signup() {
  const location = useLocation()
  const navigate = useNavigate()
  const { signup, registerTeacher } = useAuth()
  const { toast } = useToast()

  const role = ((location.state as { role?: Role } | null)?.role ?? 'teacher') as Role
  const isTeacher = role === 'teacher'

  const [step, setStep] = useState(1)
  const [birthDate, setBirthDate] = useState<BirthDateParts>({ day: '', month: '', year: '' })
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [school, setSchool] = useState('')
  const [studentId, setStudentId] = useState('')
  const [pin, setPin] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)

  const accent = isTeacher
    ? { bg: 'linear-gradient(135deg,#b294ff 0%,#8e63ff 100%)', btn: 'var(--teacher)', soft: '#efe9ff' }
    : { bg: 'linear-gradient(135deg,#ffb199 0%,#ff7a45 100%)', btn: 'var(--student)', soft: '#fff0e8' }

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

  const submitTeacher = async () => {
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
      await registerTeacher({
        username: name.trim(),
        email: email.trim().toLowerCase(),
        password,
        dateOfBirth: birthDateValue(),
        school: school.trim() || undefined,
      })
      toast('สมัครสำเร็จ! ได้รับ 50 🪙')
      navigate('/dashboard', { replace: true })
    } catch (error) {
      toast(errorMessage(error))
      setBusy(false)
    }
  }

  const submit = () => {
    if (isTeacher) {
      void submitTeacher()
      return
    }
    if (!name.trim()) {
      toast('กรุณากรอกชื่อ')
      return
    }
    if (pin.length !== 4) {
      toast('PIN ต้องเป็นตัวเลข 4 หลัก')
      return
    }
    signup({
      name: name.trim(),
      email: email.trim().toLowerCase(),
      dateOfBirth: birthDateValue(),
      role,
      studentId: studentId.trim() || undefined,
      pin,
    })
    toast('สมัครสำเร็จ! ได้รับ 50 🪙')
    navigate('/dashboard', { replace: true })
  }

  return (
    <div className="blooket-landing">
      <nav className="blooket-nav">
        <div className="blooket-logo" onClick={() => navigate('/')}>PlayLearn</div>
      </nav>
      <div
        style={{
          flex: 1,
          padding: '40px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <div
          className="signup-card"
          style={{ overflow: 'hidden', padding: 0, maxWidth: 480 }}
        >
          {/* Header band */}
          <div
            style={{
              background: accent.bg,
              padding: '32px 28px 26px',
              borderBottom: '3px solid var(--line)',
              textAlign: 'center',
              color: '#fff',
            }}
          >
            <div style={{ fontSize: 64, marginBottom: 8 }}>{isTeacher ? '👩‍🏫' : '🧑‍🎓'}</div>
            <h1 className="h1" style={{ color: '#fff', margin: 0, fontSize: 28 }}>
              สมัครสมาชิก {isTeacher ? 'คุณครู/อาจารย์' : 'นักเรียน/นิสิต'}
            </h1>
            <p style={{ color: 'rgba(255,255,255,0.92)', margin: '8px 0 0', fontSize: 14, fontWeight: 700 }}>
              {isTeacher
                ? 'สร้างชุดคำถาม จัดการห้องเรียน และเปิดเกมสด'
                : 'เข้าห้องด้วยรหัส เก็บ Coins และปลดล็อกสกิน'}
            </p>
          </div>

          {/* Form body */}
          <div className="stack" style={{ padding: 24 }}>
            <div className="signup-step-progress">
              <span>ขั้นตอน {step} จาก 3</span>
              <strong>{['วันเดือนปีเกิด', 'อีเมล', 'ชื่อผู้ใช้'][step - 1]}</strong>
            </div>

            {step === 1 ? (
              <div>
                <label className="h3">วันเดือนปีเกิด</label>
                <div className="signup-date-grid">
                  <select
                    aria-label="วันเกิด"
                    value={birthDate.day}
                    onChange={(e) => updateBirthDate('day', e.target.value)}
                  >
                    <option value="">วัน</option>
                    {Array.from({ length: daysInMonth }, (_, index) => index + 1).map((day) => (
                      <option key={day} value={day}>{day}</option>
                    ))}
                  </select>
                  <select
                    aria-label="เดือนเกิด"
                    value={birthDate.month}
                    onChange={(e) => updateBirthDate('month', e.target.value)}
                  >
                    <option value="">เดือน</option>
                    {MONTHS.map((month, index) => (
                      <option key={month} value={index + 1}>{month}</option>
                    ))}
                  </select>
                  <select
                    aria-label="ปีเกิด ค.ศ."
                    value={birthDate.year}
                    onChange={(e) => updateBirthDate('year', e.target.value)}
                  >
                    <option value="">ปี ค.ศ.</option>
                    {years.map((year) => <option key={year} value={year}>{year}</option>)}
                  </select>
                </div>
                <p className="signup-step-help">เลือกปี ค.ศ. (คริสต์ศักราช) และต้องไม่เป็นวันที่ในอนาคต</p>
              </div>
            ) : step === 2 ? (
              <div>
                <label className="h3" htmlFor="signup-email">อีเมล / Gmail</label>
                <input
                  id="signup-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@gmail.com"
                />
              </div>
            ) : (
              <>
                <div>
                  <label className="h3" htmlFor="signup-username">ชื่อผู้ใช้ (Username)</label>
                  <input
                    id="signup-username"
                    autoComplete="username"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={isTeacher ? 'เช่น kru.somsak' : 'เช่น student123'}
                  />
                </div>

                {isTeacher ? (
                  <div>
                    <label className="h3">โรงเรียน/มหาลัย (ไม่จำเป็น)</label>
                    <input
                      value={school}
                      onChange={(e) => setSchool(e.target.value)}
                      placeholder="เช่น โรงเรียนหรือมหาวิทยาลัย"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="h3">รหัสนักเรียน/นิสิต (ไม่จำเป็น)</label>
                    <input
                      value={studentId}
                      onChange={(e) => setStudentId(e.target.value)}
                      placeholder="รหัส 5-10 หลัก"
                    />
                  </div>
                )}

                {isTeacher ? (
                <div>
                  <label className="h3" htmlFor="signup-password">รหัสผ่าน (อย่างน้อย 8 ตัว)</label>
                  <input
                    id="signup-password"
                    type="password"
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                  />
                </div>
                ) : (
                <div>
                  <label className="h3">สร้าง PIN 4 หลัก</label>
                  <input
                    className="pin-input"
                    type="password"
                    maxLength={4}
                    inputMode="numeric"
                    value={pin}
                    onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                    placeholder="••••"
                    style={{ textAlign: 'center', letterSpacing: '0.6em', fontSize: 22 }}
                  />
                  <p style={{ fontSize: 12, color: 'var(--muted)', margin: '8px 0 0', fontWeight: 700 }}>
                    ใช้ PIN นี้ในการเข้าสู่ระบบครั้งหน้า
                  </p>
                </div>
                )}
              </>
            )}
          </div>

          {/* Actions */}
          <div style={{ padding: '0 24px 24px' }}>
            <Button
              variant="primary"
              size="lg"
              block
              onClick={step < 3 ? continueToNextStep : submit}
              disabled={busy}
              style={{ background: accent.btn }}
            >
              {step < 3 ? 'ต่อไป →' : '✅ ยืนยันสมัคร'}
            </Button>
            <Button
              variant="light"
              block
              className="mt"
              onClick={() => (step === 1 ? navigate('/role-select') : setStep(step - 1))}
            >
              {step === 1 ? '← ย้อนกลับเลือกบทบาท' : '← ย้อนกลับ'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
