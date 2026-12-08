import { Component, type ErrorInfo, type ReactNode } from 'react'
import { AlertTriangle, RefreshCw } from 'lucide-react'

interface ErrorBoundaryProps {
  children: ReactNode
}

interface ErrorBoundaryState {
  hasError: boolean
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true }
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // The fallback stays generic: runtime messages can contain sensitive paths or credentials.
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="fatal-error">
          <span className="fatal-error__icon">
            <AlertTriangle className="icon" aria-hidden="true" />
          </span>
          <h1>AriaFlow hit an unexpected error</h1>
          <p>
            Your aria2 downloads are unaffected. Reload the interface to reconnect. If this keeps
            happening, check the browser console and clear the app's stored settings.
          </p>
          <div className="fatal-error__actions">
            <button type="button" className="button button--primary button--md" onClick={() => window.location.reload()}>
              <RefreshCw className="icon" aria-hidden="true" />
              Reload AriaFlow
            </button>
            <button
              type="button"
              className="button button--secondary button--md"
              onClick={() => this.setState({ hasError: false })}
            >
              Try again
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}
