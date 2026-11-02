import { useLiveQuery } from 'dexie-react-hooks'
import { createContext, useContext, useMemo } from 'react'
import { useAccount } from './accountContext'
import { accountDatabase } from './accountTraining'
import { accountTemplates, accountWeights } from './accountResources'
import type { BodyWeight, Exercise, WorkoutSession, WorkoutTemplate } from '../types'

const empty: { sessions: WorkoutSession[]; exercises: Exercise[]; exerciseDefinitions: Exercise[]; templates: WorkoutTemplate[]; weights: BodyWeight[]; pending: number; failed: boolean; issue: string } = { sessions: [], exercises: [], exerciseDefinitions: [], templates: [], weights: [], pending: 0, failed: false, issue: '' }
export function useWorkspaceSnapshot(account: string | undefined) {
  const result = useLiveQuery(async () => {
    if (!account) return { account, data: empty }
    const database = accountDatabase(account)
    const [rows, exercises, templates, weights, resources] = await Promise.all([database.sessions.toArray(), database.exercises.toArray(), accountTemplates(account), accountWeights(account), database.resources.toArray()])
    const conflict = rows.some(row => row.state === 'CONFLICT') || resources.some(row => row.state === 'CONFLICT')
    const failed = rows.some(row => row.state === 'FAILED' || row.state === 'AUTH_REQUIRED')
    const pending = rows.filter(row => row.state === 'PENDING' || row.state === 'SYNCING').length + resources.filter(row => row.state === 'PENDING').length
    return { account, data: { sessions: rows.filter(row => !row.cancelled && !row.archived).map(row => row.session).sort((a,b) => b.date.localeCompare(a.date)), exerciseDefinitions: exercises, exercises: exercises.filter(ex => !ex.archived), templates, weights, pending, failed: failed || conflict,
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
