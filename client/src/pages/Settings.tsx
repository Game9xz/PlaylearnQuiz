import { Link, useNavigate } from 'react-router-dom'
import Shell from '../components/Shell'
import Button from '../components/Button'
import { profileSrc } from '../live/avatars'
import { useAuth } from '../context/AuthContext'
import Icon from '../components/Icon'

const SETTINGS_ITEMS = [
  { id: 'profile', label: 'Profile', icon: 'person' },
  { id: 'edit-info', label: 'Edit Info', icon: 'edit' },
  { id: 'social', label: 'Social', icon: 'share' },
  { id: 'support', label: 'Support', icon: 'support_agent' },
  { id: 'privacy', label: 'Privacy', icon: 'lock' },
]

export default function Settings() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const joinedAt = user?.joinedAt ? new Date(user.joinedAt) : null
  const joinedLabel = joinedAt && !Number.isNaN(joinedAt.getTime())
    ? joinedAt.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
    : 'ไม่ระบุ'

  return (
    <Shell title="Settings">
      <div className="settings-page">
        <nav className="settings-list" aria-label="Settings sections">
          {SETTINGS_ITEMS.map((item) => (
            <a className="settings-item" key={item.id} href={`#settings-${item.id}`}>
              <span className="settings-item-icon" aria-hidden="true"><Icon name={item.icon} /></span>
              <span>{item.label}</span>
            </a>
          ))}
        </nav>
        <div className="settings-sections">
          {SETTINGS_ITEMS.map((item) => (
            <section
              className="settings-section"
              id={`settings-${item.id}`}
              key={item.id}
              aria-labelledby={`settings-heading-${item.id}`}
            >
              <h2 id={`settings-heading-${item.id}`}>
                <span aria-hidden="true"><Icon name={item.icon} /></span> {item.label}
              </h2>
              {item.id === 'profile' && user && (
                <div className="settings-profile-content">
                  <div className="settings-who">
                    <img src={profileSrc(user.id)} alt="" />
                    <div>
                      <strong>{user.name}</strong>
                      <span className={`pill ${user.role}`}>
                        <Icon name={user.role === 'teacher' ? 'co_present' : 'school'} />
                        {user.role === 'teacher' ? 'คุณครู' : 'นักเรียน'}
                      </span>
                    </div>
                  </div>
                  <dl className="settings-profile-details">
                    <div><dt>Username</dt><dd>{user.name}</dd></div>
                    <div><dt>Email</dt><dd>{user.email || 'ไม่ระบุ'}</dd></div>
                    <div><dt>Dashboard Layout</dt><dd>{user.role === 'teacher' ? 'Teacher' : 'Student'}</dd></div>
                    <div><dt>Joined</dt><dd>{joinedLabel}</dd></div>
                  </dl>
                  {/* จอมือถือซ่อน Logout ใน sidebar จึงต้องมีปุ่มที่นี่ */}
                  <div className="settings-logout">
                    <Button variant="danger" block onClick={() => { logout(); navigate('/', { replace: true }) }}>
                      <Icon name="logout" /> ออกจากระบบ
                    </Button>
                  </div>
                </div>
              )}
              {item.id === 'edit-info' && user && (
                <nav className="settings-edit-actions" aria-label="Edit account information">
                  <Link to="/settings/edit-info/change-name">Change Name</Link>
                  <Link to="/settings/edit-info/switch-layout">
                    Switch to {user.role === 'teacher' ? 'Student' : 'Teacher'} Layout
                  </Link>
                  <Link to="/settings/edit-info/request-password-reset">Request Password Reset</Link>
                  <Link to="/settings/edit-info/change-email">Change Email</Link>
                  <Link className="settings-edit-delete" to="/settings/edit-info/delete-account">
                    Permanently Delete Account
                  </Link>
                </nav>
              )}
              {item.id === 'social' && (
                <div className="settings-social-list" aria-label="PlayLearn social accounts">
                  <div><span className="settings-social-icon">f</span><span>Facebook</span><span>@PlayLearn</span></div>
                  <div><span className="settings-social-icon"><Icon name="photo_camera" /></span><span>Instagram</span><span>@PlayLearn</span></div>
                  <div><span className="settings-social-icon"><Icon name="smart_display" /></span><span>YouTube</span><span>@PlayLearn</span></div>
                  <div><span className="settings-social-icon">𝕏</span><span>X</span><span>@PlayLearn</span></div>
                  <div><span className="settings-social-icon"><Icon name="music_note" /></span><span>TikTok</span><span>@PlayLearn</span></div>
                </div>
              )}
              {item.id === 'support' && (
                <div className="settings-support-contact">
                  <p>Contact us at:</p>
                  <a href="mailto:patthanunphu.j@ku.th">patthanunphu.j@ku.th</a>
                  <span className="settings-support-secondary">peeranat.sam@.ku.th</span>
                </div>
              )}
              {item.id === 'privacy' && (
                <nav className="settings-privacy-actions" aria-label="Privacy documents">
                  <Link to="/legal/privacy-policy">Privacy Policy</Link>
                  <Link to="/legal/terms-of-service">Terms of Service</Link>
                </nav>
              )}
            </section>
          ))}
        </div>
      </div>
    </Shell>
  )
}
