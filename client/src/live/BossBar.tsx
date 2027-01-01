import type { Boss } from './boss'
import Icon from '../components/Icon'

/** หลอดเลือดบอส วางด้านล่างของฉาก */
export default function BossBar({ boss }: { boss: Boss }) {
  return (
    <div className="boss-bar">
      <span style={{ width: `${(boss.hp / Math.max(1, boss.max_hp)) * 100}%` }} />
      <strong><Icon name="skull" /> บอส {boss.hp.toLocaleString()} / {boss.max_hp.toLocaleString()}</strong>
    </div>
  )
}
