import type { Boss } from './boss'
import Icon from '../components/Icon'

/** ผลแพ้ชนะตอนจบเกม coop boss */
export default function BossOutcome({ boss }: { boss: Boss }) {
  return (
    <div style={{ textAlign: 'center' }}>
      <h2 className="h2"><Icon name={boss.defeated ? 'celebration' : 'sentiment_very_dissatisfied'} /> {boss.defeated ? 'ชนะ! ปราบบอสสำเร็จ' : 'แพ้ บอสยังไม่ล้ม'}</h2>
      {!boss.defeated && <p className="muted">HP บอสเหลือ {boss.hp.toLocaleString()} / {boss.max_hp.toLocaleString()}</p>}
    </div>
  )
}
