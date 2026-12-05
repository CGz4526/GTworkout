/** Maps template/exercise body part labels to minimalist muscle highlight illustrations. */
export function muscleAssetOf(part: string | null | undefined, templateName?: string): string | null {
  const hint = `${part ?? ''} ${templateName ?? ''}`
  if (/胸/.test(hint)) return '/assets/muscle-chest.jpg'
  if (/背/.test(hint)) return '/assets/muscle-back.jpg'
  if (/肩/.test(hint)) return '/assets/muscle-shoulder.jpg'
  if (/腿|臀/.test(hint)) return '/assets/muscle-leg.jpg'
  if (/手臂|二头|三头|臂/.test(hint)) return '/assets/muscle-arm.jpg'
  if (/核心|腹/.test(hint)) return '/assets/muscle-core.jpg'
  return null
}
