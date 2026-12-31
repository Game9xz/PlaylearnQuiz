import type { Question } from '../types'
import type {
  Ally,
  AnswerRecord,
  EngineState,
  GameResult,
  LaunchPlayer,
  LaunchState,
  PadState,
  PlayerResult,
  QuestionSummary,
  Racer,
  TowerTypeId,
} from './types'
import {
  bossDamage,
  classicScore,
  coopBarrageCount,
  racingProgress,
  simulatedBaseHp,
  simulatedBossDamage,
  simulatedCorrect,
  simulatedOutcome,
  simulatedTime,
  stableSeed,
  towerSellRefund,
} from './rules'
import {
  TD_COINS_PER_CORRECT,
  TD_LOCAL_PADS,
  TD_PLACEMENT_SECONDS,
  TD_ROUND_SIZE,
  towerTypeInfo,
} from './towerDefense'

const FEEDBACK_MS = 1150
const CHEST_MS = 900

export const CHEST_REWARDS = [50, 100, 150, 200, 300]

function round1(value: number): number {
  return Math.round(value * 10) / 10
}

export class GameEngine {
  private state: EngineState
  private snapshot: EngineState
  private listeners = new Set<() => void>()
  private resultListeners = new Set<(result: GameResult) => void>()
  private records: AnswerRecord[] = []
  private timer: number | null = null
  private placementTimer: number | null = null
  private transition: number | null = null
  private disposed = false
  /** จำนวนข้อที่ตอบถูกในรอบปัจจุบัน (ใช้สรุปเหรียญตอนจบรอบ) */
  private roundCorrect = 0
  private startMs = 0
  /** ตั้งเมื่อคำถามหมดแล้ว รอให้มอนตายหมดก่อนจบเกม (Tower Defense) */
  private pendingFinish = false
  /** รอให้ฉาก Phaser สร้างมอนของ wave ที่เพิ่งสั่งไป */
  private wavePending = false

  constructor(launch: LaunchState) {
    const mode = launch.mode ?? 'classic'
    const questions = (launch.bank?.questions ?? []) as Question[]
    const currentPlayerId = launch.isHost
      ? `host_${launch.hostName}`
      : `player_${launch.playerName ?? 'guest'}`
    const isTeam = mode === 'coop-boss-battle' || launch.settings?.matchType === 'teams'

    const rawPlayers: LaunchPlayer[] = [...(launch.players ?? [])]
    if (!rawPlayers.some((player) => player.id === currentPlayerId)) {
      rawPlayers.unshift({
        id: currentPlayerId,
        name: launch.playerName || launch.hostName,
        avatar: launch.settings?.chosenBlook || '',
        team: 'ember',
      })
    }
    const players: LaunchPlayer[] = rawPlayers.map((player, index) => ({
      ...player,
      team: player.team ?? (isTeam ? (index % 2 === 0 ? 'ember' : 'wave') : undefined),
    }))
    const simulatedCount = Math.max(0, players.length - 1)
    const bossMaxHp = mode === 'coop-boss-battle'
      ? Math.max(100, questions.length * (40 + simulatedCount * 12))
      : 0

    const racers: Racer[] = mode === 'racing'
      ? players.map((player, index) => ({
        id: player.id,
        name: player.name,
        avatar: player.avatar,
        progress: 0,
        lane: index,
        isCurrent: player.id === currentPlayerId,
      }))
      : []
    const allies: Ally[] = mode === 'coop-boss-battle'
      ? players.map((player) => ({
        id: player.id,
        name: player.name,
        avatar: player.avatar,
        team: player.team ?? 'ember',
        isCurrent: player.id === currentPlayerId,
      }))
      : []
    const pads: PadState[] = mode === 'tower-defense'
      ? TD_LOCAL_PADS.map((_, index) => ({ index, tower: null }))
      : []

    this.state = {
      mode,
      title: launch.bank?.title ?? 'เกมใหม่',
      questions,
      totalQuestions: questions.length,
      currentIndex: 0,
      question: null,
      timeLeft: 0,
      answered: false,
      score: 0,
      correctCount: 0,
      gold: 0,
      raceProgress: 0,
      bossHp: bossMaxHp,
      bossMaxHp,
      teamHp: 100,
      baseHp: 100,
      towerCoins: 0,
      towerCount: 0,
      racers,
      allies,
      pads,
      wave: 0,
      waveToken: 0,
      feedback: null,
      reveal: null,
      chestPhase: false,
      placement: null,
      placementTimeLeft: 0,
      monstersAlive: 0,
      awaitingClear: false,
      barrageTick: 0,
      classicMood: 'neutral',
      players,
      currentPlayerId,
      isTeam,
      finished: false,
      result: null,
    }
    this.snapshot = { ...this.state }
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  onResult = (listener: (result: GameResult) => void): (() => void) => {
    this.resultListeners.add(listener)
    return () => this.resultListeners.delete(listener)
  }

  getSnapshot = (): EngineState => this.snapshot

  start(): void {
    this.disposed = false
    this.startMs = Date.now()
    this.state.currentIndex = 0
    this.roundCorrect = 0
    this.pendingFinish = false
    this.wavePending = false
    this.state.monstersAlive = 0
    this.state.awaitingClear = false
    this.showQuestion()
  }

  dispose(): void {
    this.disposed = true
    this.clearTimer()
    this.clearPlacementTimer()
    this.clearTransition()
  }

  // ---------- question flow ----------

  private showQuestion(): void {
    if (this.disposed) return
    const question = this.state.questions[this.state.currentIndex]
    if (!question) {
      this.finish()
      return
    }
    this.state.question = question
    this.state.answered = false
    this.state.timeLeft = Math.max(1, question.timeLimit)
    this.state.feedback = null
    this.state.reveal = null
    this.state.chestPhase = false
    this.state.classicMood = 'neutral'
    this.emit()
    this.startTimer()
  }

  private startTimer(): void {
    this.clearTimer()
    this.timer = window.setInterval(() => {
      if (this.disposed || this.state.answered || this.state.finished) return
      this.state.timeLeft -= 1
      if (this.state.timeLeft <= 0) {
        this.state.timeLeft = 0
        this.submitAnswer(-1)
      } else {
        this.emit()
      }
    }, 1000)
  }

  submitAnswer(index: number, typed?: string): void {
    if (this.disposed || this.state.answered || this.state.finished) return
    const question = this.state.question
    if (!question) return
    this.clearTimer()
    this.state.answered = true

    let correct = false
    let selectedAnswerId = ''
    let selectedAnswerText = ''
    if (typed != null) {
      const normalized = typed.trim().toLowerCase()
      correct = question.answers.some((answer) => answer.correct && answer.text.trim().toLowerCase() === normalized)
      selectedAnswerText = typed.trim()
    } else if (index >= 0 && question.answers[index]) {
      correct = question.answers[index].correct
      selectedAnswerId = question.answers[index].id
      selectedAnswerText = question.answers[index].text
    }

    const timeLimit = Math.max(1, question.timeLimit)
    const timeTaken = round1(Math.max(0, timeLimit - this.state.timeLeft))
    this.state.reveal = {
      selectedIndex: index,
      correctIndex: question.answers.findIndex((answer) => answer.correct),
    }
    if (correct) this.state.correctCount += 1
    this.records.push({
      questionId: question.id,
      playerId: this.state.currentPlayerId,
      playerName: this.currentPlayerName(),
      selectedAnswerId,
      selectedAnswerText,
      correct,
      timeTaken,
      answeredAt: new Date().toISOString(),
    })

    this.applyScoring(question, correct)
    this.state.feedback = { correct, text: this.feedbackText(correct, index) }

    if (this.state.mode === 'classic') {
      this.state.classicMood = correct ? 'happy' : 'sad'
    } else if (this.state.mode === 'racing') {
      if (correct) this.advanceCurrentRacer(question)
    } else if (this.state.mode === 'coop-boss-battle') {
      if (correct) this.applyCoopDamage(question)
      else this.state.teamHp = Math.max(0, this.state.teamHp - 15)
    } else if (this.state.mode === 'tower-defense') {
      if (correct) this.roundCorrect += 1
    }

    this.emit()

    if (this.state.mode === 'goldquest' && correct) {
      this.state.chestPhase = true
      this.emit()
      return
    }
    this.scheduleTransition(FEEDBACK_MS, () => this.advance())
  }

  pickChest(reward: number): void {
    if (this.disposed || !this.state.chestPhase) return
    this.state.chestPhase = false
    this.state.gold += reward
    this.state.score += 50 + reward
    this.state.feedback = { correct: true, text: `เปิดหีบได้! +${reward} ทอง` }
    this.emit()
    this.scheduleTransition(CHEST_MS, () => this.advance())
  }

  private applyScoring(question: Question, correct: boolean): void {
    if (!correct) return
    switch (this.state.mode) {
      case 'classic':
        this.state.score += classicScore(this.state.timeLeft, question.timeLimit)
        break
      case 'racing':
      case 'coop-boss-battle':
      case 'tower-defense':
        this.state.score += 100
        break
      default:
        break
    }
  }

  private feedbackText(correct: boolean, index: number): string {
    if (correct) {
      if (this.state.mode === 'goldquest') return 'ตอบถูก! เลือกหีบสมบัติ 1 จาก 3 ใบ'
      return 'ถูกต้อง!'
    }
    return index < 0 ? 'หมดเวลา!' : 'คำตอบไม่ถูกต้อง'
  }

  private advanceCurrentRacer(question: Question): void {
    const gain = racingProgress(this.state.totalQuestions, this.state.timeLeft, question.timeLimit)
    const racer = this.state.racers.find((item) => item.isCurrent)
    if (!racer) return
    racer.progress = Math.min(100, racer.progress + gain)
    this.state.raceProgress = racer.progress
  }

  private advanceSimulatedRacers(): void {
    const per = 100 / Math.max(1, this.state.totalQuestions)
    this.state.racers.forEach((racer) => {
      if (racer.isCurrent) return
      const seed = stableSeed(racer.id)
      if (!simulatedCorrect(seed, this.state.currentIndex)) return
      const pace = 0.72 + ((seed + this.state.currentIndex * 13) % 31) / 100
      racer.progress = Math.min(100, racer.progress + per * pace)
    })
  }

  private applyCoopDamage(question: Question): void {
    let total = bossDamage(this.state.timeLeft, question.timeLimit)
    this.state.players.forEach((player) => {
      if (player.id === this.state.currentPlayerId) return
      const seed = stableSeed(player.id)
      if (simulatedCorrect(seed, this.state.currentIndex)) {
        total += simulatedBossDamage(seed, this.state.currentIndex)
      }
    })
    this.state.bossHp = Math.max(0, this.state.bossHp - total)
    this.state.barrageTick = coopBarrageCount(total)
  }

  private advance(): void {
    if (this.disposed) return
    this.state.currentIndex += 1
    if (this.state.mode === 'racing') this.advanceSimulatedRacers()

    if (this.state.mode === 'tower-defense') {
      // จบรอบเมื่อตอบครบทุก TD_ROUND_SIZE ข้อ → สรุปเหรียญ → วางป้อม → wave
      if (this.state.currentIndex % TD_ROUND_SIZE === 0) {
        this.enterPlacement()
        return
      }
      if (this.state.currentIndex >= this.state.questions.length) {
        // คำถามหมดแล้ว แต่จะจบเกมก็ต่อเมื่อมอนตายหมด
        this.tryFinish()
        return
      }
      this.showQuestion()
      return
    }

    if (this.state.currentIndex >= this.state.questions.length) {
      this.finish()
      return
    }
    this.showQuestion()
  }

  // ---------- tower defense ----------

  /** เข้าสู่ช่วงวางป้อม: สรุปเหรียญของรอบที่เพิ่งจบ แล้วเริ่มนับถอยหลัง */
  private enterPlacement(): void {
    this.state.towerCoins += TD_COINS_PER_CORRECT * this.roundCorrect
    this.roundCorrect = 0
    this.state.placement = { step: 'tower', pendingTower: null }
    this.state.placementTimeLeft = TD_PLACEMENT_SECONDS
    this.state.feedback = null
    this.emit()
    this.startPlacementTimer()
  }

  private startPlacementTimer(): void {
    this.clearPlacementTimer()
    this.placementTimer = window.setInterval(() => {
      if (this.disposed || !this.state.placement) return
      this.state.placementTimeLeft -= 1
      if (this.state.placementTimeLeft <= 0) {
        this.state.placementTimeLeft = 0
        this.finishPlacement()
      } else {
        this.emit()
      }
    }, 1000)
  }

  chooseTowerType(id: TowerTypeId): void {
    const placement = this.state.placement
    if (!placement) return
    this.state.placement = { step: 'slot', pendingTower: id }
    this.emit()
  }

  chooseSlot(padIndex: number): void {
    const placement = this.state.placement
    if (!placement || placement.step !== 'slot') return
    const pad = this.state.pads[padIndex]
    if (!pad) return
    if (pad.tower) {
      const refund = towerSellRefund(towerTypeInfo(pad.tower).cost)
      pad.tower = null
      this.state.towerCoins += refund
      this.state.towerCount = Math.max(0, this.state.towerCount - 1)
      this.emit()
      return
    }
    const info = towerTypeInfo(placement.pendingTower ?? 'cannon')
    // ไม่มีเหรียญวางป้อมไม่ได้
    if (this.state.towerCoins < info.cost) return
    this.state.towerCoins -= info.cost
    pad.tower = info.id
    this.state.towerCount += 1
    this.emit()
  }

  backPlacement(): void {
    if (!this.state.placement) return
    this.state.placement = { step: 'tower', pendingTower: null }
    this.emit()
  }

  continuePlacement(): void {
    if (!this.state.placement) return
    this.finishPlacement()
  }

  private finishPlacement(): void {
    this.clearPlacementTimer()
    const atEnd = this.state.currentIndex >= this.state.questions.length
    this.state.placement = null
    this.state.placementTimeLeft = 0
    this.spawnWave(Math.max(1, Math.floor(this.state.currentIndex / TD_ROUND_SIZE)))
    if (atEnd) {
      // wave สุดท้ายแล้ว — รอเคลียร์มอนทั้งหมดก่อนจบเกม
      this.tryFinish()
      return
    }
    this.showQuestion()
  }

  private spawnWave(wave: number): void {
    if (this.state.mode !== 'tower-defense') return
    this.state.wave = wave
    this.state.waveToken += 1
    // รอให้ฉาก Phaser สร้างมอนของ wave นี้ก่อน จึงจะเริ่มนับว่า "เคลียร์แล้ว"
    this.wavePending = true
    this.emit()
  }

  /** เรียกจากฉาก ฉาก Phaser เมื่อมอนสเตอร์เดินถึงฐาน */
  reportLeak(): void {
    if (this.disposed || this.state.finished) return
    this.state.baseHp = Math.max(0, this.state.baseHp - 10)
    this.emit()
  }

  /** เรียกจากฉาก Phaser เมื่อจำนวนมอนบนสนามเปลี่ยน */
  reportMonstersAlive(count: number): void {
    if (this.disposed || this.state.finished) return
    if (count > 0) this.wavePending = false
    if (this.state.monstersAlive === count) return
    this.state.monstersAlive = count
    this.emit()
    this.checkFinish()
  }

  /** พยายามจบเกม — คำถามหมดแล้ว จบได้ต่อเมื่อไม่มี placement ค้างและมอนตายหมด */
  private tryFinish(): void {
    if (this.state.finished) return
    this.pendingFinish = true
    this.checkFinish()
  }

  private checkFinish(): void {
    if (this.disposed || !this.pendingFinish || this.state.finished) return
    if (this.wavePending) return
    if (this.state.monstersAlive > 0) {
      if (!this.state.awaitingClear) {
        this.state.awaitingClear = true
        this.state.question = null
        this.state.feedback = null
        this.emit()
      }
      return
    }
    this.pendingFinish = false
    this.state.awaitingClear = false
    this.finish()
  }

  // ---------- finishing ----------

  private finish(): void {
    if (this.disposed) return
    this.state.finished = true
    this.clearTimer()
    this.clearPlacementTimer()
    this.clearTransition()

    const current = this.state.players.find((player) => player.id === this.state.currentPlayerId)
    const records = this.records
    const isTd = this.state.mode === 'tower-defense'
    const waveCount = Math.max(1, Math.floor(this.state.questions.length / TD_ROUND_SIZE))
    const currentFinish = round1(Math.max(0, Date.now() - this.startMs) / 1000)
    const playerResults: PlayerResult[] = [
      {
        id: this.state.currentPlayerId,
        name: current?.name ?? this.state.currentPlayerId,
        avatar: current?.avatar ?? '',
        score: this.state.score,
        correctAnswers: this.state.correctCount,
        totalAnswered: records.length,
        avgTime: records.length > 0
          ? round1(records.reduce((sum, record) => sum + record.timeTaken, 0) / records.length)
          : 0,
        baseHp: isTd ? this.state.baseHp : undefined,
        finishSeconds: isTd ? currentFinish : undefined,
      },
    ]
    this.state.players.forEach((player) => {
      if (player.id === this.state.currentPlayerId) return
      const seed = stableSeed(player.id)
      const outcome = simulatedOutcome(seed, this.state.questions)
      const simFinish = round1(
        this.state.questions.reduce((sum, question, index) => sum + simulatedTime(seed, index, question.timeLimit), 0)
        + waveCount * TD_PLACEMENT_SECONDS,
      )
      playerResults.push({
        id: player.id,
        name: player.name,
        avatar: player.avatar,
        score: outcome.score,
        correctAnswers: outcome.correctAnswers,
        totalAnswered: outcome.totalAnswered,
        avgTime: outcome.avgTime,
        baseHp: isTd ? simulatedBaseHp(seed, this.state.questions) : undefined,
        finishSeconds: isTd ? simFinish : undefined,
      })
    })

    const questionSummaries: QuestionSummary[] = this.state.questions.map((question, index) => {
      let correctCount = 0
      const record = records.find((item) => item.questionId === question.id)
      if (record?.correct) correctCount += 1
      this.state.players.forEach((player) => {
        if (player.id === this.state.currentPlayerId) return
        if (simulatedCorrect(stableSeed(player.id), index)) correctCount += 1
      })
      return {
        id: question.id,
        text: question.text,
        correctCount,
        playerCount: this.state.players.length,
      }
    })

    const result: GameResult = {
      mode: this.state.mode,
      score: this.state.score,
      correctCount: this.state.correctCount,
      totalQuestions: this.state.totalQuestions,
      totalAnswered: records.length,
      gold: this.state.gold,
      raceProgress: Math.round(this.state.raceProgress),
      bossHp: this.state.bossHp,
      bossMaxHp: this.state.bossMaxHp,
      teamHp: this.state.teamHp,
      baseHp: this.state.baseHp,
      towerCount: this.state.towerCount,
      towerCoins: this.state.towerCoins,
      endedAt: new Date().toISOString(),
      answers: [...records],
      players: playerResults,
      questionSummaries,
    }
    this.state.result = result
    this.emit()
    this.resultListeners.forEach((listener) => listener(result))
  }

  // ---------- helpers ----------

  private currentPlayerName(): string {
    const current = this.state.players.find((player) => player.id === this.state.currentPlayerId)
    return current?.name ?? this.state.currentPlayerId
  }

  private scheduleTransition(ms: number, action: () => void): void {
    this.clearTransition()
    this.transition = window.setTimeout(() => {
      this.transition = null
      action()
    }, ms)
  }

  private clearTransition(): void {
    if (this.transition !== null) {
      window.clearTimeout(this.transition)
      this.transition = null
    }
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      window.clearInterval(this.timer)
      this.timer = null
    }
  }

  private clearPlacementTimer(): void {
    if (this.placementTimer !== null) {
      window.clearInterval(this.placementTimer)
      this.placementTimer = null
    }
  }

  private emit(): void {
    this.snapshot = { ...this.state }
    this.listeners.forEach((listener) => listener())
  }
}
