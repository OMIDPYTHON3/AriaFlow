import { useNavigate } from 'react-router-dom'
import { ClipboardPaste, RefreshCw, Settings, TriangleAlert, X } from 'lucide-react'
import { useAria2 } from '../../context/Aria2Context'
import { useUi } from '../../context/UiContext'
import { Button, IconButton } from '../ui/primitives'
import { truncateMiddle } from '../../lib/format'

export function ConnectionBanner() {
  const { connection, refresh } = useAria2()
  const navigate = useNavigate()
  if (connection.status !== 'error' && connection.status !== 'disconnected') return null
  return (
    <div className="connection-banner" role="alert">
      <span className="connection-banner__icon">
        <TriangleAlert className="icon" aria-hidden="true" />
      </span>
      <div className="connection-banner__copy">
        <strong>Cannot reach your aria2 daemon</strong>
        <p>{connection.error ?? 'Check the RPC URL, secret token, and CORS configuration.'}</p>
      </div>
      <div className="connection-banner__actions">
        <Button size="sm" variant="secondary" icon={RefreshCw} onClick={() => void refresh()}>
          Retry
        </Button>
        <Button
          size="sm"
          variant="ghost"
          icon={Settings}
          onClick={() => navigate('/settings')}
        >
          Connection settings
        </Button>
      </div>
    </div>
  )
}

export function ClipboardBanner() {
  const { detectedClipboardUrl, dismissDetectedClipboardUrl, openAddDialog, addDialogOpen } = useUi()
  if (!detectedClipboardUrl || addDialogOpen) return null
  return (
    <div className="clipboard-banner">
      <span className="clipboard-banner__icon">
        <ClipboardPaste className="icon" aria-hidden="true" />
      </span>
      <div className="clipboard-banner__copy">
        <strong>Link detected in your clipboard</strong>
        <span title={detectedClipboardUrl}>{truncateMiddle(detectedClipboardUrl, 80)}</span>
      </div>
      <Button
        size="sm"
        variant="primary"
        onClick={() => {
          openAddDialog(detectedClipboardUrl)
          dismissDetectedClipboardUrl()
        }}
      >
        Add download
      </Button>
      <IconButton
        label="Dismiss clipboard link"
        icon={X}
        size="sm"
        onClick={dismissDetectedClipboardUrl}
      />
    </div>
  )
}
