import type { ElementType } from 'react'
import { ShoulderIcon, ChestIcon, BackIcon, LegIcon, BicepsIcon, TricepsIcon, CoreIcon, ArmsIcon } from '../components/AppIcon'
import type { BodyPart } from '../types'

/** 部位图标为统一人体区域示意；图表色仅用于区分类别，不改变统计口径。 */
export interface BodyPartMeta {
  icon: ElementType
  gradient: string
  hex: string
  soft: string
  text: string
  border: string
}
function meta(icon: ElementType, hex: string): BodyPartMeta {
  return { icon, hex, gradient: 'from-orange-500 to-amber-500', soft: 'bg-accent-soft', text: 'text-accent-light', border: 'border-accent/20' }
}
export const BODY_PART_META: Record<BodyPart, BodyPartMeta> = {
  肩: meta(ShoulderIcon, '#d98b45'),
  胸: meta(ChestIcon, '#e0663c'),
  背: meta(BackIcon, '#a2563a'),
  腿: meta(LegIcon, '#b9862f'),
  二头: meta(BicepsIcon, '#d97c55'),
  三头: meta(TricepsIcon, '#9c6b3f'),
  核心: meta(CoreIcon, '#7e8b4e'),
}
export function bodyPartMeta(bp: string): BodyPartMeta {
  if (bp === '手臂') return meta(ArmsIcon,'#d97c55')
  return BODY_PART_META[bp as BodyPart] ?? BODY_PART_META['肩']
}

/**
 * 部位在句子里的写法。
 *
 * 「胸 / 背 / 肩 / 腿」口语上带「部」，而「二头 / 三头 / 核心」不带——
 * 之前筛选按钮只给前四个补「部」，标题和搜索框却一律补，于是出现了
 * 「二头部动作」和「搜索胸部位的动作」这两种说法。
 */
const PART_WITH_SUFFIX = new Set(['胸', '背', '肩', '腿'])
export function partLabel(part: string): string {
  return PART_WITH_SUFFIX.has(part) ? `${part}部` : part
}
