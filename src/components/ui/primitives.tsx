import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react'
import { LoaderCircle, type LucideIcon } from 'lucide-react'
import { cn } from '../../lib/cn'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success'
export type ButtonSize = 'sm' | 'md' | 'lg'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  loading?: boolean
  icon?: LucideIcon
}

export function Button({
  children,
  className,
  variant = 'secondary',
  size = 'md',
  loading = false,
  icon: Icon,
  disabled,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn('button', `button--${variant}`, `button--${size}`, className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? (
        <LoaderCircle className="icon spin" aria-hidden="true" />
      ) : Icon ? (
        <Icon className="icon" aria-hidden="true" />
      ) : null}
      {children}
    </button>
  )
}

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string
  icon: LucideIcon
  variant?: ButtonVariant
  size?: 'sm' | 'md'
  loading?: boolean
}

export function IconButton({
  label,
  icon: Icon,
  className,
  variant = 'ghost',
  size = 'md',
  loading = false,
  disabled,
  ...props
}: IconButtonProps) {
  return (
    <button
      type="button"
      className={cn(
        'icon-button',
        `icon-button--${variant}`,
        `icon-button--${size}`,
        className,
      )}
      aria-label={label}
      title={label}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? (
        <LoaderCircle className="icon spin" aria-hidden="true" />
      ) : (
        <Icon className="icon" aria-hidden="true" />
      )}
    </button>
  )
}

export type BadgeTone =
  | 'neutral'
  | 'accent'
  | 'success'
  | 'warning'
  | 'danger'
  | 'active'
  | 'queued'
  | 'paused'
  | 'error'
  | 'complete'
  | 'removed'

interface BadgeProps {
  children: ReactNode
  tone?: BadgeTone
  dot?: boolean
  pulse?: boolean
  className?: string
}

export function Badge({
  children,
  tone = 'neutral',
  dot = false,
  pulse = false,
  className,
}: BadgeProps) {
  return (
    <span className={cn('badge', `badge--${tone}`, className)}>
      {dot && <span className={cn('badge__dot', pulse && 'badge__dot--pulse')} aria-hidden="true" />}
      {children}
    </span>
  )
}

interface ProgressBarProps {
  value: number
  tone?: 'accent' | 'success' | 'warning' | 'danger' | 'muted'
  animated?: boolean
  size?: 'sm' | 'md'
  label?: string
  className?: string
}

export function ProgressBar({
  value,
  tone = 'accent',
  animated = false,
  size = 'md',
  label,
  className,
}: ProgressBarProps) {
  const clamped = Math.min(100, Math.max(0, Number.isFinite(value) ? value : 0))
  return (
    <div
      className={cn('progress', `progress--${tone}`, `progress--${size}`, animated && 'progress--animated', className)}
      role="progressbar"
      aria-label={label ?? 'Download progress'}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped)}
    >
      <span className="progress__fill" style={{ width: `${clamped}%` }} />
    </div>
  )
}

interface FieldProps {
  label: string
  htmlFor?: string
  hint?: string
  error?: string
  children: ReactNode
  className?: string
  optional?: boolean
}

export function Field({ label, htmlFor, hint, error, children, className, optional }: FieldProps) {
  return (
    <div className={cn('field', className)}>
      <label className="field__label" htmlFor={htmlFor}>
        {label}
        {optional && <span className="field__optional">Optional</span>}
      </label>
      {children}
      {error ? (
        <p className="field__error" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="field__hint">{hint}</p>
      ) : null}
    </div>
  )
}

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn('input', className)} {...props} />
}

export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cn('select', className)} {...props}>
      {children}
    </select>
  )
}

export function Textarea({
  className,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn('textarea', className)} {...props} />
}

interface ToggleProps {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  description?: string
  disabled?: boolean
}

export function Toggle({ checked, onChange, label, description, disabled }: ToggleProps) {
  return (
    <label className={cn('toggle-row', disabled && 'toggle-row--disabled')}>
      <span className="toggle-row__text">
        <span className="toggle-row__label">{label}</span>
        {description && <span className="toggle-row__description">{description}</span>}
      </span>
      <span className="toggle">
        <input
          type="checkbox"
          role="switch"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
          disabled={disabled}
        />
        <span className="toggle__track" aria-hidden="true">
          <span className="toggle__thumb" />
        </span>
      </span>
    </label>
  )
}

interface SegmentedControlProps<T extends string> {
  value: T
  options: Array<{ value: T; label: string; icon?: LucideIcon }>
  onChange: (value: T) => void
  label: string
  size?: 'sm' | 'md'
}

export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
  label,
  size = 'md',
}: SegmentedControlProps<T>) {
  return (
    <div className={cn('segmented', `segmented--${size}`)} role="group" aria-label={label}>
      {options.map((option) => {
        const Icon = option.icon
        return (
          <button
            key={option.value}
            type="button"
            className={cn('segmented__item', value === option.value && 'is-active')}
            aria-pressed={value === option.value}
            onClick={() => onChange(option.value)}
          >
            {Icon && <Icon className="icon" aria-hidden="true" />}
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <span className="spinner" role="status" aria-label={label}>
      <LoaderCircle className="icon spin" aria-hidden="true" />
    </span>
  )
}

interface EmptyStateProps {
  icon: LucideIcon
  title: string
  description: string
  action?: ReactNode
  compact?: boolean
}

export function EmptyState({ icon: Icon, title, description, action, compact }: EmptyStateProps) {
  return (
    <div className={cn('empty-state', compact && 'empty-state--compact')}>
      <div className="empty-state__icon">
        <Icon className="icon" aria-hidden="true" />
      </div>
      <h3>{title}</h3>
      <p>{description}</p>
      {action && <div className="empty-state__action">{action}</div>}
    </div>
  )
}
