const rawVersion = import.meta.env.VITE_APP_VERSION

/** 用户可见版本使用简短语义版本；release id 仅用于发布追踪。 */
export const appVersion = rawVersion?.trim() || 'v1.0'
