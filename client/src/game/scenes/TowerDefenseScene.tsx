import { useEffect, useRef } from 'react'
import { createTdGame, type TdBridge } from './tdPhaserScene'

/** โหมด Tower Defense — ฉาก Phaser วางป้อมและกันมอนสเตอร์ */
export default function TowerDefenseScene({ bridge }: { bridge: TdBridge }) {
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const game = createTdGame(container, bridge)
    return () => {
      game.destroy(true)
    }
  }, [bridge])

  return <div className="scene scene-td" ref={containerRef} />
}
