import { useNavigate } from 'react-router-dom'
import Shell from '../components/Shell'
import Button from '../components/Button'
import Icon from '../components/Icon'
import { profileSrc } from '../live/avatars'
import { useAuth } from '../context/AuthContext'
import { getGameHistory } from '../utils/history'

export default function Profile() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  if (!user) return null

  const joinedAt = user.joinedAt ? new Date(user.joinedAt) : null
  const joinedLabel = joinedAt && !Number.isNaN(joinedAt.getTime())
    ? joinedAt.toLocaleDateString('th-TH', { year: 'numeric', month: 'long', day: 'numeric' })
    : 'ไม่ระบุ'
  const playedGames = getGameHistory().filter((entry) =>
    entry.players.some((player) => player.id === user.id || player.name === user.name),
  )
  const totals = playedGames.reduce((result, entry) => {
    const player = entry.players.find((item) => item.id === user.id || item.name === user.name)
    return {
      correct: result.correct + (player?.correctAnswers ?? 0),
      answered: result.answered + (player?.totalAnswered ?? 0),
      score: result.score + (player?.score ?? 0),
    }
  }, { correct: 0, answered: 0, score: 0 })
  const accuracy = totals.answered > 0 ? Math.round((totals.correct / totals.answered) * 100) : 0

  return (
    <Shell title="โปรไฟล์">
      <div className="profile-page">
        <div className="profile-overview">
          <section className="panel profile-identity-card">
            <div className={`profile-avatar ${user.role}`}>
              <img src={profileSrc(user.id)} alt="" />
            </div>
            <h1 className="h1">{user.name}</h1>
            <span className={`pill ${user.role}`}>
              <Icon name={user.role === 'teacher' ? 'co_present' : 'school'} />
              {user.role === 'teacher' ? 'คุณครู' : 'นักเรียน'}
            </span>
            {(user.school || user.subject || user.studentId) && (
              <div className="profile-tags">
                {user.subject && <span className="pill"><Icon name="menu_book" /> {user.subject}</span>}
                {user.school && <span className="pill"><Icon name="apartment" /> {user.school}</span>}
                {user.studentId && <span className="pill"><Icon name="badge" /> รหัส {user.studentId}</span>}
              </div>
            )}
          </section>

          <section className="panel profile-account-card">
            <h2 className="h2"><Icon name="person" /> Profile</h2>
            <dl className="profile-details-list">
              <div><dt>Username</dt><dd>{user.name}</dd></div>
              <div><dt>Email</dt><dd>{user.email || 'ไม่ระบุ'}</dd></div>
              <div><dt>Dashboard Layout</dt><dd>{user.role === 'teacher' ? 'Teacher' : 'Student'}</dd></div>
              <div><dt>Joined</dt><dd>{joinedLabel}</dd></div>
            </dl>
            <div className="profile-status-pills">
              <span className="profile-active-status"><Icon name="check_circle" /> Active</span>
            </div>
          </section>
        </div>

        <section className="profile-stat-grid" aria-label="สถิติการเล่น">
          <article className="profile-stat-card">
            <span className="profile-stat-icon"><Icon name="sports_esports" /></span>
            <span className="profile-stat-label">เกมที่เล่นจบ</span>
            <strong>{playedGames.length}</strong>
          </article>
          <article className="profile-stat-card">
            <span className="profile-stat-icon"><Icon name="check_circle" /></span>
            <span className="profile-stat-label">ตอบถูก</span>
            <strong>{totals.correct}</strong>
          </article>
          <article className="profile-stat-card">
            <span className="profile-stat-icon"><Icon name="target" /></span>
            <span className="profile-stat-label">ความแม่นยำ</span>
            <strong>{accuracy}%</strong>
          </article>
          <article className="profile-stat-card">
            <span className="profile-stat-icon"><Icon name="star" /></span>
            <span className="profile-stat-label">คะแนนสะสม</span>
            <strong>{totals.score.toLocaleString()}</strong>
          </article>
        </section>

        <div className="profile-logout">
          <Button variant="danger" block onClick={() => { logout(); navigate('/', { replace: true }) }}>
            <Icon name="logout" /> ออกจากระบบ
          </Button>
        </div>
      </div>
    </Shell>
  )
}
