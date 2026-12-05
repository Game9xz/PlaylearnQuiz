import Shell from '../components/Shell'

const SETTINGS_ITEMS = [
  { id: 'profile', label: 'Profile', icon: '👤' },
  { id: 'edit-info', label: 'Edit Info', icon: '✎' },
  { id: 'social', label: 'Social', icon: '☁' },
  { id: 'support', label: 'Support', icon: '❔' },
  { id: 'privacy', label: 'Privacy', icon: '🔒' },
]

export default function Settings() {
  return (
    <Shell title="Settings">
      <div className="settings-page">
        <nav className="settings-list" aria-label="Settings sections">
          {SETTINGS_ITEMS.map((item) => (
            <a className="settings-item" key={item.id} href={`#settings-${item.id}`}>
              <span className="settings-item-icon" aria-hidden="true">{item.icon}</span>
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
                <span aria-hidden="true">{item.icon}</span> {item.label}
              </h2>
            </section>
          ))}
        </div>
      </div>
    </Shell>
  )
}
