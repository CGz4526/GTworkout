function isImageAvatar(avatar?: string | null): boolean {
  const v = avatar?.trim()
  return Boolean(v && (v.startsWith('/') || v.startsWith('http://') || v.startsWith('https://')))
}

export default function UserAvatar({
  avatar,
  name,
  sizeClass = 'w-10 h-10',
  textClass = 'text-sm',
}: {
  avatar?: string | null
  name: string
  sizeClass?: string
  textClass?: string
}) {
  const cleanAvatar = avatar?.trim()
  if (cleanAvatar && isImageAvatar(cleanAvatar)) {
    return (
      <span className={`${sizeClass} rounded-full overflow-hidden bg-surface-2 ring-1 ring-black/5 shrink-0 inline-flex items-center justify-center`}>
        <img src={cleanAvatar} alt={name} className="w-full h-full object-cover" />
      </span>
    )
  }

  const label = cleanAvatar || name.slice(0, 1).toUpperCase() || 'A'
  return (
    <span className={`${sizeClass} rounded-full bg-accent-soft text-accent-light font-semibold ${textClass} flex items-center justify-center shrink-0`}>
      {label}
    </span>
  )
}
