import { createContext, useContext } from 'react'
import type { CloudUser } from '../api/cloud'

export interface AccountState {
  user: CloudUser | null
  checking: boolean
  syncing: boolean
  ready: boolean
  message: string
  refresh: () => Promise<void>
}
export const AccountContext = createContext<AccountState>({ user: null, checking: true, syncing: false, ready: false, message: '', refresh: async () => {} })
export const useAccount = () => useContext(AccountContext)
