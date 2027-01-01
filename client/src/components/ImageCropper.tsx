import { useEffect, useRef, useState, useCallback } from 'react'
import Button from './Button'
import { useToast } from './Toast'
import Icon from './Icon'

interface ImageCropperProps {
  src: string
  onConfirm: (croppedDataUrl: string) => void
  onCancel: () => void
}

type DragMode = 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w' | null

interface CropRect {
  x: number
  y: number
  w: number
  h: number
}

const MIN_SIZE = 40

export default function ImageCropper({ src, onConfirm, onCancel }: ImageCropperProps) {
  const { toast } = useToast()
  const imgRef = useRef<HTMLImageElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const [imgSize, setImgSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 })
  const [crop, setCrop] = useState<CropRect>({ x: 0, y: 0, w: 0, h: 0 })
  const [drag, setDrag] = useState<{ mode: DragMode; startX: number; startY: number; rect: CropRect } | null>(null)

  useEffect(() => {
    const img = imgRef.current
    if (!img) return
    const onLoad = () => {
      const w = img.clientWidth
      const h = img.clientHeight
      setImgSize({ w, h })
      // default crop: centered square-ish, 80% of the smaller dimension
      const side = Math.min(w, h) * 0.8
      setCrop({
        x: (w - side) / 2,
        y: (h - side) / 2,
        w: side,
        h: side,
      })
    }
    if (img.complete) onLoad()
    else img.addEventListener('load', onLoad)
    return () => img.removeEventListener('load', onLoad)
  }, [src])

  const startDrag = (mode: DragMode) => (e: React.MouseEvent | React.TouchEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const point = 'touches' in e ? e.touches[0] : e
    setDrag({ mode, startX: point.clientX, startY: point.clientY, rect: { ...crop } })
  }

  useEffect(() => {
    if (!drag) return
    const onMove = (e: MouseEvent | TouchEvent) => {
      const point = 'touches' in e ? e.touches[0] : (e as MouseEvent)
      const dx = point.clientX - drag.startX
      const dy = point.clientY - drag.startY
      const { w: IW, h: IH } = imgSize
      let { x, y, w, h } = drag.rect
      const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v))

      if (drag.mode === 'move') {
        x = clamp(drag.rect.x + dx, 0, IW - w)
        y = clamp(drag.rect.y + dy, 0, IH - h)
      } else {
        let nx = x, ny = y, nw = w, nh = h
        if (drag.mode!.includes('e')) nw = clamp(w + dx, MIN_SIZE, IW - x)
        if (drag.mode!.includes('s')) nh = clamp(h + dy, MIN_SIZE, IH - y)
        if (drag.mode!.includes('w')) {
          const newW = clamp(w - dx, MIN_SIZE, x + w)
          nx = x + (w - newW)
          nw = newW
        }
        if (drag.mode!.includes('n')) {
          const newH = clamp(h - dy, MIN_SIZE, y + h)
          ny = y + (h - newH)
          nh = newH
        }
        x = nx; y = ny; w = nw; h = nh
      }
      setCrop({ x, y, w, h })
    }
    const onUp = () => setDrag(null)
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    window.addEventListener('touchmove', onMove, { passive: false })
    window.addEventListener('touchend', onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      window.removeEventListener('touchmove', onMove)
      window.removeEventListener('touchend', onUp)
    }
  }, [drag, imgSize])

  const confirmCrop = useCallback(() => {
    const img = imgRef.current
    if (!img) return
    const { naturalWidth, naturalHeight } = img
    const scaleX = naturalWidth / imgSize.w
    const scaleY = naturalHeight / imgSize.h
    const sx = crop.x * scaleX
    const sy = crop.y * scaleY
    const sw = crop.w * scaleX
    const sh = crop.h * scaleY
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(sw)
    canvas.height = Math.round(sh)
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      toast('ไม่สามารถประมวลผลรูปภาพได้')
      return
    }
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height)
    onConfirm(canvas.toDataURL('image/png'))
  }, [crop, imgSize, onConfirm, toast])

  const handle = (mode: DragMode, style: React.CSSProperties) => (
    <div
      className={`crop-handle crop-${mode}`}
      style={style}
      onMouseDown={startDrag(mode)}
      onTouchStart={startDrag(mode)}
    />
  )

  return (
    <div className="cropper-overlay" onMouseDown={(e) => e.stopPropagation()}>
      <div className="cropper-modal">
        <div className="cropper-title"><Icon name="crop" /> ตัดรูปภาพ</div>
        <div className="cropper-stage" ref={containerRef}>
          <img ref={imgRef} src={src} alt="crop" draggable={false} />
          {imgSize.w > 0 && (
            <>
              {/* dark overlay outside crop */}
              <div className="crop-mask-top" style={{ height: crop.y }} />
              <div className="crop-mask-bottom" style={{ height: imgSize.h - (crop.y + crop.h), top: crop.y + crop.h }} />
              <div className="crop-mask-left" style={{ width: crop.x, top: crop.y, height: crop.h }} />
              <div className="crop-mask-right" style={{ width: imgSize.w - (crop.x + crop.w), left: crop.x + crop.w, top: crop.y, height: crop.h }} />
              {/* crop box */}
              <div
                className="crop-box"
                style={{ left: crop.x, top: crop.y, width: crop.w, height: crop.h }}
                onMouseDown={startDrag('move')}
                onTouchStart={startDrag('move')}
              >
                <div className="crop-grid">
                  <span /><span /><span />
                  <span /><span /><span />
                  <span /><span /><span />
                </div>
                {handle('nw', { left: -6, top: -6 })}
                {handle('n', { left: '50%', top: -6, transform: 'translateX(-50%)' })}
                {handle('ne', { right: -6, top: -6 })}
                {handle('e', { right: -6, top: '50%', transform: 'translateY(-50%)' })}
                {handle('se', { right: -6, bottom: -6 })}
                {handle('s', { left: '50%', bottom: -6, transform: 'translateX(-50%)' })}
                {handle('sw', { left: -6, bottom: -6 })}
                {handle('w', { left: -6, top: '50%', transform: 'translateY(-50%)' })}
              </div>
            </>
          )}
        </div>
        <div className="cropper-hint">ลากกรอบเพื่อย้าย หรือลากมุมเพื่อขยาย-ย่อ ขนาดรูปที่ต้องการ</div>
        <div className="cropper-actions">
          <Button variant="light" onClick={onCancel}>ยกเลิก</Button>
          <Button variant="primary" onClick={confirmCrop}><Icon name="check" /> ตัดรูป</Button>
        </div>
      </div>
    </div>
  )
}
