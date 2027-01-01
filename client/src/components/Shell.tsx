import type { ReactNode } from 'react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Sidebar from './Sidebar'
import Topbar from './Topbar'
import Icon from './Icon'

interface ShellProps {
  title: ReactNode
  children: ReactNode
}

export default function Shell({ title, children }: ShellProps) {
  const [newsOpen, setNewsOpen] = useState(false)
  const navigate = useNavigate()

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
            <div className="news-drawer-content">
              <article className="news-welcome-card">
                <div className="news-welcome-art">
                  <span className="news-welcome-sparkle" aria-hidden="true"><Icon name="auto_awesome" /></span>
                  <img src="/game-art/fox.svg" alt="มาสคอตสุนัขจิ้งจอกของ PlayLearn" />
                  <span className="news-welcome-sparkle second" aria-hidden="true"><Icon name="star" /></span>
                </div>
                <span className="news-welcome-tag">เริ่มต้นใช้งานครั้งแรก</span>
                <h3>ยินดีต้อนรับสู่ PlayLearn!</h3>
                <p>
                  เว็บนี้ผมลองสร้างขึ้นมาให้ทุกคนได้ทดลองใช้ เป็นพื้นที่เล่นเกมตอบคำถามและเรียนรู้ไปด้วยกันครับ
                </p>
                <div className="news-welcome-steps">
                  <span>เลือกชุดคำถาม</span>
                  <span aria-hidden="true">→</span>
                  <span>เริ่มเล่นเกม</span>
                </div>
                <button
                  className="news-welcome-cta"
                  type="button"
                  onClick={() => {
                    setNewsOpen(false)
                    navigate('/dashboard')
                  }}
                >
                  ลองเริ่มเล่นกันเลย <span aria-hidden="true">→</span>
                </button>
                <p className="news-welcome-note">
                  เว็บนี้เป็นโปรเจกต์ที่ผมกำลังลองพัฒนาอยู่ ถ้ามีข้อเสนอแนะติดต่อได้ที่ Settings → Support
                </p>
              </article>
            </div>
          </aside>
        </div>
      )}
    </div>
  )
}
