import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import Button from '../components/Button'
import { useAuth } from '../context/AuthContext'
import Icon from '../components/Icon'

export default function Welcome() {
  const navigate = useNavigate()
  const { user } = useAuth()

  useEffect(() => {
    if (user) navigate('/dashboard', { replace: true })
  }, [user, navigate])

  return (
    <div className="blooket-landing home-page">
      <nav className="blooket-nav">
        <div className="blooket-logo" onClick={() => navigate('/')}>PlayLearn</div>
        <div className="row" style={{ gap: 12 }}>
          <Button variant="light" onClick={() => navigate('/join')}>เข้าร่วมเกม</Button>
          <Button variant="light" onClick={() => navigate('/login')}>เข้าสู่ระบบ</Button>
        </div>
      </nav>

      <main className="landing-main">
        <section className="blooket-hero">
          <div className="hero-visual">
            <span className="hero-float hero-float-star" aria-hidden="true"><Icon name="star" /></span>
            <span className="hero-float hero-float-game" aria-hidden="true"><Icon name="sports_esports" /></span>
            <div className="hero-mascot">
              <img className="hero-owl" src="/game-art/owl-teacher.svg" alt="นกฮูกมาสคอตของ PlayLearn" />
            </div>
            <span className="hero-float hero-float-book" aria-hidden="true"><Icon name="menu_book" /></span>
          </div>
          <div className="hero-content">
            <span className="hero-kicker">เล่น · เรียนรู้ · เติบโต</span>
            <h1>เกมการเรียนรู้<br />สนุก ฟรี สำหรับทุกคน!</h1>
            <p className="hero-description">
              เปลี่ยนทุกบทเรียนให้เป็นเกม สร้างแบบทดสอบ เล่นด้วยกัน แล้วฉลองทุกชัยชนะ
            </p>
            <Button variant="cyan" size="lg" onClick={() => navigate('/role-select')}>
              สมัครสมาชิก
            </Button>
            <p className="hero-footer">เล่นและเรียนรู้ไปด้วยกัน!</p>
          </div>
        </section>

        <section className="landing-features" aria-label="จุดเด่นของ PlayLearn">
          <article className="landing-feature-card">
            <span className="landing-feature-icon" aria-hidden="true"><Icon name="sports_esports" /></span>
            <div>
              <h2>เล่นด้วยกัน</h2>
              <p>เข้าเกมสดแล้วเรียนรู้ไปเป็นทีม</p>
            </div>
          </article>
          <article className="landing-feature-card">
            <span className="landing-feature-icon" aria-hidden="true"><Icon name="menu_book" /></span>
            <div>
              <h2>สร้างและค้นพบ</h2>
              <p>สร้างชุดคำถามหรือลองหัวข้อใหม่ๆ</p>
            </div>
          </article>
          <article className="landing-feature-card">
            <span className="landing-feature-icon" aria-hidden="true"><Icon name="face" /></span>
            <div>
              <h2>เลือกตัวละคร</h2>
              <p>เลือกตัวโปรดแล้วไต่อันดับคะแนน</p>
            </div>
          </article>
        </section>
      </main>
    </div>
  )
}
