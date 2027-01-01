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
    <div className="blooket-landing">
      <nav className="blooket-nav">
        <div className="blooket-logo" onClick={() => navigate('/')}>PlayLearn</div>
        <div className="row" style={{ gap: 12 }}>
          <Button variant="light" onClick={() => navigate('/join')}>Join</Button>
          <Button variant="light" onClick={() => navigate('/login')}>Log in</Button>
        </div>
      </nav>

      <main className="landing-main">
        <section className="blooket-hero">
          <div className="hero-visual">
            <span className="hero-float hero-float-star" aria-hidden="true"><Icon name="star" /></span>
            <span className="hero-float hero-float-game" aria-hidden="true"><Icon name="sports_esports" /></span>
            <div className="hero-mascot">
              <img className="hero-owl" src="/owl-mascot.png" alt="PlayLearn owl mascot" />
            </div>
            <span className="hero-float hero-float-book" aria-hidden="true"><Icon name="menu_book" /></span>
          </div>
          <div className="hero-content">
            <span className="hero-kicker">PLAY · LEARN · GROW</span>
            <h1>Fun, free, educational games for everyone!</h1>
            <p className="hero-description">
              Turn every lesson into a game. Create quizzes, play together, and celebrate every win.
            </p>
            <Button variant="cyan" size="lg" onClick={() => navigate('/role-select')}>
              Sign up
            </Button>
            <p className="hero-footer">Play &amp; Learn Together!</p>
          </div>
        </section>

        <section className="landing-features" aria-label="PlayLearn features">
          <article className="landing-feature-card">
            <span className="landing-feature-icon" aria-hidden="true"><Icon name="sports_esports" /></span>
            <div>
              <h2>Play together</h2>
              <p>Jump into live games and learn as a team.</p>
            </div>
          </article>
          <article className="landing-feature-card">
            <span className="landing-feature-icon" aria-hidden="true"><Icon name="menu_book" /></span>
            <div>
              <h2>Create and discover</h2>
              <p>Make question sets or explore new topics.</p>
            </div>
          </article>
          <article className="landing-feature-card">
            <span className="landing-feature-icon" aria-hidden="true"><Icon name="face" /></span>
            <div>
              <h2>Pick your character</h2>
              <p>Choose a character and climb the leaderboard.</p>
            </div>
          </article>
        </section>
      </main>
    </div>
  )
}
