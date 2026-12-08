import { Outlet, useLocation } from 'react-router-dom'
import { Sidebar } from './Sidebar'
import { Topbar } from './Topbar'
import { MobileNav } from './MobileNav'
import { ConnectionBanner, ClipboardBanner } from './Banners'
import { AddDownloadDialog } from '../downloads/AddDownloadDialog'
import { ToastViewport } from '../ui/ToastViewport'

export function AppShell() {
  const location = useLocation()
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <Sidebar />
      <div className="app-workspace">
        <Topbar />
        <main className="app-main" id="main-content">
          <ConnectionBanner />
          <ClipboardBanner />
          <div className="page-transition" key={location.pathname}>
            <Outlet />
          </div>
        </main>
      </div>
      <MobileNav />
      <AddDownloadDialog />
      <ToastViewport />
    </div>
  )
}
