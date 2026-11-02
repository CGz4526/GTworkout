import type { Exercise, WorkoutTemplate } from '../types'

/** One rule for home/preview symbols; template names and saved content are untouched. */
export function templateBodyPart(template: WorkoutTemplate, definitions: Exercise[]): string | null {
  const byId = new Map(definitions.map(item=>[item.id,item]))
  const counts = new Map<string,number>()
  for (const item of template.items) {
    let part = byId.get(item.exerciseId)?.bodyPart
    if (!part || part === '未知') continue
    if (part === '二头' || part === '三头') part = '手臂'
    counts.set(part,(counts.get(part)??0)+1)
  }
  return [...counts].sort((a,b)=>b[1]-a[1])[0]?.[0] ?? null
}
