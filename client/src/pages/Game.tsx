import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import Shell from '../components/Shell'
import Button from '../components/Button'
import { useAuth } from '../context/AuthContext'
import { GAME_MODES } from '../data/mockData'
import { useGameEngine } from '../game/useGameEngine'
import GameStage from '../game/GameStage'
import {
  buildInsights,
  buildStandings,
  buildTeamStandings,
  gameReward,
  rankBadge,
  saveGameHistory,
} from '../game/results'
import type { GameResult, LaunchState } from '../game/types'

export default function Game() {
  const location = useLocation()
  const navigate = useNavigate()
  const { addCoins, user } = useAuth()
  const launch = location.state as LaunchState | null
  const { engine, state } = useGameEngine(launch)
  const [reward, setReward] = useState(0)
  const historySaved = useRef(false)
  const rewardGranted = useRef(false)

  useEffect(() => {
    if (!launch) navigate('/host', { replace: true })
  }, [launch, navigate])

  const result = state?.result ?? null

  useEffect(() => {
    if (!result || !launch || historySaved.current) return
    historySaved.current = true
    const modeName = GAME_MODES.find((mode) => mode.id === launch.mode)?.name ?? 'Classic'
    try {
      saveGameHistory(launch, result, modeName)
    } catch (error) {
      console.error('Unable to save game history.', error)
    }
  }, [result, launch])

  useEffect(() => {
    if (!result || !launch || !user || rewardGranted.current) return
    rewardGranted.current = true
    const currentPlayerId = launch.isHost
      ? `host_${launch.hostName}`
      : `player_${launch.playerName ?? 'guest'}`
    const standings = buildStandings(result.players ?? [], currentPlayerId, launch.mode)
    const rankIndex = standings.findIndex((entry) => entry.id === currentPlayerId)
    const coins = gameReward(rankIndex)
    setReward(coins)
    addCoins(coins)
  }, [result, launch, user, addCoins])

  if (!launch) return null

  const modeName = GAME_MODES.find((mode) => mode.id === launch.mode)?.name ?? 'Classic'

  if (result) {
    return <GameResults launch={launch} result={result} reward={reward} modeName={modeName} />
  }

  if (!engine || !state) return null

  return (
    <Shell title={modeName}>
      <GameStage engine={engine} state={state} />
    </Shell>
  )
}

function GameResults({
  launch,
  result,
  reward,
  modeName,
}: {
  launch: LaunchState
  result: GameResult
  reward: number
  modeName: string
}) {
  const navigate = useNavigate()
  const currentPlayerId = launch.isHost
    ? `host_${launch.hostName}`
    : `player_${launch.playerName ?? 'guest'}`
  const standings = buildStandings(result.players ?? [], currentPlayerId, launch.mode)
  const insights = buildInsights(standings, result.questionSummaries ?? [])
  const isTeamGame = launch.mode === 'coop-boss-battle' || launch.settings?.matchType === 'teams'
  const teamStandings = isTeamGame ? buildTeamStandings(standings, launch.players ?? []) : []
  const teamWinner = teamStandings.length > 1 ? teamStandings[0] : null
  const teamTie = teamStandings.length > 1 && teamStandings[0].totalScore === teamStandings[1].totalScore

  return (
    <Shell title="Game Results">
      <div className="panel mode-results game-result">
        <div style={{ fontSize: 64 }}>🏆</div>
        <h1 className="h1">จบเกมแล้ว!</h1>
        <p className="muted">{modeName} · ตอบถูก {result.correctCount}/{result.totalQuestions} ข้อ · คะแนน {result.score}</p>
        {launch.mode === 'goldquest' && <p className="muted">ทองทั้งหมด {result.gold}</p>}
        {launch.mode === 'racing' && <p className="muted">ความคืบหน้า {result.raceProgress}%</p>}
        {launch.mode === 'coop-boss-battle' && <p className="muted">HP บอสเหลือ {result.bossHp}/{result.bossMaxHp} · HP ทีมเหลือ {result.teamHp}</p>}
        {launch.mode === 'tower-defense' && <p className="muted">สร้างป้อม {result.towerCount} ป้อม · เหรียญ {result.towerCoins} · HP ฐาน {result.baseHp}</p>}

        {reward > 0 && (
          <div className="game-reward" role="status">
            <span className="game-reward-icon">🪙</span>
            <div className="game-reward-text">
              <strong>+{reward} Coins</strong>
              <small>รางวัลจากการเล่นครั้งนี้</small>
            </div>
          </div>
        )}

        {standings.length > 0 && (
          <div className="standings">
            <h2 className="h2 standings-title">🏅 อันดับผู้เล่น</h2>
            <ol className="standings-list">
              {standings.map((entry, index) => (
                <li
                  key={entry.id}
                  className={`standing-row${entry.isCurrent ? ' is-current' : ''}${index < 3 ? ` top-${index + 1}` : ''}`}
                >
                  <span className="standing-rank">{rankBadge(index)}</span>
                  <span className="standing-avatar" aria-hidden="true">{entry.avatar}</span>
                  <div className="standing-info">
                    <span className="standing-name">
                      {entry.name}
                      {entry.isCurrent && <em className="standing-you">คุณ</em>}
                    </span>
                    <span className="standing-stats">
                      ตอบถูก {entry.correct} / {entry.answered} ข้อ
                      <span className="standing-dot">·</span>
                      ความแม่นยำ {entry.accuracy}%
                      {entry.baseHp != null && (
                        <>
                          <span className="standing-dot">·</span>
                          🛡 เลือดป้อม {entry.baseHp}
                        </>
                      )}
                      {entry.avgTime > 0 && (
                        <>
                          <span className="standing-dot">·</span>
                          เวลาเฉลี่ย {entry.avgTime} วิ
                        </>
                      )}
                    </span>
                  </div>
                  <span className="standing-score">
                    {entry.baseHp != null ? entry.baseHp : entry.score}
                    <small>{entry.baseHp != null ? 'เลือดป้อม' : 'คะแนน'}</small>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        )}

        {teamStandings.length > 1 && (
          <div className="team-results">
            <h2 className="h2 standings-title">
              {teamTie ? '🤝 ผลัดกันแพ้ชนะ — เสมอกัน!' : `🎉 ทีมที่ชนะ: ${teamWinner!.icon} ${teamWinner!.name}`}
            </h2>
            <p className="team-winner-note">
              {teamTie
                ? `ทั้งสองทีมได้คะแนนรวมเท่ากันที่ ${teamWinner!.totalScore} คะแนน`
                : `คะแนนรวม ${teamWinner!.totalScore} คะแนน`}
            </p>
            <div className="coop-team-grid">
              {teamStandings.map((team) => (
                <section
                  key={team.id}
                  className={`coop-team-card ${team.id}${teamWinner && !teamTie && team.id === teamWinner.id ? ' active' : ''}`}
                >
                  <h3>
                    {team.icon} {team.name}
                    {teamWinner && !teamTie && team.id === teamWinner.id && ' 👑'}
                  </h3>
                  <span className="coop-team-damage">คะแนนรวม {team.totalScore}</span>
                  {team.members.map((member) => (
                    <div key={member.id} className="coop-team-player">
                      <span className="face">{member.avatar}</span>
                      <span className="coop-team-player-name">
                        {member.name}
                        {member.isCurrent && <em className="standing-you">คุณ</em>}
                      </span>
                      <small>{member.score} คะแนน</small>
                    </div>
                  ))}
                </section>
              ))}
            </div>
          </div>
        )}

        {standings.length > 0 && (
          <div className="result-insights">
            <h2 className="h2 standings-title">📊 สรุปภาพรวม</h2>
            <div className="insight-grid">
              <div className="insight-card">
                <span className="insight-value">{insights.averageScore}</span>
                <span className="insight-label">คะแนนเฉลี่ย</span>
              </div>
              <div className="insight-card">
                <span className="insight-value">{insights.averageAccuracy}%</span>
                <span className="insight-label">ความแม่นยำเฉลี่ย</span>
              </div>
              {insights.hasTime && (
                <div className="insight-card">
                  <span className="insight-value">
                    {insights.averageTime}
                    <small>วิ</small>
                  </span>
                  <span className="insight-label">เวลาเฉลี่ยต่อข้อ</span>
                </div>
              )}
            </div>

            {(insights.mostCorrect || insights.leastCorrect) && (
              <div className="insight-questions">
                {insights.mostCorrect && (
                  <div className="insight-question best">
                    <span className="insight-question-tag">✅ ข้อที่ตอบถูกมากที่สุด</span>
                    <p className="insight-question-text">{insights.mostCorrect.text}</p>
                    <span className="insight-question-meta">
                      ตอบถูก {insights.mostCorrect.correctCount}/{insights.mostCorrect.playerCount} คน
                    </span>
                  </div>
                )}
                {insights.leastCorrect && (
                  <div className="insight-question worst">
                    <span className="insight-question-tag">⚠️ ข้อที่ตอบถูกน้อยที่สุด</span>
                    <p className="insight-question-text">{insights.leastCorrect.text}</p>
                    <span className="insight-question-meta">
                      ตอบถูก {insights.leastCorrect.correctCount}/{insights.leastCorrect.playerCount} คน
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <div className="mode-result-actions">
          <Button variant="secondary" onClick={() => navigate('/lobby', { state: launch })}>กลับ Lobby</Button>
          <Button variant="cyan" onClick={() => navigate('/history')}>ดูประวัติการเล่น</Button>
        </div>
      </div>
    </Shell>
  )
}
