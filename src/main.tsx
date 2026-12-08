import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import '@fontsource-variable/inter'
import { App } from './App'
import { SettingsProvider } from './context/SettingsContext'
import { ToastProvider } from './context/ToastContext'
import { Aria2Provider } from './context/Aria2Context'
import { ScheduleProvider } from './context/ScheduleContext'
import { UiProvider } from './context/UiContext'
import { ErrorBoundary } from './components/ErrorBoundary'
import { legacyHashRedirect } from './lib/legacyRoutes'
import './styles/global.css'

const legacyRedirect = legacyHashRedirect(window.location, import.meta.env.BASE_URL)
if (legacyRedirect) {
  window.location.replace(legacyRedirect)
} else {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <SettingsProvider>
        <ToastProvider>
          <Aria2Provider>
            <ScheduleProvider>
              <UiProvider>
                <HashRouter>
                  <ErrorBoundary>
                    <App />
                  </ErrorBoundary>
                </HashRouter>
              </UiProvider>
            </ScheduleProvider>
          </Aria2Provider>
        </ToastProvider>
      </SettingsProvider>
    </StrictMode>,
  )
}
