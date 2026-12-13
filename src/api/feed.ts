import { cloudRequest, cloudWrite, readCloudJson } from './cloud'

export interface FeedAuthor {
  id: string
  username: string
  displayName?: string | null
  avatar?: string | null
}

export interface FeedComment {
  id: string
  author: FeedAuthor
  content: string
  createdAt: string
}

export interface FeedReaction {
  emoji: string
  count: number
  reacted: boolean
}

export interface FeedWorkoutSnapshot {
  title: string
  trainingType: string
  durationSeconds: number
  volumeKg: number
  workingSets: number
  exerciseCount: number
  distanceKm?: number | null
  localDate: string
}

export interface FeedPost {
  id: string
  author: FeedAuthor
  kind: 'WORKOUT' | 'MANUAL'
  sessionId?: string | null
  content?: string | null
  workout?: FeedWorkoutSnapshot | null
  mediaIds: string[]
  comments: FeedComment[]
  reactions: FeedReaction[]
  createdAt: string
}

export interface FeedPage {
  items: FeedPost[]
  nextCursor: string | null
}

export interface CoupleMember {
  id: string
  username: string
  displayName?: string | null
  avatar?: string | null
  moodEmoji?: string | null
  moodText?: string | null
  moodUpdatedAt?: string | null
  trainedToday?: boolean
}

export interface FeedWorkoutSetDetail {
  weightKg?: number | null
  reps?: number | null
  completed: boolean
  warmup: boolean
  rpe?: number | null
}

export interface FeedWorkoutExerciseDetail {
  name: string
  sets: FeedWorkoutSetDetail[]
}

export interface FeedWorkoutDetail {
  postId: string
  author: FeedAuthor
  title: string
  trainingType: string
  localDate: string
  durationSeconds: number
  distanceKm?: number | null
  volumeKg: number
  workingSets: number
  notes?: string | null
  exercises: FeedWorkoutExerciseDetail[]
}

export interface CoupleHeader {
  localDate: string
  members: CoupleMember[]
  weekly: {
    sessions: number
    durationSeconds: number
    volumeKg: number
  }
}

async function csrfCall(path: string, method: 'POST' | 'PUT' | 'DELETE', body?: unknown) {
  const csrf = await readCloudJson<{ token: string; headerName: string }>(await cloudRequest('/auth/csrf'))
  if (csrf.headerName !== 'X-CSRF-TOKEN' || typeof csrf.token !== 'string') {
    throw new Error('云服务响应格式不正确')
  }
  return cloudRequest(path, {
    method,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    headers: {
      'X-CSRF-TOKEN': csrf.token,
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
  })
}

export const feedMediaUrl = (id: string) => `${import.meta.env.BASE_URL}api/v1/feed/media/${encodeURIComponent(id)}`

export async function listFeedPosts(limit = 20, cursor?: string | null): Promise<FeedPage> {
  const qs = new URLSearchParams({ limit: String(limit) })
  if (cursor) qs.set('cursor', cursor)
  return readCloudJson<FeedPage>(await cloudRequest(`/feed/posts?${qs.toString()}`))
}

export async function getCoupleHeader(localDate: string): Promise<CoupleHeader> {
  return readCloudJson<CoupleHeader>(await cloudRequest(`/feed/couple-header?localDate=${encodeURIComponent(localDate)}`))
}

export async function updateDailyMood(localDate: string, emoji: string, text: string): Promise<void> {
  await csrfCall('/feed/mood', 'PUT', { localDate, emoji, text })
}

export async function compressImageForFeed(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  try {
    const maxDim = 1280
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height))
    const w = Math.max(1, Math.round(bitmap.width * scale))
    const h = Math.max(1, Math.round(bitmap.height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return file
    ctx.drawImage(bitmap, 0, 0, w, h)
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.82))
    return blob ?? file
  } finally {
    bitmap.close()
  }
}

export async function uploadFeedMedia(file: File): Promise<string> {
  const compressed = await compressImageForFeed(file)
  const form = new FormData()
  form.append('file', compressed, 'photo.jpg')
  const res = await readCloudJson<{ id: string }>(await cloudWrite('/feed/media', form))
  return res.id
}

export async function createFeedPost(content: string, mediaIds: string[]): Promise<FeedPost> {
  return readCloudJson<FeedPost>(await csrfCall('/feed/posts', 'POST', { content, mediaIds }))
}

export async function deleteFeedPost(postId: string): Promise<void> {
  await csrfCall(`/feed/posts/${encodeURIComponent(postId)}`, 'DELETE')
}

export async function addFeedComment(postId: string, content: string): Promise<FeedComment> {
  return readCloudJson<FeedComment>(await csrfCall(`/feed/posts/${encodeURIComponent(postId)}/comments`, 'POST', { content }))
}

export async function deleteFeedComment(commentId: string): Promise<void> {
  await csrfCall(`/feed/comments/${encodeURIComponent(commentId)}`, 'DELETE')
}

export async function toggleFeedReaction(postId: string, emoji: string): Promise<FeedReaction[]> {
  return readCloudJson<FeedReaction[]>(await csrfCall(`/feed/posts/${encodeURIComponent(postId)}/reactions`, 'POST', { emoji }))
}

export async function getFeedUnreadCount(): Promise<number> {
  const res = await readCloudJson<{ count: number }>(await cloudRequest('/feed/unread'))
  return res.count
}

export async function markFeedRead(): Promise<void> {
  await csrfCall('/feed/read', 'POST')
}

export async function getFeedWorkoutDetail(postId: string): Promise<FeedWorkoutDetail> {
  return readCloudJson<FeedWorkoutDetail>(await cloudRequest(`/feed/posts/${encodeURIComponent(postId)}/workout-detail`))
}
