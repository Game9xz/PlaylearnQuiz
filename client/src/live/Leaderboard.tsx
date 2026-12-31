import type { Standing } from '../api/rooms'

const MEDALS = ['🥇', '🥈', '🥉']

export default function Leaderboard({ rows, currentId, unit = 'คะแนน' }: { rows: Standing[]; currentId?: number | string; unit?: string }) {
  return (
    <div className="standings">
      <h2 className="h2 standings-title">🏅 อันดับผู้เล่น</h2>
      <ol className="standings-list">
        {rows.map((row) => {
          const isCurrent = String(row.room_player_id) === String(currentId)
          return (
            <li
              key={row.room_player_id}
              className={`standing-row${isCurrent ? ' is-current' : ''}${row.rank <= 3 ? ` top-${row.rank}` : ''}`}
            >
              <span className="standing-rank">{MEDALS[row.rank - 1] ?? row.rank}</span>
              <div className="standing-info">
                <span className="standing-name">
                  {row.player_name}
                  {isCurrent && <em className="standing-you">คุณ</em>}
                </span>
                {row.note && <small className="muted">{row.note}</small>}
              </div>
              <span className="standing-score">{row.total_score}<small>{unit}</small></span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
