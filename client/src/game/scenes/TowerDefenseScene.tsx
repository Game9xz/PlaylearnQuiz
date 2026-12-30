import { useEffect, useRef } from 'react'
import type { GameEngine } from '../engine'
import { createTdGame } from './tdPhaserScene'

/** โหมด Tower Defense — ฉาก Phaser วางป้อมและกันมอนสเตอร์ */
export default function TowerDefenseScene({ engine }: { engine: GameEngine }) {
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const game = createTdGame(container, {
      getState: () => engine.getSnapshot(),
      onLeak: () => engine.reportLeak(),
      onPadTap: (index) => engine.chooseSlot(index),
      onMonstersChange: (count) => engine.reportMonstersAlive(count),
    })
    return () => {
      game.destroy(true)
    }
  }, [engine])

  return <div className="scene scene-td" ref={containerRef} />
}
