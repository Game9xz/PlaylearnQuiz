import { BLOOK_SKINS } from '../data/mockData'
import { addGameHistory } from '../utils/history'
import type { PlayerAnswerHistory, Question } from '../types'
import type { GameResult, LaunchPlayer, LaunchState, PlayerResult, QuestionSummary } from './types'

export interface StandingEntry {
  id: string
  name: string
  avatar: string
  score: number
  correct: number
  answered: number
  accuracy: number
  avgTime: number
  isCurrent: boolean
  /** เลือดป้อมคงเหลือ (โหมด Tower Defense) */
  baseHp?: number
  /** เวลาที่ทำเสร็จ (วินาที) */
  finishSeconds?: number
}

export interface TeamStanding {
  id: 'ember' | 'wave'
  name: string
  icon: string
  totalScore: number
  members: StandingEntry[]
}

export interface QuestionHighlight {
  text: string
  correctCount: number
  playerCount: number
}

export interface ResultInsights {
  averageScore: number
  averageAccuracy: number
  averageTime: number
  hasTime: boolean
  mostCorrect?: QuestionHighlight
  leastCorrect?: QuestionHighlight
}

export function avatarEmoji(avatar: string): string {
  if (!avatar) return '🙂'
  const skin = BLOOK_SKINS.find((item) => item.id.toLowerCase() === avatar.toLowerCase())
  if (skin) return skin.emoji
  return avatar.length <= 4 ? avatar : '🙂'
}

export function rankBadge(index: number): string {
  if (index === 0) return '🥇'
  if (index === 1) return '🥈'
  if (index === 2) return '🥉'
  return String(index + 1)
}

/** รางวัลเหรียญเมื่อจบเกมตามอันดับ: ที่ 1 = 100, ที่ 2 = 50, ที่ 3 = 30, นอกนั้น 20 */
export function gameReward(rankIndex: number): number {
  if (rankIndex === 0) return 100
  if (rankIndex === 1) return 50
  if (rankIndex === 2) return 30
  return 20
}

export function buildStandings(
  players: PlayerResult[],
  currentPlayerId: string,
  mode?: string,
): StandingEntry[] {
  const entries = players
    .map((player): StandingEntry => {
      const answered = player.totalAnswered ?? 0
      const correct = player.correctAnswers ?? 0
      return {
        id: player.id,
        name: player.name,
        avatar: avatarEmoji(player.avatar),
        score: player.score ?? 0,
        correct,
        answered,
        accuracy: answered > 0 ? Math.round((correct / answered) * 100) : 0,
        avgTime: player.avgTime ?? 0,
        isCurrent: player.id === currentPlayerId,
        baseHp: player.baseHp,
        finishSeconds: player.finishSeconds,
      }
    })
  if (mode === 'tower-defense') {
    // จัดอันดับ: เลือดป้อมมากสุด → ใครทำเสร็จก่อน → คะแนน
    return entries.sort(
      (a, b) =>
        (b.baseHp ?? 0) - (a.baseHp ?? 0)
        || (a.finishSeconds ?? 0) - (b.finishSeconds ?? 0)
        || b.correct - a.correct
        || b.score - a.score,
    )
  }
  return entries.sort((a, b) => b.score - a.score || b.correct - a.correct || b.accuracy - a.accuracy)
}

export function buildTeamStandings(standings: StandingEntry[], players: LaunchPlayer[]): TeamStanding[] {
  const teamById = new Map(players.map((player) => [player.id, player.team]))
  const teams: TeamStanding[] = [
    { id: 'ember', name: 'ทีมอัคคี', icon: '🔥', totalScore: 0, members: [] },
    { id: 'wave', name: 'ทีมวารี', icon: '🌊', totalScore: 0, members: [] },
  ]
  const byId = new Map(teams.map((team) => [team.id, team]))
  standings.forEach((entry) => {
    const team = byId.get(teamById.get(entry.id) ?? 'ember')
    if (!team) return
    team.members.push(entry)
    team.totalScore += entry.score
  })
  return teams
    .filter((team) => team.members.length > 0)
    .sort((a, b) => b.totalScore - a.totalScore)
}

export function buildInsights(standings: StandingEntry[], summaries: QuestionSummary[]): ResultInsights {
  const count = standings.length
  const averageScore = count > 0 ? Math.round(standings.reduce((sum, entry) => sum + entry.score, 0) / count) : 0
  const averageAccuracy = count > 0 ? Math.round(standings.reduce((sum, entry) => sum + entry.accuracy, 0) / count) : 0
  const timeEntries = standings.filter((entry) => entry.avgTime > 0)
  const averageTime = timeEntries.length > 0
    ? Math.round((timeEntries.reduce((sum, entry) => sum + entry.avgTime, 0) / timeEntries.length) * 10) / 10
    : 0

  let mostCorrect: QuestionHighlight | undefined
  let leastCorrect: QuestionHighlight | undefined
  if (summaries.length > 0) {
    const sorted = [...summaries].sort((a, b) => b.correctCount - a.correctCount)
    const best = sorted[0]
    const worst = sorted[sorted.length - 1]
    mostCorrect = { text: best.text, correctCount: best.correctCount, playerCount: best.playerCount }
    leastCorrect = { text: worst.text, correctCount: worst.correctCount, playerCount: worst.playerCount }
  }

  return { averageScore, averageAccuracy, averageTime, hasTime: timeEntries.length > 0, mostCorrect, leastCorrect }
}

export function saveGameHistory(launch: LaunchState, result: GameResult, modeName: string): void {
  const questions: Question[] = (launch.bank.questions ?? []) as Question[]
  const currentPlayerId = launch.isHost
    ? `host_${launch.hostName}`
    : `player_${launch.playerName ?? 'guest'}`
  const participants: LaunchPlayer[] = launch.players?.length
    ? launch.players
    : [{
      id: currentPlayerId,
      name: launch.playerName ?? launch.hostName,
      avatar: launch.isHost ? '👑' : '🙂',
    }]
  const resultPlayers = new Map((result.players ?? []).map((player) => [player.id, player]))
  const answerRecords = result.answers ?? []
  const endedAt = result.endedAt || new Date().toISOString()
  const startTime = Date.parse(launch.startedAt)
  const endTime = Date.parse(endedAt)

  addGameHistory({
    title: launch.bank.title ?? 'เกมใหม่',
    mode: modeName,
    code: launch.code,
    playerCount: participants.length,
    bankId: launch.bank.id,
    bankTitle: launch.bank.title,
    hostName: launch.hostName,
    startedAt: launch.startedAt,
    endedAt,
    durationSeconds: Number.isFinite(startTime) && Number.isFinite(endTime)
      ? Math.max(0, Math.round((endTime - startTime) / 1000))
      : 0,
    players: participants.map((player) => {
      const isCurrent = player.id === currentPlayerId
      const savedPlayer = resultPlayers.get(player.id)
      return {
        id: player.id,
        name: player.name,
        avatar: player.avatar,
        score: savedPlayer?.score ?? (isCurrent ? result.score : 0),
        correctAnswers: savedPlayer?.correctAnswers ?? (isCurrent ? result.correctCount : 0),
        totalAnswered: savedPlayer?.totalAnswered ?? (isCurrent ? result.totalAnswered : 0),
        avgTime: savedPlayer?.avgTime,
      }
    }),
    questions: questions.map((question) => ({
      id: question.id,
      text: question.text,
      timeLimit: question.timeLimit,
      answers: question.answers,
    })),
    answerHistory: questions.map((question) => ({
      questionId: question.id,
      questionText: question.text,
      answers: answerRecords
        .filter((answer) => answer.questionId === question.id)
        .map((answer): PlayerAnswerHistory => ({
          playerId: answer.playerId,
          playerName: answer.playerName,
          selectedAnswerId: answer.selectedAnswerId || undefined,
          selectedAnswerText: answer.selectedAnswerText || undefined,
          correct: answer.correct,
          timeTaken: answer.timeTaken,
          answeredAt: answer.answeredAt,
        })),
    })),
  })
}
