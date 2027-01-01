import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Shell from '../components/Shell'
import { confirmDanger } from '../components/Toast'
import Button from '../components/Button'
import {
  clearGameHistory,
  exportGameHistoryCsv,
  exportGameHistoryJson,
  getGameHistory,
  type GameHistoryEntry,
} from '../utils/history'
import OnlineHistory from '../live/OnlineHistory'
import { usesServerBanks } from '../utils/questionBanks'
import Icon from '../components/Icon'

function formatDuration(seconds = 0): string {
  const minutes = Math.floor(seconds / 60)
  const remainder = seconds % 60
  return `${minutes}:${String(remainder).padStart(2, '0')}`
}

export default function History() {
  const navigate = useNavigate()
  const [entries, setEntries] = useState<GameHistoryEntry[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)

  useEffect(() => {
    setEntries(getGameHistory())
  }, [])

  // ครูที่ login กับ server เห็นเกมออนไลน์ ส่วนรายการในเครื่องคือการบ้านและเกมเก่า
  const online = usesServerBanks()

  const selected = entries.find((entry) => entry.id === selectedId) ?? null

  const handleClear = async () => {
    if (!(await confirmDanger('ล้างประวัติการเล่นทั้งหมด?', 'ล้างประวัติ'))) return
    clearGameHistory()
    setEntries([])
    setSelectedId(null)
  }

  return (
    <Shell title="History">
      <div className="assignment-page history-page">
        <h1 className="h1 assignment-title">History <span aria-hidden="true">ⓘ</span></h1>
        {online && <OnlineHistory />}
        {entries.length === 0 ? (
          !online && <div className="assignment-empty history-empty">
            <div className="history-empty-art" aria-hidden="true"><span><Icon name="bar_chart" /></span><span><Icon name="inbox" /></span></div>
            <p>ยังไม่มีประวัติการเล่น</p>
            <Button variant="cyan" onClick={() => navigate('/banks')}><Icon name="explore" /> Discover Sets</Button>
          </div>
        ) : (
          <div className="panel assignment-table-wrap history-table-wrap">
            <div className="assignment-toolbar">
              <span>{online ? 'รายการในเครื่องนี้' : 'เกมทั้งหมด'} {entries.length}</span>
              <Button size="sm" variant="danger" onClick={handleClear}>ล้างประวัติ</Button>
            </div>
            <table className="assignment-table history-table">
              <thead>
                <tr>
                  <th>เกม / ชุดคำถาม</th>
                  <th>โหมด</th>
                  <th>รหัสห้อง</th>
                  <th>ผู้เล่น</th>
                  <th>เวลาเล่น</th>
                  <th>วันที่จบเกม</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr key={entry.id}>
                    <td><Icon name="sports_esports" /> {entry.bankTitle ?? entry.title}</td>
                    <td>{entry.mode}</td>
                    <td>{entry.code}</td>
                    <td><Icon name="group" /> {entry.playerCount}</td>
                    <td>{formatDuration(entry.durationSeconds)}</td>
                    <td>{new Date(entry.endedAt ?? entry.playedAt).toLocaleString()}</td>
                    <td>
                      <button
                        type="button"
                        className="history-detail-button"
                        onClick={() => setSelectedId(selectedId === entry.id ? null : entry.id)}
                      >
                        {selectedId === entry.id ? 'ปิด' : 'ดูรายละเอียด'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {selected && (
              <div className="history-detail">
                <div className="history-detail-header">
                  <div>
                    <h2 className="h2" style={{ margin: 0 }}>{selected.bankTitle ?? selected.title}</h2>
                    <p className="muted" style={{ margin: '4px 0 0' }}>
                      {selected.mode} · {selected.code} · โฮสต์ {selected.hostName ?? '-'}
                    </p>
                  </div>
                  <div className="history-export-actions">
                    <Button size="sm" variant="secondary" onClick={() => exportGameHistoryJson(selected)}><Icon name="download" /> JSON</Button>
                    <Button size="sm" variant="secondary" onClick={() => exportGameHistoryCsv(selected)}><Icon name="download" /> CSV</Button>
                  </div>
                </div>

                <div className="history-summary-grid">
                  <div className="history-summary-card"><span>ผู้เล่น</span><strong>{selected.players.length}</strong></div>
                  <div className="history-summary-card"><span>คำถาม</span><strong>{selected.questions.length}</strong></div>
                  <div className="history-summary-card"><span>คำตอบที่บันทึก</span><strong>{selected.answerHistory.reduce((total, item) => total + item.answers.length, 0)}</strong></div>
                  <div className="history-summary-card"><span>เวลาเล่น</span><strong>{formatDuration(selected.durationSeconds)}</strong></div>
                </div>

                <h3 className="history-section-title"><Icon name="group" /> ข้อมูลผู้เล่น</h3>
                {selected.players.length === 0 ? (
                  <p className="muted">ไม่มีข้อมูลผู้เล่น</p>
                ) : (
                  <div className="history-player-grid">
                    {selected.players.map((player) => (
                      <div className="history-player-card" key={player.id}>
                        <span className="history-player-avatar"><Icon name="person" /></span>
                        <div>
                          <strong>{player.name}</strong>
                          <div className="muted">คะแนน {player.score} · ตอบถูก {player.correctAnswers}/{player.totalAnswered}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <h3 className="history-section-title"><Icon name="help" /> ชุดคำถามและคำตอบ</h3>
                {selected.questions.length === 0 ? (
                  <p className="muted">ไม่มีข้อมูลชุดคำถามในรายการนี้</p>
                ) : (
                  <div className="history-question-list">
                    {selected.questions.map((question, index) => {
                      const answers = selected.answerHistory.find((item) => item.questionId === question.id)?.answers ?? []
                      return (
                        <div className="history-question-card" key={question.id}>
                          <div className="history-question-head">
                            <strong>ข้อ {index + 1}</strong>
                            <span className="muted">{question.timeLimit} วินาที</span>
                          </div>
                          <p>{question.text}</p>
                          <div className="history-answer-options">
                            {question.answers.map((answer) => <span key={answer.id}>{answer.correct ? <Icon name="check_circle" /> : '•'} {answer.text}</span>)}
                          </div>
                          {answers.length > 0 ? (
                            <div className="history-player-answers">
                              {answers.map((answer) => (
                                <div key={`${answer.playerId}-${answer.answeredAt}`}>
                                  <span>{answer.playerName}</span>
                                  <strong>{answer.selectedAnswerText ?? 'ไม่ระบุคำตอบ'}</strong>
                                  <b className={answer.correct ? 'answer-correct' : 'answer-wrong'}>{answer.correct ? 'ถูก' : 'ผิด'}</b>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <p className="muted" style={{ margin: '10px 0 0' }}>ยังไม่มีประวัติคำตอบรายผู้เล่น</p>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </Shell>
  )
}
