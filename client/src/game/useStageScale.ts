import { useLayoutEffect, useRef, useState } from 'react'

/** ย่อ/ขยายฉากกว้าง 1280 ให้พอดีความกว้างของกรอบ */
export function useStageScale() {
  const containerRef = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)

  useLayoutEffect(() => {
    const element = containerRef.current
    if (!element) return
    const update = () => setScale(element.clientWidth / 1280)
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  return { containerRef, scale }
}
