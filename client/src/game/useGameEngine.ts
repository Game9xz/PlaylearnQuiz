import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { GameEngine } from './engine'
import type { EngineState, LaunchState } from './types'

const EMPTY_STATE = null

function subscribeNoop(): () => void {
  return () => {}
}

function getNullSnapshot(): null {
  return EMPTY_STATE
}

export interface GameEngineHandle {
  engine: GameEngine | null
  state: EngineState | null
}

/**
 * สร้าง GameEngine จาก launch state แล้ว sync state เข้า React ผ่าน useSyncExternalStore
 * engine จะถูก dispose อัตโนมัติเมื่อ component unmount
 */
export function useGameEngine(launch: LaunchState | null): GameEngineHandle {
  const engine = useMemo(() => (launch ? new GameEngine(launch) : null), [launch])

  const state = useSyncExternalStore(
    engine ? engine.subscribe : subscribeNoop,
    engine ? engine.getSnapshot : getNullSnapshot,
  )

  useEffect(() => {
    if (!engine) return
    engine.start()
    return () => engine.dispose()
  }, [engine])

  return { engine, state }
}
