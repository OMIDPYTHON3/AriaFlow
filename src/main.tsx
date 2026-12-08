import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import '@fontsource-variable/inter'
import { App } from './App'
import { SettingsProvider } from './context/SettingsContext'
import { ToastProvider } from './context/ToastContext'
import { Aria2Provider } from './context/Aria2Context'
import { ScheduleProvider } from './context/ScheduleContext'
import { UiProvider } from './context/UiContext'
import { ErrorBoundary } from './components/ErrorBoundary'
import './styles/global.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SettingsProvider>
      <ToastProvider>
        <Aria2Provider>
          <ScheduleProvider>
            <UiProvider>
              <BrowserRouter>
                <ErrorBoundary>
                  <App />
                </ErrorBoundary>
              </BrowserRouter>
            </UiProvider>
          </ScheduleProvider>
        </Aria2Provider>
      </ToastProvider>
    </SettingsProvider>
  </StrictMode>,
)
