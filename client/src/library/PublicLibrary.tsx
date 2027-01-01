import { useCallback, useEffect, useState } from 'react'
import Button from '../components/Button'
import { useToast } from '../components/Toast'
import { searchPublicSets } from '../api/library'
import { addFavoriteChangeListener, getFavoriteBankIds, toggleFavoriteBank } from '../utils/favorites'
import { LoadState, Pager, useLoad, useSearchPage } from '../admin/shared'
import { useSetPreview } from './SetPreview'
import '../admin/admin.css'
import Icon from '../components/Icon'

/** ชุดคำถามสาธารณะของครูทุกคน ดูคำถามแล้วคัดลอกมาเป็นชุดส่วนตัวของตัวเอง */
export default function PublicLibrary() {
  const { toast } = useToast()
  const { input, setInput, search, page, setPage } = useSearchPage()
  const load = useCallback(() => searchPublicSets(search, page), [search, page])
  const { data, error } = useLoad(load)
  const { open, copy, copying, dialog } = useSetPreview()
  const [favoriteIds, setFavoriteIds] = useState<string[]>(getFavoriteBankIds)
  useEffect(() => addFavoriteChangeListener(() => setFavoriteIds(getFavoriteBankIds())), [])

  return (
    <section style={{ marginTop: 32 }}>
      <h2 className="h2"><Icon name="public" /> คลังชุดคำถามสาธารณะ</h2>
      <input type="search" aria-label="ค้นหาชุดคำถามสาธารณะ" placeholder="ค้นหาชื่อหรือคำอธิบาย" maxLength={100} value={input} onChange={(e) => setInput(e.target.value)} style={{ marginBottom: 14 }} />
      <LoadState data={data} error={error} />
      {data && (
        <div className="admin-panel">
          {data.questionSets.length === 0 && <p className="muted">ไม่พบชุดคำถาม</p>}
          <div className="admin-table-wrap">
            <table className="admin-table">
              <tbody>
                {data.questionSets.map((set) => (
                  <tr key={set.set_id}>
                    <td><strong>{set.title}</strong>{set.description ? <div className="muted">{set.description}</div> : null}</td>
                    <td><Icon name="person" /> {set.is_mine ? 'ของฉัน' : set.owner_name}</td>
                    <td>{set.question_count} ข้อ</td>
                    <td className="admin-actions">
                      <Button
                        variant="light"
                        size="sm"
                        aria-label={`${favoriteIds.includes(String(set.set_id)) ? 'เอา' : 'เพิ่ม'} ${set.title} ${favoriteIds.includes(String(set.set_id)) ? 'ออกจาก' : 'ใน'}รายการโปรด`}
                        aria-pressed={favoriteIds.includes(String(set.set_id))}
                        onClick={() => setFavoriteIds(toggleFavoriteBank(String(set.set_id), (message) => toast(message, 'error')))}
                      >
                        <Icon name={favoriteIds.includes(String(set.set_id)) ? 'heart_check' : 'favorite'} />
                      </Button>
                      <Button variant="light" size="sm" onClick={() => open(set)}>ดูคำถาม</Button>
                      {!set.is_mine && <Button variant="cyan" size="sm" disabled={copying} onClick={() => copy(set)}>คัดลอก</Button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={page} total={data.total} size={data.page_size} onChange={setPage} />
        </div>
      )}

      {dialog}
    </section>
  )
}
