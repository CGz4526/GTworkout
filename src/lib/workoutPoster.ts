import type { ExerciseRecord } from '../types'
import { isCountedSet, sessionVolume } from './set'

export interface WorkoutPosterInput {
  title: string
  dateIso: string
  durationSeconds: number
  isAerobic: boolean
  distanceKm?: number
  exercises: ExerciseRecord[]
  userName?: string
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise(resolve => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = src
  })
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function formatDurationLabel(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  if (h > 0) return `${h}h ${m}m`
  return `${Math.max(1, m)} 分钟`
}

export async function renderWorkoutPoster(input: WorkoutPosterInput): Promise<string> {
  const W = 1080
  const completedExercises = input.exercises.filter(ex => ex.sets.some(isCountedSet))
  const shownExercises = input.isAerobic ? [] : completedExercises.slice(0, 6)
  const listHeight = shownExercises.length > 0 ? 110 + shownExercises.length * 76 : 0
  const H = Math.max(1220, 960 + listHeight)

  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable')

  // Background gradient
  const bg = ctx.createLinearGradient(0, 0, W, H)
  bg.addColorStop(0, '#F8FAFC')
  bg.addColorStop(0.55, '#F0FDFA')
  bg.addColorStop(1, '#F1F5F9')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // Soft decorative radial glow
  const glow = ctx.createRadialGradient(W * 0.85, 160, 20, W * 0.85, 160, 420)
  glow.addColorStop(0, 'rgba(13, 148, 136, 0.16)')
  glow.addColorStop(1, 'rgba(13, 148, 136, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, W, 620)

  const FONT = '"PingFang SC", "Microsoft YaHei", -apple-system, BlinkMacSystemFont, sans-serif'

  // Top brand & date
  ctx.fillStyle = '#0D9488'
  roundRect(ctx, 72, 68, 224, 48, 24)
  ctx.fill()
  ctx.fillStyle = '#FFFFFF'
  ctx.font = `700 22px ${FONT}`
  ctx.textBaseline = 'middle'
  ctx.fillText('GTWORKOUT', 112, 93)

  const d = new Date(input.dateIso)
  const dateText = Number.isNaN(d.getTime())
    ? ''
    : `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 · 周${'日一二三四五六'[d.getDay()]}`
  ctx.fillStyle = '#64748B'
  ctx.font = `500 26px ${FONT}`
  ctx.textAlign = 'right'
  ctx.fillText(dateText, W - 72, 93)
  ctx.textAlign = 'left'

  // Hero card
  ctx.save()
  ctx.shadowColor = 'rgba(15, 23, 42, 0.06)'
  ctx.shadowBlur = 32
  ctx.shadowOffsetY = 12
  ctx.fillStyle = '#FFFFFF'
  roundRect(ctx, 72, 152, W - 144, 340, 36)
  ctx.fill()
  ctx.restore()

  // Trophy image
  const trophy = await loadImage('/assets/badge-volume-50t.jpg')
  const trophyX = (W - 168) / 2
  const trophyY = 186
  ctx.save()
  roundRect(ctx, trophyX, trophyY, 168, 168, 32)
  ctx.clip()
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(trophyX, trophyY, 168, 168)
  if (trophy) {
    ctx.drawImage(trophy, trophyX, trophyY, 168, 168)
  }
  ctx.restore()

  ctx.textAlign = 'center'
  ctx.fillStyle = '#0F172A'
  ctx.font = `700 44px ${FONT}`
  ctx.fillText(input.title || '自由训练', W / 2, 398)

  ctx.fillStyle = '#0D9488'
  ctx.font = `600 24px ${FONT}`
  const subtitle = input.userName ? `${input.userName} · 训练完成，收下今天的积累` : '训练完成 · 收下今天的积累'
  ctx.fillText(subtitle, W / 2, 448)
  ctx.textAlign = 'left'

  // KPI Grid
  const volumeKg = input.isAerobic ? 0 : Math.round(sessionVolume(input.exercises))
  const workingSets = input.exercises.reduce((sum, ex) => sum + ex.sets.filter(isCountedSet).length, 0)
  const kpis = input.isAerobic
    ? [
        { label: '训练时长', value: formatDurationLabel(input.durationSeconds), accent: true },
        { label: '有氧距离', value: input.distanceKm ? `${input.distanceKm} km` : '—', accent: false },
      ]
    : [
        { label: '训练时长', value: formatDurationLabel(input.durationSeconds), accent: false },
        {
          label: '力量总容量',
          value: volumeKg >= 1000 ? `${(volumeKg / 1000).toFixed(2)} 吨` : `${volumeKg} kg`,
          accent: true,
        },
        { label: '完成动作', value: `${completedExercises.length} 个`, accent: false },
        { label: '有效工作组', value: `${workingSets} 组`, accent: false },
      ]

  const cols = 2
  const gap = 24
  const cardW = (W - 144 - gap) / cols
  const cardH = 148
  const kpiTop = 524

  kpis.forEach((kpi, idx) => {
    const col = idx % cols
    const row = Math.floor(idx / cols)
    const x = 72 + col * (cardW + gap)
    const y = kpiTop + row * (cardH + gap)

    ctx.fillStyle = '#FFFFFF'
    roundRect(ctx, x, y, cardW, cardH, 28)
    ctx.fill()
    ctx.strokeStyle = kpi.accent ? 'rgba(13, 148, 136, 0.35)' : 'rgba(15, 23, 42, 0.06)'
    ctx.lineWidth = 2
    ctx.stroke()

    ctx.fillStyle = '#64748B'
    ctx.font = `500 24px ${FONT}`
    ctx.fillText(kpi.label, x + 32, y + 48)

    ctx.fillStyle = kpi.accent ? '#0D9488' : '#0F172A'
    ctx.font = `700 42px ${FONT}`
    ctx.fillText(kpi.value, x + 32, y + 104)
  })

  // Exercise Breakdown
  if (shownExercises.length > 0) {
    const listTop = kpiTop + Math.ceil(kpis.length / 2) * (cardH + gap) + 12
    const boxH = 84 + shownExercises.length * 76
    ctx.fillStyle = '#FFFFFF'
    roundRect(ctx, 72, listTop, W - 144, boxH, 32)
    ctx.fill()

    ctx.fillStyle = '#0F172A'
    ctx.font = `700 28px ${FONT}`
    ctx.fillText('训练明细', 108, listTop + 48)

    if (completedExercises.length > shownExercises.length) {
      ctx.fillStyle = '#64748B'
      ctx.font = `500 22px ${FONT}`
      ctx.textAlign = 'right'
      ctx.fillText(`共 ${completedExercises.length} 项`, W - 108, listTop + 48)
      ctx.textAlign = 'left'
    }

    shownExercises.forEach((ex, i) => {
      const done = ex.sets.filter(isCountedSet)
      const best = done.reduce((acc, s) => ((s.weight ?? 0) > (acc.weight ?? 0) ? s : acc), done[0])
      const rowY = listTop + 104 + i * 76

      ctx.strokeStyle = 'rgba(15, 23, 42, 0.06)'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.moveTo(108, rowY - 34)
      ctx.lineTo(W - 108, rowY - 34)
      ctx.stroke()

      ctx.fillStyle = '#0F172A'
      ctx.font = `600 26px ${FONT}`
      ctx.fillText(`${i + 1}. ${ex.exerciseName}`, 108, rowY + 4)

      ctx.fillStyle = '#0D9488'
      ctx.font = `600 24px ${FONT}`
      ctx.textAlign = 'right'
      const bestStr = best?.weight ? `最高 ${best.weight}kg × ${best.reps ?? '-'}` : ''
      ctx.fillText(`${done.length} 组${bestStr ? ` · ${bestStr}` : ''}`, W - 108, rowY + 4)
      ctx.textAlign = 'left'
    })
  }

  // Footer
  ctx.fillStyle = '#94A3B8'
  ctx.font = `500 22px ${FONT}`
  ctx.fillText('GTworkout · 科学记录每一次突破', 72, H - 56)
  ctx.textAlign = 'right'
  ctx.fillStyle = '#0D9488'
  ctx.font = `600 22px ${FONT}`
  ctx.fillText('gtworkout.top', W - 72, H - 56)
  ctx.textAlign = 'left'

  return canvas.toDataURL('image/png')
}

export function downloadPoster(dataUrl: string, filename: string) {
  const a = document.createElement('a')
  a.href = dataUrl
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
}
