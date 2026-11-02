import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useAccount } from '../data/accountContext'
import Header from './Header'

export default function AccountTrainingGate({ accountId, children }: { accountId?: string; children: (account: string) => ReactNode }) {
  const { user, checking } = useAccount()
  if (user && (!accountId || accountId === user.id)) return <>{children(user.id)}</>
  return <div className="ui-page"><Header title="训练" showBack /><div className="space-y-4 p-6 text-sm text-secondary">
    <p>{checking ? '正在读取账号…' : accountId && user ? '请登录此记录所属账号' : '登录后即可记录和查看训练'}</p>
    {!checking && <Link className="ui-primary" to="/settings">前往登录</Link>}
  </div></div>
}
