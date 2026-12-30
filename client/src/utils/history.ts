const HISTORY_KEY = 'playlearn_game_history'

import type { PlayerHistory, QuestionAnswerHistory, QuestionHistorySnapshot } from '../types'

export interface GameHistoryEntry {
  id: string
  title: string
  mode: string
  code: string
  playedAt: string
  playerCount: number
  bankId?: string
  bankTitle?: string
  hostName?: string
  startedAt?: string
  endedAt?: string
  durationSeconds?: number
  status: 'completed'
  players: PlayerHistory[]
  questions: QuestionHistorySnapshot[]
  answerHistory: QuestionAnswerHistory[]
}

export function getGameHistory(): GameHistoryEntry[] {
  try {
    const entries = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]') as Partial<GameHistoryEntry>[]
    return entries.map((entry) => ({
      ...entry,
      id: entry.id ?? crypto.randomUUID(),
      title: entry.title ?? 'เกมใหม่',
      mode: entry.mode ?? 'Classic',
      code: entry.code ?? '-',
      playedAt: entry.playedAt ?? new Date().toISOString(),
      playerCount: entry.playerCount ?? entry.players?.length ?? 0,
      status: 'completed',
      players: entry.players ?? [],
      questions: entry.questions ?? [],
      answerHistory: entry.answerHistory ?? [],
    })) as GameHistoryEntry[]
  } catch {
    return []
  }
}

export function addGameHistory(entry: Omit<GameHistoryEntry, 'id' | 'playedAt' | 'status'>): GameHistoryEntry {
  const history = getGameHistory()
  const completeEntry: GameHistoryEntry = {
    ...entry,
    id: crypto.randomUUID(),
    playedAt: new Date().toISOString(),
    status: 'completed',
  }
  history.unshift(completeEntry)
  localStorage.setItem(HISTORY_KEY, JSON.stringify(history))
  return completeEntry
}

export function clearGameHistory(): void {
  localStorage.removeItem(HISTORY_KEY)
}

export function exportGameHistoryJson(entry: GameHistoryEntry): void {
  const blob = new Blob([JSON.stringify(entry, null, 2)], { type: 'application/json;charset=utf-8' })
  downloadBlob(blob, `playlearn-history-${entry.code}-${entry.id.slice(0, 8)}.json`)
}

export function exportGameHistoryCsv(entry: GameHistoryEntry): void {
  const rows: string[][] = [
    ['Played At', 'Room Code', 'Mode', 'Question Set', 'Host', 'Player', 'Score', 'Correct', 'Total Answered', 'Question', 'Selected Answer', 'Correct Answer'],
  ]

  entry.answerHistory.forEach((question) => {
    question.answers.forEach((answer) => {
      rows.push([
        entry.playedAt,
        entry.code,
        entry.mode,
        entry.bankTitle ?? entry.title,
        entry.hostName ?? '',
        answer.playerName,
        String(entry.players.find((player) => player.id === answer.playerId)?.score ?? 0),
        answer.correct ? '1' : '0',
        String(entry.players.find((player) => player.id === answer.playerId)?.totalAnswered ?? 0),
        question.questionText,
        answer.selectedAnswerText ?? '',
        answer.correct ? 'Yes' : 'No',
      ])
    })
  })

  if (entry.answerHistory.length === 0) {
    entry.players.forEach((player) => {
      rows.push([
        entry.playedAt, entry.code, entry.mode, entry.bankTitle ?? entry.title, entry.hostName ?? '',
        player.name, String(player.score), String(player.correctAnswers), String(player.totalAnswered),
        '', '', '',
      ])
    })
  }

  const csv = rows.map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(',')).join('\n')
  downloadBlob(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }), `playlearn-history-${entry.code}-${entry.id.slice(0, 8)}.csv`)
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}
