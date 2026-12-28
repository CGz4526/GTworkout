import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, Dumbbell, Flame, HeartHandshake, ImagePlus, MessageCircle, Plus, Send, Sparkles, Trash2, X } from 'lucide-react'
import {
  addFeedComment,
  createFeedPost,
  deleteFeedComment,
  deleteFeedPost,
  feedMediaUrl,
  getCoupleHeader,
  getFeedWorkoutDetail,
  listFeedPosts,
  markFeedRead,
  toggleFeedReaction,
  updateDailyMood,
  uploadFeedMedia,
  type CoupleHeader,
  type FeedAuthor,
  type FeedPost,
  type FeedWorkoutDetail,
} from '../api/feed'
import { useWorkspace } from '../data/useWorkspace'
import { toLocalDateKey } from '../lib/date'
import { muscleAssetOf } from '../lib/muscleAsset'
import SheetFrame from '../components/SheetFrame'
import ConfirmDialog from '../components/ConfirmDialog'
import UserAvatar from '../components/UserAvatar'

const REACTION_EMOJIS = ['❤️', '💪', '🔥'] as const
const MOOD_EMOJIS = ['🔥', '💪', '🥤', '🥗', '😴', '💕', '✨', '🫶'] as const

function displayNameOf(author: Pick<FeedAuthor, 'username' | 'displayName'>) {
  return author.displayName?.trim() || author.username
}

function formatRelativeTime(iso: string): string {
  const ts = Date.parse(iso)
  if (!Number.isFinite(ts)) return ''
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000))
  if (diffSec < 60) return '刚刚'
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分钟前`
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} 小时前`
  const d = new Date(ts)
  return `${d.getMonth() + 1}月${d.getDate()}日 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

function formatDuration(seconds: number): string {
  const m = Math.max(1, Math.round(seconds / 60))
  if (m < 60) return `${m} 分钟`
  const h = Math.floor(m / 60)
  const rem = m % 60
  return rem > 0 ? `${h}h ${rem}m` : `${h} 小时`
}

export default function Feed() {
  const workspace = useWorkspace()
  const todayKey = toLocalDateKey(new Date())

  const [header, setHeader] = useState<CoupleHeader | null>(null)
  const [posts, setPosts] = useState<FeedPost[]>([])
  const [nextCursor, setNextCursor] = useState<string | null>(null)
  const [loading, setLoading] = useState(() => Boolean(workspace.user))
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState('')

  // Composer state
  const [composerOpen, setComposerOpen] = useState(false)
  const [draftText, setDraftText] = useState('')
  const [draftPhotos, setDraftPhotos] = useState<{ file: File; preview: string }[]>([])
  const [posting, setPosting] = useState(false)
  const [composerError, setComposerError] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Mood editor state
  const [moodOpen, setMoodOpen] = useState(false)
  const [moodEmoji, setMoodEmoji] = useState('🔥')
  const [moodText, setMoodText] = useState('')
  const [savingMood, setSavingMood] = useState(false)

  // Comments & Delete & Lightbox
  const [commentOpenId, setCommentOpenId] = useState<string | null>(null)
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({})
  const [sendingCommentFor, setSendingCommentFor] = useState<string | null>(null)
  const [deletingPostId, setDeletingPostId] = useState<string | null>(null)
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null)
  const [detailOpen, setDetailOpen] = useState(false)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState('')
  const [workoutDetail, setWorkoutDetail] = useState<FeedWorkoutDetail | null>(null)

  const openWorkoutDetail = async (postId: string) => {
    setDetailOpen(true)
    setDetailLoading(true)
    setDetailError('')
    setWorkoutDetail(null)
    try {
      const data = await getFeedWorkoutDetail(postId)
      setWorkoutDetail(data)
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : '训练详情加载失败')
    } finally {
      setDetailLoading(false)
    }
  }

  useEffect(() => {
    if (!workspace.user) return
    let cancelled = false
    Promise.all([getCoupleHeader(todayKey), listFeedPosts(20, null)])
      .then(([hdr, page]) => {
        if (cancelled) return
        setHeader(hdr)
        setPosts(page.items)
        setNextCursor(page.nextCursor)
        setError('')
        void markFeedRead().then(() => window.dispatchEvent(new CustomEvent('feed-read'))).catch(() => {})
      })
      .catch(err => {
        if (cancelled) return
        setError(err instanceof Error ? err.message : '动态加载失败，请检查网络')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => { cancelled = true }
  }, [workspace.user, todayKey])

  const loadMore = async () => {
    if (!nextCursor || loadingMore) return
    setLoadingMore(true)
    try {
      const page = await listFeedPosts(20, nextCursor)
      setPosts(prev => [...prev, ...page.items])
      setNextCursor(page.nextCursor)
    } catch {
      setError('加载更多失败')
    } finally {
      setLoadingMore(false)
    }
  }

  const pickPhotos = (files: FileList | null) => {
    if (!files) return
    const remain = 4 - draftPhotos.length
    if (remain <= 0) return
    const next = Array.from(files).slice(0, remain).map(file => ({
      file,
      preview: URL.createObjectURL(file),
    }))
    setDraftPhotos(prev => [...prev, ...next])
  }

  const removeDraftPhoto = (idx: number) => {
    setDraftPhotos(prev => {
      const target = prev[idx]
      if (target) URL.revokeObjectURL(target.preview)
      return prev.filter((_, i) => i !== idx)
    })
  }

  const closeComposer = () => {
    if (posting) return
    draftPhotos.forEach(p => URL.revokeObjectURL(p.preview))
    setDraftPhotos([])
    setDraftText('')
    setComposerError('')
    setComposerOpen(false)
  }

  const submitPost = async (e: React.FormEvent) => {
    e.preventDefault()
    if (posting) return
    const text = draftText.trim()
    if (!text && draftPhotos.length === 0) {
      setComposerError('写点什么或选张照片再发吧')
      return
    }
    setPosting(true)
    setComposerError('')
    try {
      const mediaIds: string[] = []
      for (const p of draftPhotos) {
        const id = await uploadFeedMedia(p.file)
        mediaIds.push(id)
      }
      const created = await createFeedPost(text, mediaIds)
      setPosts(prev => [created, ...prev])
      draftPhotos.forEach(p => URL.revokeObjectURL(p.preview))
      setDraftPhotos([])
      setDraftText('')
      setComposerOpen(false)
    } catch (err) {
      setComposerError(err instanceof Error ? err.message : '发送失败，请重试')
    } finally {
      setPosting(false)
    }
  }

  const handleToggleReaction = async (postId: string, emoji: string) => {
    try {
      const updated = await toggleFeedReaction(postId, emoji)
      setPosts(prev => prev.map(p => (p.id === postId ? { ...p, reactions: updated } : p)))
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败，请重试')
    }
  }

  const handleAddComment = async (postId: string) => {
    const text = (commentDrafts[postId] ?? '').trim()
    if (!text || sendingCommentFor === postId) return
    setSendingCommentFor(postId)
    try {
      const added = await addFeedComment(postId, text)
      setPosts(prev => prev.map(p => (p.id === postId ? { ...p, comments: [...p.comments, added] } : p)))
      setCommentDrafts(prev => ({ ...prev, [postId]: '' }))
    } catch (err) {
      setError(err instanceof Error ? err.message : '评论发送失败')
    } finally {
      setSendingCommentFor(null)
    }
  }

  const handleDeleteComment = async (postId: string, commentId: string) => {
    try {
      await deleteFeedComment(commentId)
      setPosts(prev => prev.map(p => (p.id === postId ? { ...p, comments: p.comments.filter(c => c.id !== commentId) } : p)))
    } catch { /* ignore */ }
  }

  const confirmDeletePost = async () => {
    if (!deletingPostId) return
    const target = deletingPostId
    setDeletingPostId(null)
    try {
      await deleteFeedPost(target)
      setPosts(prev => prev.filter(p => p.id !== target))
    } catch (err) {
      setError(err instanceof Error ? err.message : '删除失败')
    }
  }

  const openMyMood = () => {
    const me = header?.members.find(m => m.id === workspace.user?.id)
    setMoodEmoji(me?.moodEmoji || '🔥')
    setMoodText(me?.moodText || '')
    setMoodOpen(true)
  }

  const submitMood = async (e: React.FormEvent) => {
    e.preventDefault()
    if (savingMood) return
    setSavingMood(true)
    try {
      await updateDailyMood(todayKey, moodEmoji, moodText)
      const hdr = await getCoupleHeader(todayKey)
      setHeader(hdr)
      setMoodOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : '心情更新失败')
    } finally {
      setSavingMood(false)
    }
  }

  if (!workspace.user) {
    return (
      <div className="px-4 pt-5 space-y-4">
        <header>
          <h1 className="text-xl font-semibold text-primary">动态</h1>
          <p className="text-xs text-muted">双人专属健身空间</p>
        </header>
        <section className="spotlight-card p-8 text-center space-y-3">
          <HeartHandshake size={28} className="mx-auto text-accent" />
          <p className="text-sm text-secondary">登录后查看彼此的训练动态与心情</p>
          <Link to="/settings" className="ui-primary text-xs">去登录</Link>
        </section>
      </div>
    )
  }

  return (
    <div className="px-4 pt-5 space-y-4 pb-8">
      {/* Header */}
      <header className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold text-primary">动态</h1>
          <p className="text-xs text-muted">记录每一次挥汗与陪伴</p>
        </div>
        <button
          type="button"
          onClick={() => setComposerOpen(true)}
          className="star-cta h-9 px-3.5 rounded-full text-xs inline-flex items-center gap-1"
        >
          <Plus size={14} /> 发动态
        </button>
      </header>

      {error && <p role="alert" className="ui-notice text-xs text-red-500">{error}</p>}

      {/* Couple Daily Mood & Weekly Together Card */}
      {header && (
        <section className="spotlight-card p-4 space-y-3.5" aria-label="双人状态">
          <div className="grid grid-cols-2 gap-2.5">
            {header.members.map(member => {
              const isMe = member.id === workspace.user?.id
              const name = displayNameOf(member)
              const trained = Boolean(member.trainedToday)
              return (
                <button
                  key={member.id}
                  type="button"
                  disabled={!isMe}
                  onClick={isMe ? openMyMood : undefined}
                  className={`rounded-2xl border p-3 text-left transition flex items-start gap-2.5 ${
                    isMe
                      ? 'bg-surface-0 border-accent/35 hover:border-accent/60 active:scale-[0.98]'
                      : 'bg-surface-0/70 border-border/70 cursor-default'
                  }`}
                >
                  <div className="relative shrink-0">
                    <div className={trained ? 'trained-avatar-ring' : ''}>
                      <UserAvatar avatar={member.avatar} name={name} sizeClass="w-10 h-10" textClass="text-sm" />
                    </div>
                    {trained && (
                      <span
                        title="今日已训练"
                        className="absolute -top-1.5 -left-1.5 px-1 h-4 rounded-full bg-gradient-to-r from-pink-500 to-rose-400 text-white text-[9px] font-bold leading-4 shadow-xs tracking-tight"
                      >
                        已练
                      </span>
                    )}
                    <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-surface-1 border border-border flex items-center justify-center text-xs shadow-xs">
                      {member.moodEmoji || (isMe ? '➕' : '💤')}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1">
                      <strong className="text-xs font-semibold text-primary truncate">{name}</strong>
                      {isMe && <span className="text-[10px] text-accent-light shrink-0">改状态</span>}
                    </div>
                    <p className="text-[11px] text-secondary line-clamp-2 mt-0.5 leading-snug">
                      {member.moodText || (member.moodEmoji ? '今日已打卡心情' : isMe ? '点我记今天心情…' : '今天还没写状态')}
                    </p>
                  </div>
                </button>
              )
            })}
          </div>

          <div className="rounded-xl bg-gradient-to-r from-pink-500/[0.09] via-rose-400/[0.08] to-pink-500/[0.09] border border-pink-400/25 px-3 py-2 flex items-center justify-between text-xs tabular-nums">
            <span className="inline-flex items-center gap-1.5 text-secondary font-medium">
              <Sparkles size={13} className="text-pink-500 dark:text-pink-300" />
              本周两人合练
            </span>
            <span className="text-primary font-semibold">
              {header.weekly.sessions} 次 · {header.weekly.volumeKg >= 1000 ? `${(header.weekly.volumeKg / 1000).toFixed(1)}t` : `${Math.round(header.weekly.volumeKg)}kg`} · {Math.round(header.weekly.durationSeconds / 60)}分
            </span>
          </div>
        </section>
      )}

      {/* Feed Timeline */}
      {loading ? (
        <div className="spotlight-card p-8 text-center text-xs text-muted">正在加载动态…</div>
      ) : posts.length === 0 ? (
        <section className="spotlight-card p-8 text-center space-y-2.5">
          <Dumbbell size={26} className="mx-auto text-muted" />
          <p className="text-sm text-secondary">还没有动态</p>
          <p className="text-xs text-muted">完成一场训练会自动同步到这里，也可以现在发第一条图文</p>
        </section>
      ) : (
        <div className="space-y-3">
          {posts.map(post => {
            const isMine = post.author.id === workspace.user?.id
            const authorName = displayNameOf(post.author)
            const authorTrainedToday = Boolean(header?.members.find(m => m.id === post.author.id)?.trainedToday)
            const workout = post.workout
            const muscleImg = workout ? muscleAssetOf(null, workout.title) : null
            const commentsExpanded = commentOpenId === post.id || post.comments.length > 0

            return (
              <article key={post.id} className="anim-row spotlight-card p-4 space-y-3">
                {/* Post Header */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className={authorTrainedToday ? 'trained-avatar-ring shrink-0' : 'shrink-0'}>
                      <UserAvatar avatar={post.author.avatar} name={authorName} sizeClass="w-9 h-9" textClass="text-sm" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <strong className="text-sm font-semibold text-primary truncate">{authorName}</strong>
                        {post.kind === 'WORKOUT' && (
                          <span className="px-1.5 py-0.5 rounded bg-pink-500/12 text-pink-600 dark:text-pink-300 text-[10px] font-medium shrink-0">
                            完成训练
                          </span>
                        )}
                      </div>
                      <span className="block text-[11px] text-muted">{formatRelativeTime(post.createdAt)}</span>
                    </div>
                  </div>
                  {isMine && (
                    <button
                      type="button"
                      aria-label="删除这条动态"
                      onClick={() => setDeletingPostId(post.id)}
                      className="w-7 h-7 rounded-lg text-muted hover:text-red-500 inline-flex items-center justify-center shrink-0"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>

                {/* Workout Summary Card (clickable to view read-only detail) */}
                {post.kind === 'WORKOUT' && workout && (
                  <button
                    type="button"
                    onClick={() => void openWorkoutDetail(post.id)}
                    className="w-full text-left rounded-2xl border border-pink-400/25 bg-gradient-to-br from-pink-500/[0.07] via-surface-0 to-surface-0 p-3 flex items-center gap-3 active:scale-[0.99] transition hover:border-pink-400/50"
                  >
                    {muscleImg ? (
                      <div className="w-12 h-12 rounded-xl bg-white ring-1 ring-pink-200/70 overflow-hidden shrink-0 flex items-center justify-center">
                        <img src={muscleImg} alt={workout.title} className="w-full h-full object-contain" loading="lazy" />
                      </div>
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-pink-500/15 text-pink-600 dark:text-pink-300 shrink-0 flex items-center justify-center">
                        <Dumbbell size={20} />
                      </div>
                    )}
                    <div className="min-w-0 flex-1 space-y-1">
                      <strong className="block text-sm font-semibold text-primary truncate">{workout.title}</strong>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-secondary tabular-nums">
                        <span>{formatDuration(workout.durationSeconds)}</span>
                        {workout.trainingType === 'AEROBIC' ? (
                          <span>{workout.distanceKm ? `${workout.distanceKm} km` : '有氧打卡'}</span>
                        ) : (
                          <>
                            <span>{workout.exerciseCount} 动作 · {workout.workingSets} 组</span>
                            {workout.volumeKg > 0 && (
                              <span className="text-accent-light font-semibold inline-flex items-center gap-0.5">
                                <Flame size={11} />
                                {workout.volumeKg >= 1000 ? `${(workout.volumeKg / 1000).toFixed(2)} 吨` : `${Math.round(workout.volumeKg)} kg`}
                              </span>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                    <ChevronRight size={16} className="text-muted shrink-0" />
                  </button>
                )}

                {/* Manual Text Content */}
                {post.content && (
                  <p className="text-sm text-primary whitespace-pre-wrap leading-relaxed break-words">{post.content}</p>
                )}

                {/* Photo Grid */}
                {post.mediaIds.length > 0 && (
                  <div className={`grid gap-1.5 ${post.mediaIds.length === 1 ? 'grid-cols-1 max-w-[82%]' : 'grid-cols-2'}`}>
                    {post.mediaIds.map(mid => {
                      const src = feedMediaUrl(mid)
                      return (
                        <button
                          key={mid}
                          type="button"
                          onClick={() => setLightboxUrl(src)}
                          className={`rounded-xl overflow-hidden bg-surface-2 border border-border/50 block ${
                            post.mediaIds.length === 1 ? 'max-h-72' : 'aspect-square'
                          }`}
                        >
                          <img src={src} alt="动态照片" loading="lazy" className="w-full h-full object-cover block" />
                        </button>
                      )
                    })}
                  </div>
                )}

                {/* Reactions & Comment Trigger */}
                <div className="flex items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {REACTION_EMOJIS.map(emoji => {
                      const info = post.reactions.find(r => r.emoji === emoji)
                      const reacted = info?.reacted ?? false
                      const count = info?.count ?? 0
                      return (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => void handleToggleReaction(post.id, emoji)}
                          className={`h-7 px-2.5 rounded-full border text-xs inline-flex items-center gap-1 transition active:scale-95 ${
                            reacted
                              ? 'bg-accent-soft border-accent/45 text-accent-light font-semibold'
                              : 'bg-surface-0 border-border text-secondary hover:border-accent/30'
                          }`}
                        >
                          <span>{emoji}</span>
                          {count > 0 && <span className="tabular-nums text-[11px]">{count}</span>}
                        </button>
                      )
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => setCommentOpenId(cur => (cur === post.id ? null : post.id))}
                    className="h-7 px-2.5 rounded-full bg-surface-0 border border-border text-xs text-secondary inline-flex items-center gap-1 hover:text-primary transition"
                  >
                    <MessageCircle size={13} />
                    <span>{post.comments.length > 0 ? post.comments.length : '评论'}</span>
                  </button>
                </div>

                {/* Inline Comments */}
                {commentsExpanded && (
                  <div className="rounded-xl bg-surface-0/80 border border-border/60 p-2.5 space-y-2">
                    {post.comments.map(c => (
                      <div key={c.id} className="flex items-start justify-between gap-2 text-xs leading-relaxed">
                        <div className="min-w-0 flex-1 break-words">
                          <strong className="font-semibold text-primary mr-1.5">{displayNameOf(c.author)}:</strong>
                          <span className="text-secondary">{c.content}</span>
                        </div>
                        {c.author.id === workspace.user?.id && (
                          <button
                            type="button"
                            aria-label="删除评论"
                            onClick={() => void handleDeleteComment(post.id, c.id)}
                            className="text-muted hover:text-red-500 shrink-0 p-0.5"
                          >
                            <X size={12} />
                          </button>
                        )}
                      </div>
                    ))}

                    <form
                      className="flex items-center gap-1.5 pt-0.5"
                      onSubmit={e => {
                        e.preventDefault()
                        void handleAddComment(post.id)
                      }}
                    >
                      <input
                        type="text"
                        maxLength={500}
                        value={commentDrafts[post.id] ?? ''}
                        onChange={e => setCommentDrafts(prev => ({ ...prev, [post.id]: e.target.value }))}
                        placeholder="写一句鼓励或评论…"
                        className="flex-1 h-10 md:h-8 px-3 md:px-2.5 rounded-lg bg-surface-1 border border-border text-[16px] md:text-xs text-primary outline-none focus:border-accent"
                      />
                      <button
                        type="submit"
                        disabled={sendingCommentFor === post.id || !(commentDrafts[post.id] ?? '').trim()}
                        aria-label="发送评论"
                        className="h-10 w-10 md:h-8 md:w-8 rounded-lg bg-action text-on-action inline-flex items-center justify-center disabled:opacity-35 shrink-0"
                      >
                        <Send size={13} />
                      </button>
                    </form>
                  </div>
                )}
              </article>
            )
          })}

          {nextCursor && (
            <button
              type="button"
              disabled={loadingMore}
              onClick={() => void loadMore()}
              className="ui-secondary w-full text-xs"
            >
              {loadingMore ? '加载中…' : '加载更早动态'}
            </button>
          )}
        </div>
      )}

      {/* Composer Sheet */}
      <SheetFrame open={composerOpen} title="发一条动态" onClose={closeComposer}>
        <form className="space-y-4" onSubmit={e => void submitPost(e)}>
          <textarea
            rows={4}
            maxLength={1000}
            value={draftText}
            onChange={e => setDraftText(e.target.value)}
            placeholder="分享今天练完的感觉、美食或者合照…"
            className="ui-input py-2.5 resize-none"
          />

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-muted">
              <span>照片（最多 4 张，自动压缩）</span>
              <span>{draftPhotos.length}/4</span>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {draftPhotos.map((p, idx) => (
                <div key={p.preview} className="relative aspect-square rounded-xl overflow-hidden border border-border bg-surface-2">
                  <img src={p.preview} alt="" className="w-full h-full object-cover" />
                  <button
                    type="button"
                    aria-label="移除照片"
                    onClick={() => removeDraftPhoto(idx)}
                    className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/65 text-white flex items-center justify-center"
                  >
                    <X size={11} />
                  </button>
                </div>
              ))}
              {draftPhotos.length < 4 && (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="aspect-square rounded-xl border border-dashed border-border bg-surface-0 flex flex-col items-center justify-center gap-1 text-muted hover:text-accent hover:border-accent/50 transition"
                >
                  <ImagePlus size={18} />
                  <span className="text-[10px]">选图</span>
                </button>
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={e => {
                pickPhotos(e.target.files)
                e.target.value = ''
              }}
            />
          </div>

          {composerError && <p role="alert" className="text-xs text-red-500">{composerError}</p>}

          <div className="sheet-actions">
            <button type="button" className="ui-secondary" disabled={posting} onClick={closeComposer}>取消</button>
            <button type="submit" className="ui-primary" disabled={posting || (!draftText.trim() && draftPhotos.length === 0)}>
              {posting ? '发布中…' : '发布动态'}
            </button>
          </div>
        </form>
      </SheetFrame>

      {/* Daily Mood Sheet */}
      <SheetFrame open={moodOpen} title="更新今日状态" onClose={() => { if (!savingMood) setMoodOpen(false) }}>
        <form className="space-y-4" onSubmit={e => void submitMood(e)}>
          <div>
            <span className="text-xs text-secondary block mb-2">选择今日表情</span>
            <div className="flex flex-wrap gap-2">
              {MOOD_EMOJIS.map(em => (
                <button
                  key={em}
                  type="button"
                  onClick={() => setMoodEmoji(em)}
                  className={`w-10 h-10 rounded-full border text-lg flex items-center justify-center transition ${
                    moodEmoji === em ? 'border-accent bg-accent-soft ring-1 ring-accent' : 'border-border bg-surface-0'
                  }`}
                >
                  {em}
                </button>
              ))}
            </div>
          </div>
          <div>
            <span className="text-xs text-secondary block mb-1.5">今日一句话（最多 30 字）</span>
            <input
              type="text"
              maxLength={30}
              value={moodText}
              onChange={e => setMoodText(e.target.value)}
              placeholder="例如：今晚去练背、快乐休息日…"
              className="ui-input"
            />
          </div>
          <div className="sheet-actions">
            <button type="button" className="ui-secondary" disabled={savingMood} onClick={() => setMoodOpen(false)}>取消</button>
            <button type="submit" className="ui-primary" disabled={savingMood}>{savingMood ? '保存中…' : '保存状态'}</button>
          </div>
        </form>
      </SheetFrame>

      {/* Fullscreen Photo Preview */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
          onClick={() => setLightboxUrl(null)}
          role="dialog"
          aria-modal="true"
          aria-label="查看大图"
        >
          <button
            type="button"
            aria-label="关闭大图"
            onClick={() => setLightboxUrl(null)}
            className="absolute top-5 right-5 w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center"
            style={{ top: 'calc(16px + env(safe-area-inset-top))' }}
          >
            <X size={20} />
          </button>
          <img
            src={lightboxUrl}
            alt="动态大图"
            className="max-w-full max-h-[88dvh] object-contain rounded-xl"
            onClick={e => e.stopPropagation()}
          />
        </div>
      )}

      <ConfirmDialog
        open={deletingPostId !== null}
        title="删除这条动态？"
        description="删除后双方都将不可见，原有训练记录不受影响。"
        choices={[{ label: '删除', tone: 'danger' as const, onSelect: () => void confirmDeletePost() }]}
        onCancel={() => setDeletingPostId(null)}
      />

      {/* Read-only Workout Detail Sheet */}
      <SheetFrame
        open={detailOpen}
        title={workoutDetail ? `${displayNameOf(workoutDetail.author)} · ${workoutDetail.title}` : '训练详情'}
        onClose={() => setDetailOpen(false)}
      >
        {detailLoading ? (
          <p className="py-8 text-center text-xs text-muted">正在加载训练详情…</p>
        ) : detailError ? (
          <p role="alert" className="py-6 text-center text-xs text-red-500">{detailError}</p>
        ) : workoutDetail ? (
          <div className="space-y-3.5">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-surface-0 border border-border p-2.5">
                <span className="block text-[11px] text-muted">时长</span>
                <strong className="block text-sm font-semibold text-primary tabular-nums mt-0.5">
                  {formatDuration(workoutDetail.durationSeconds)}
                </strong>
              </div>
              <div className="rounded-xl bg-surface-0 border border-border p-2.5">
                <span className="block text-[11px] text-muted">{workoutDetail.trainingType === 'AEROBIC' ? '距离' : '有效组'}</span>
                <strong className="block text-sm font-semibold text-primary tabular-nums mt-0.5">
                  {workoutDetail.trainingType === 'AEROBIC'
                    ? (workoutDetail.distanceKm ? `${workoutDetail.distanceKm} km` : '—')
                    : `${workoutDetail.workingSets} 组`}
                </strong>
              </div>
              <div className="rounded-xl bg-surface-0 border border-border p-2.5">
                <span className="block text-[11px] text-muted">总容量</span>
                <strong className="block text-sm font-semibold text-accent-light tabular-nums mt-0.5">
                  {workoutDetail.volumeKg >= 1000 ? `${(workoutDetail.volumeKg / 1000).toFixed(2)} t` : `${Math.round(workoutDetail.volumeKg)} kg`}
                </strong>
              </div>
            </div>

            {workoutDetail.exercises.length === 0 ? (
              <p className="py-4 text-center text-xs text-muted">
                {workoutDetail.trainingType === 'AEROBIC' ? '本次为有氧打卡记录' : '暂无动作明细'}
              </p>
            ) : (
              <div className="space-y-2.5">
                {workoutDetail.exercises.map((ex, idx) => (
                  <div key={`${ex.name}-${idx}`} className="rounded-2xl bg-surface-0 border border-border p-3 space-y-1.5">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-mono text-muted">{String(idx + 1).padStart(2, '0')}</span>
                      <strong className="text-sm font-semibold text-primary">{ex.name}</strong>
                    </div>
                    <div>
                      {ex.sets.map((s, si) => {
                        const workingIdx = ex.sets.slice(0, si + 1).filter(item => !item.warmup).length
                        return (
                          <div key={si} className="grid grid-cols-[64px_1fr_64px] items-center py-1.5 border-t border-border text-xs">
                            <span className="text-secondary text-left whitespace-nowrap">
                              {s.warmup ? '热身' : `正式 ${workingIdx}`}
                            </span>
                            <strong className="text-sm font-semibold text-primary text-center tabular-nums">
                              {s.weightKg ?? '—'} kg × {s.reps ?? '—'}
                            </strong>
                            <span className="text-muted text-right whitespace-nowrap">
                              {s.rpe ? `RPE ${s.rpe}` : s.completed ? '✓' : '未完成'}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {workoutDetail.notes && (
              <div className="rounded-xl bg-surface-0 border border-border p-3 text-xs text-secondary whitespace-pre-wrap">
                {workoutDetail.notes}
              </div>
            )}
          </div>
        ) : null}
      </SheetFrame>
    </div>
  )
}
