import type { WorkoutSession } from '../types'
import { localNoonOf, localDateKeyOf, toLocalDateKey } from './date'
import { sessionVolume } from './set'
import { sessionMarkerKind } from './calendarDays'

export type BadgeTier = 'locked' | 'bronze' | 'silver' | 'gold' | 'platinum'
export type ActiveBadgeTier = Exclude<BadgeTier, 'locked'>

export interface TierStep {
  tier: ActiveBadgeTier
  label: string
  target: number
  reached: boolean
}

export interface AchievementItem {
  id: string
  title: string
  subtitle: string
  image: string
  unit: string
  value: number
  valueLabel: string
  tier: BadgeTier
  tierLabel: string
  tierLevel: number // 0..4
  unlocked: boolean
  nextTarget: number | null
  nextTierLabel: string | null
  remainingLabel: string
  progress: number // 0..1 toward next tier
  progressLabel: string
  detailNote?: string
  tiers: TierStep[]
}

export interface AchievementSummary {
  currentStreakWeeks: number
  bestStreakWeeks: number
  totalSessions: number
  totalVolumeTons: number
  maxSingleVolumeTons: number
  totalAerobicCount: number
  totalHours: number
  unlockedCount: number
  totalTierLevels: number
  maxTierLevels: number
  items: AchievementItem[]
}

const TIER_DEFS: { tier: ActiveBadgeTier; label: string }[] = [
  { tier: 'bronze', label: '青铜' },
  { tier: 'silver', label: '白银' },
  { tier: 'gold', label: '黄金' },
  { tier: 'platinum', label: '铂金' },
]

function mondayOf(date: Date): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0, 0)
  const day = (d.getDay() + 6) % 7 // Mon=0 .. Sun=6
  d.setDate(d.getDate() - day)
  return d
}

function weekKeyOf(date: Date): string {
  return toLocalDateKey(mondayOf(date))
}

function computeStreaks(sessions: WorkoutSession[], now = new Date()): { current: number; best: number } {
  const weekSet = new Set<string>()
  for (const s of sessions) {
    if (!s.finished || sessionMarkerKind(s) === 'rest') continue
    const key = localDateKeyOf(s.date)
    if (!key) continue
    weekSet.add(weekKeyOf(localNoonOf(key)))
  }
  if (weekSet.size === 0) return { current: 0, best: 0 }

  const sortedMondays = [...weekSet].sort().map(k => localNoonOf(k).getTime())
  const ONE_WEEK = 7 * 86400000
  let best = 1
  let run = 1
  for (let i = 1; i < sortedMondays.length; i++) {
    const diffDays = Math.round((sortedMondays[i] - sortedMondays[i - 1]) / 86400000)
    if (diffDays === 7) {
      run += 1
      if (run > best) best = run
    } else if (diffDays > 7) {
      run = 1
    }
  }

  const thisMonday = mondayOf(now)
  const thisKey = toLocalDateKey(thisMonday)
  const cursor = new Date(thisMonday.getTime())
  if (!weekSet.has(thisKey)) {
    cursor.setTime(cursor.getTime() - ONE_WEEK)
  }

  let current = 0
  while (weekSet.has(toLocalDateKey(cursor))) {
    current += 1
    cursor.setTime(cursor.getTime() - ONE_WEEK)
  }

  return { current, best }
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))

function formatNum(v: number, decimals: number): string {
  if (decimals === 0) return String(Math.floor(v))
  return Number(v.toFixed(decimals)).toString()
}

function buildTieredBadge(params: {
  id: string
  title: string
  subtitle: string
  image: string
  unit: string
  value: number
  decimals?: number
  thresholds: [number, number, number, number]
  detailNote?: string
}): AchievementItem {
  const { id, title, subtitle, image, unit, value, decimals = 0, thresholds, detailNote } = params
  const tiers: TierStep[] = TIER_DEFS.map((def, i) => ({
    tier: def.tier,
    label: def.label,
    target: thresholds[i],
    reached: value >= thresholds[i],
  }))

  let tierLevel = 0
  for (const step of tiers) {
    if (step.reached) tierLevel += 1
  }

  const tier: BadgeTier = tierLevel === 0 ? 'locked' : TIER_DEFS[tierLevel - 1].tier
  const tierLabel = tierLevel === 0 ? '未解锁' : TIER_DEFS[tierLevel - 1].label
  const nextStep = tierLevel < tiers.length ? tiers[tierLevel] : null
  const valStr = formatNum(value, decimals)

  let progress = 1
  let progressLabel = `满级 · ${valStr}${unit}`
  let remainingLabel = '已进化至最高铂金等级'

  if (nextStep) {
    progress = clamp01(nextStep.target > 0 ? value / nextStep.target : 0)
    progressLabel = `${valStr}/${nextStep.target} ${unit}`
    const diff = Math.max(0, nextStep.target - value)
    remainingLabel = `再累计 ${formatNum(diff, decimals)} ${unit}可进化为「${nextStep.label}」`
  }

  return {
    id,
    title,
    subtitle,
    image,
    unit,
    value,
    valueLabel: `${valStr} ${unit}`,
    tier,
    tierLabel,
    tierLevel,
    unlocked: tierLevel > 0,
    nextTarget: nextStep?.target ?? null,
    nextTierLabel: nextStep?.label ?? null,
    remainingLabel,
    progress,
    progressLabel,
    detailNote,
    tiers,
  }
}

export function computeAchievements(sessions: WorkoutSession[], now = new Date()): AchievementSummary {
  const valid = sessions.filter(s => s.finished && sessionMarkerKind(s) !== 'rest')
  const totalSessions = valid.length
  const totalAerobicCount = valid.filter(s => sessionMarkerKind(s) === 'aerobic').length
  const totalHours = valid.reduce((sum, s) => sum + Math.max(0, s.duration || 0), 0) / 3600

  let totalVolumeKg = 0
  let maxSingleVolumeKg = 0
  for (const s of valid) {
    if (sessionMarkerKind(s) !== 'strength') continue
    const vol = sessionVolume(s.exercises)
    totalVolumeKg += vol
    if (vol > maxSingleVolumeKg) maxSingleVolumeKg = vol
  }
  const totalVolumeTons = totalVolumeKg / 1000
  const maxSingleVolumeTons = maxSingleVolumeKg / 1000
  const { current: currentStreakWeeks, best: bestStreakWeeks } = computeStreaks(valid, now)

  const items: AchievementItem[] = [
    buildTieredBadge({
      id: 'sessions',
      title: '打卡达人',
      subtitle: '累计完成训练次数',
      image: '/assets/badge-first.svg',
      unit: '次',
      value: totalSessions,
      thresholds: [1, 15, 50, 150],
    }),
    buildTieredBadge({
      id: 'streak',
      title: '持之以恒',
      subtitle: '最长连续开练周数',
      image: '/assets/badge-streak.svg',
      unit: '周',
      value: bestStreakWeeks,
      thresholds: [2, 4, 12, 26],
      detailNote: currentStreakWeeks < bestStreakWeeks
        ? `历史最长 ${bestStreakWeeks} 周 · 当前连续 ${currentStreakWeeks} 周（再连续 ${bestStreakWeeks - currentStreakWeeks + 1} 周刷新纪录）`
        : `当前连续 ${currentStreakWeeks} 周，正在保持个人最长纪录`,
    }),
    buildTieredBadge({
      id: 'volume-total',
      title: '钢铁重锤',
      subtitle: '累计力量总容量',
      image: '/assets/badge-volume-10t.svg',
      unit: '吨',
      value: totalVolumeTons,
      decimals: 1,
      thresholds: [5, 25, 100, 300],
    }),
    buildTieredBadge({
      id: 'volume-single',
      title: '单次巨兽',
      subtitle: '单次训练最高容量',
      image: '/assets/badge-volume-50t.svg',
      unit: '吨',
      value: maxSingleVolumeTons,
      decimals: 1,
      thresholds: [2, 5, 10, 15],
    }),
    buildTieredBadge({
      id: 'aerobic',
      title: '有氧先锋',
      subtitle: '累计有氧训练次数',
      image: '/assets/badge-aerobic.svg',
      unit: '次',
      value: totalAerobicCount,
      thresholds: [3, 10, 30, 80],
    }),
    buildTieredBadge({
      id: 'hours',
      title: '全能战士',
      subtitle: '累计有效训练时长',
      image: '/assets/badge-pr.svg',
      unit: '小时',
      value: totalHours,
      decimals: 1,
      thresholds: [5, 25, 80, 200],
    }),
  ]

  return {
    currentStreakWeeks,
    bestStreakWeeks,
    totalSessions,
    totalVolumeTons,
    maxSingleVolumeTons,
    totalAerobicCount,
    totalHours,
    unlockedCount: items.filter(i => i.unlocked).length,
    totalTierLevels: items.reduce((sum, i) => sum + i.tierLevel, 0),
    maxTierLevels: items.length * 4,
    items,
  }
}
