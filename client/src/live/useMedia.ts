import { useCallback, useSyncExternalStore } from 'react'

function useMedia(query: string): boolean {
  const subscribe = useCallback((notify: () => void) => {
    const list = window.matchMedia(query)
    list.addEventListener('change', notify)
    return () => list.removeEventListener('change', notify)
  }, [query])
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches)
}

/** มือถือถือแนวตั้ง */
export const usePhonePortrait = () => useMedia('(max-width: 600px) and (orientation: portrait)')

/** มือถือถือแนวนอน (จอสัมผัสที่เตี้ย จอคอมที่ย่อหน้าต่างไม่นับ) */
export const usePhoneLandscape = () => useMedia('(pointer: coarse) and (orientation: landscape) and (max-height: 600px)')
