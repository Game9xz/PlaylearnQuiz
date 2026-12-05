import type { ReactNode } from 'react'
import { useEffect, useState } from 'react'
import Sidebar from './Sidebar'
import Topbar from './Topbar'

interface ShellProps {
  title: string
  children: ReactNode
}

export default function Shell({ title, children }: ShellProps) {
  const [newsOpen, setNewsOpen] = useState(false)

  useEffect(() => {
    if (!newsOpen) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setNewsOpen(false)
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [newsOpen])

  return (
    <div className="app-layout">
      <Sidebar onOpenNews={() => setNewsOpen(true)} />
      <div className="main-wrapper">
        <Topbar title={title} />
        <main className="content-area">{children}</main>
      </div>
      {newsOpen && (
        <div className="news-drawer-backdrop">
          <button
            type="button"
            className="news-drawer-dismiss"
            aria-label="Close news panel"
            onClick={() => setNewsOpen(false)}
          />
          <aside className="news-drawer" role="dialog" aria-modal="true" aria-labelledby="news-drawer-title">
            <header className="news-drawer-header">
              <h2 id="news-drawer-title">News</h2>
              <button type="button" onClick={() => setNewsOpen(false)} aria-label="Close news panel">
                ×
              </button>
            </header>
          </aside>
        </div>
      )}
    </div>
  )
}
