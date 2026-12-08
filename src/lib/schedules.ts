import type { ScheduledTask } from '../types/settings'

const SCHEDULES_KEY = 'ariaflow.schedules.v1'

export function loadScheduledTasks(): ScheduledTask[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(SCHEDULES_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item): item is ScheduledTask => {
      if (!item || typeof item !== 'object') return false
      const task = item as Partial<ScheduledTask>
      return (
        typeof task.gid === 'string' &&
        typeof task.at === 'string' &&
        !Number.isNaN(new Date(task.at).getTime()) &&
        typeof task.name === 'string' &&
        (task.status === 'scheduled' || task.status === 'starting' || task.status === 'error')
      )
    })
  } catch {
    return []
  }
}

export function saveScheduledTasks(tasks: ScheduledTask[]): void {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(SCHEDULES_KEY, JSON.stringify(tasks))
}

export function clearScheduledTasks(): void {
  if (typeof window === 'undefined') return
  window.localStorage.removeItem(SCHEDULES_KEY)
}
