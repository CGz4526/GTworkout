import { BrowserRouter, Routes, Route, useLocation, Navigate } from 'react-router-dom'
import { useLayoutEffect, useRef } from 'react'
import Home from './pages/Home'
import Exercises from './pages/Exercises'
import Templates from './pages/Templates'
import TemplateDetail from './pages/TemplateDetail'
import PreWorkout from './pages/PreWorkout'
import SessionDetail from './pages/AccountSessionDetail'
import History from './pages/History'
import Feed from './pages/Feed'
import Stats from './pages/Stats'
import Settings from './pages/Settings'
import Cloud from './pages/Cloud'
import { AccountSessionRoute, AccountAddSessionRoute } from './pages/AccountTraining'
import AppFrame from './components/AppFrame'
import AccountProvider from './components/AccountProvider'
import { useAccount } from './data/accountContext'
import { useDisclosureMotion, useKeyboardViewport, usePageMotion } from './lib/motion'
import { useWorkspace } from './data/useWorkspace'

function AppLayout() {
  const { user } = useAccount()
  const workspace = useWorkspace()
  const location = useLocation()
  useKeyboardViewport()
  const positions = useRef(new Map<string, number>())
  useLayoutEffect(() => {
    const key = location.pathname + location.search
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView()
    else window.scrollTo(0, positions.current.get(key) ?? 0)
    const remember = () => positions.current.set(key, window.scrollY)
    window.addEventListener('scroll', remember, { passive: true })
    return () => window.removeEventListener('scroll', remember)
  }, [location.pathname, location.search, location.hash])
  const motionRoot = useRef<HTMLDivElement>(null)
  usePageMotion(motionRoot, location.pathname, user?.id ?? 'guest', !workspace.loading)
  const shellRoot = useRef<HTMLDivElement>(null)
  useDisclosureMotion(shellRoot)
  const isWorkout = location.pathname.startsWith('/session/') || location.pathname.startsWith('/account-session/')
  const isFeed = location.pathname === '/feed'

  return (
    <AppFrame focus={isWorkout} className={`app-shell${isWorkout ? ' workout-shell' : ''}${isFeed ? ' feed-pink-shell' : ''}`}>
      <div ref={shellRoot} className="app-frame-body">
        <main className="app-main cockpit-main">
          <div ref={motionRoot} className="motion-page-content">
            <Routes key={user?.id ?? 'guest'}>
              <Route path="/" element={<Home />} />
              <Route path="/exercises" element={<Exercises />} />
              <Route path="/templates" element={<Templates />} />
              <Route path="/template/:templateId" element={<TemplateDetail />} />
              <Route path="/pre-workout" element={<PreWorkout />} />
              <Route path="/session/:sessionId" element={<AccountSessionRoute />} />
              <Route path="/session-detail/:sessionId" element={<SessionDetail />} />
              <Route path="/add-session" element={<AccountAddSessionRoute />} />
              <Route path="/history" element={<History />} />
              <Route path="/feed" element={<Feed />} />
              <Route path="/stats" element={<Stats />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="/cloud" element={<Cloud />} />
              <Route path="/account-training" element={<Navigate to="/" replace />} />
              <Route path="/account-session/:accountId/:sessionId" element={<AccountSessionRoute />} />
              <Route path="/account-add-session/:accountId" element={<AccountAddSessionRoute />} />
            </Routes>
          </div>
        </main>
      </div>
    </AppFrame>
  )
}

export default function App() {
  // Keep the router in sync with the deployment base path
  // (e.g. "/workout/" on a GitHub Pages project site, "/" in dev).
  const basename = import.meta.env.BASE_URL.replace(/\/$/, '') || '/'
  return (
    <AccountProvider><BrowserRouter basename={basename}>
      <AppLayout />
    </BrowserRouter></AccountProvider>
  )
}
