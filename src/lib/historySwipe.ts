export const HISTORY_ACTION_WIDTH = 80
export function historySwipeOffset(dx: number, dy: number, initial = 0): number {
  if (Math.abs(dy) > Math.abs(dx)) return initial
  return Math.max(-HISTORY_ACTION_WIDTH,Math.min(HISTORY_ACTION_WIDTH,initial+dx))
}
export function snapHistorySwipe(offset: number): number {
  return Math.abs(offset)>HISTORY_ACTION_WIDTH/2 ? Math.sign(offset)*HISTORY_ACTION_WIDTH : 0
}
