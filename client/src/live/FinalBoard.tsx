import type { Standing } from '../api/rooms'

const FACES = ['fox', 'panda', 'cat', 'bunny', 'lion', 'frog', 'tiger', 'shark', 'wolf', 'unicorn', 'dragon', 'bot']
/** รูปผูกกับผู้เล่น จอครูกับจอนักเรียนจึงได้ตัวเดียวกัน */
export const face = (id: Standing['room_player_id']) => `/game-art/chibi-${FACES[(Number(id) || 0) % FACES.length]}.png`

/** อันดับตอนจบเกม: สามอันดับแรกเป็นวงกลม ที่เหลือเป็นตาราง meId = เน้นแถวของตัวเอง */
export default function FinalBoard({ rows, unit = 'คะแนน', meId }: {
  rows: Standing[]
  unit?: string
  meId?: number | string
}) {
  const isMe = (row: Standing) => String(row.room_player_id) === String(meId)
  return (
    <section className="fb">
      <div className="fb-top">
        {rows.slice(0, 3).map((row, index) => (
          <div key={row.room_player_id} className={`fb-champ p${index + 1}${isMe(row) ? ' is-me' : ''}`}>
            {index === 0 && (
              <svg className="fb-crown" viewBox="0 0 48 36" aria-hidden="true">
                <path d="M4 32 L2 8 L14 18 L24 2 L34 18 L46 8 L44 32 Z" fill="#ffcc33" stroke="#e09a00" strokeWidth="2" strokeLinejoin="round" />
              </svg>
            )}
            <div className="fb-portrait">
              <img src={face(row.room_player_id)} alt="" />
              <b>{row.rank}</b>
            </div>
            <div className="fb-name">{row.player_name}{isMe(row) && ' (คุณ)'}</div>
            <div className="fb-points">{row.total_score} {unit}</div>
            {row.note && <div className="fb-points">{row.note}</div>}
          </div>
        ))}
      </div>
      {rows.length > 3 && (
        <>
          <div className="fb-head"><span>อันดับ</span><span>ผู้เล่น</span><span>{unit}</span></div>
          <ol className="fb-list">
            {rows.slice(3).map((row) => (
              <li key={row.room_player_id} className={isMe(row) ? 'fb-line is-me' : 'fb-line'}>
                <span>{row.rank}</span>
                <img src={face(row.room_player_id)} alt="" />
                <span className="fb-who">{row.player_name}{isMe(row) && ' (คุณ)'}{row.note && <small>{row.note}</small>}</span>
                <span className="fb-score">{row.total_score} <small>{unit}</small></span>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  )
}
