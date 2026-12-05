import { useLiveQuery } from 'dexie-react-hooks'
import { createContext, useContext, useEffect, useMemo, useRef } from 'react'
import { useAccount } from './accountContext'
import { accountDatabase, ensureAccountRestDays } from './accountTraining'
import { accountTemplates, accountWeights } from './accountResources'
import type { BodyWeight, Exercise, WorkoutSession, WorkoutTemplate } from '../types'

const empty: { sessions: WorkoutSession[]; exercises: Exercise[]; exerciseDefinitions: Exercise[]; templates: WorkoutTemplate[]; weights: BodyWeight[]; pending: number; failed: boolean; issue: string } = { sessions: [], exercises: [], exerciseDefinitions: [], templates: [], weights: [], pending: 0, failed: false, issue: '' }
export function useWorkspaceSnapshot(account: string | undefined, ready = true) {
  // 账号模式自动补休息日：等首次云端拉取完成后跑一次，补齐缺失日期并清理同日冗余休息日。
  // 用 ref 防止 StrictMode 双调用和重复执行。
  const restDayRanRef = useRef<string | null>(null)
  useEffect(() => {
    if (!account || !ready || restDayRanRef.current === account) return
    restDayRanRef.current = account
    void ensureAccountRestDays(account).catch(() => {})
  }, [account, ready])

  const result = useLiveQuery(async () => {
    if (!account) return { account, data: empty }
    const database = accountDatabase(account)
    const [rows, exercises, templates, weights, resources] = await Promise.all([database.sessions.toArray(), database.exercises.toArray(), accountTemplates(account), accountWeights(account), database.resources.toArray()])
    const activeRows = rows.filter(row => !row.cancelled && !row.archived)
    const conflict = activeRows.some(row => row.state === 'CONFLICT') || resources.some(row => row.state === 'CONFLICT' && !row.document?.archived)
    const failed = activeRows.some(row => row.state === 'FAILED' || row.state === 'AUTH_REQUIRED')
    const pending = activeRows.filter(row => row.state === 'PENDING' || row.state === 'SYNCING').length + resources.filter(row => row.state === 'PENDING' && !row.document?.archived).length
    return { account, data: { sessions: activeRows.map(row => row.session).sort((a,b) => b.date.localeCompare(a.date)), exerciseDefinitions: exercises, exercises: exercises.filter(ex => !ex.archived), templates, weights, pending, failed: failed || conflict,
      issue: conflict ? '有记录在其他设备已修改，本次草稿已保留，请先导出备份' : failed ? '部分记录未同步，请检查网络或重新登录' : '' } }
  }, [account])
  // A previous account's late query result must never become the next account's workspace.
  const loaded = !account || result?.account === account
  const data = account && result?.account === account ? result.data : empty
  return useMemo(() => ({ data, loaded }), [data, loaded])
}

export const WorkspaceContext = createContext({ data: empty, loaded: false })

export function useWorkspace() {
  const identity = useAccount(), account = identity.user?.id
  const { data, loaded } = useContext(WorkspaceContext)
  return { ...identity, ...data, message: data.issue || identity.message, account, loading: identity.checking || (!!account && (!identity.ready || !loaded)) }
}
