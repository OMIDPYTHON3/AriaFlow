import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import type { ScheduledTask } from '../types/settings'
import {
  loadScheduledTasks,
  saveScheduledTasks,
} from '../lib/schedules'
import { useAria2 } from './Aria2Context'
import { useToast } from './ToastContext'
import { findDownload, getDownloadName } from '../lib/downloads'
import { formatDate } from '../lib/format'

interface ScheduleContextValue {
  tasks: ScheduledTask[]
  scheduleDownload: (gid: string, at: Date, name: string) => void
  cancelSchedule: (gid: string) => void
  startScheduledNow: (gid: string) => Promise<void>
  removeScheduledTask: (gid: string) => void
}

const ScheduleContext = createContext<ScheduleContextValue | null>(null)

export function ScheduleProvider({ children }: { children: ReactNode }) {
  const [tasks, setTasks] = useState<ScheduledTask[]>(() => loadScheduledTasks())
  const { allDownloads, stopped, connection, lastUpdated, resumeDownloads } = useAria2()
  const { toast } = useToast()
  const processingRef = useRef(new Set<string>())
  const tasksRef = useRef(tasks)
  const resumeRef = useRef(resumeDownloads)
  const stateRef = useRef({
    downloads: allDownloads,
    stopped,
    connected: connection.status === 'connected',
    loaded: Boolean(lastUpdated),
  })

  tasksRef.current = tasks
  resumeRef.current = resumeDownloads
  stateRef.current = {
    downloads: allDownloads,
    stopped,
    connected: connection.status === 'connected',
    loaded: Boolean(lastUpdated),
  }

  useEffect(() => {
    saveScheduledTasks(tasks)
  }, [tasks])

  const removeTask = useCallback((gid: string) => {
    setTasks((current) => current.filter((task) => task.gid !== gid))
  }, [])

  useEffect(() => {
    let cancelled = false

    const processDue = async () => {
      if (!stateRef.current.connected || cancelled) return
      const due = tasksRef.current.filter(
        (task) =>
          new Date(task.at).getTime() <= Date.now() &&
          task.status !== 'starting' &&
          !processingRef.current.has(task.gid),
      )
      for (const task of due) {
        if (cancelled) return
        processingRef.current.add(task.gid)
        try {
          const download = findDownload(
            [stateRef.current.downloads, stateRef.current.stopped],
            task.gid,
          )
          if (!download) {
            if (stateRef.current.loaded) {
              removeTask(task.gid)
              toast({
                title: 'Scheduled download no longer exists',
                description: `"${task.name}" was not found in aria2. The schedule was removed.`,
                tone: 'warning',
              })
            }
            continue
          }
          if (download.status === 'paused') {
            await resumeRef.current([task.gid])
          }
          removeTask(task.gid)
          toast({
            title: 'Scheduled download started',
            description: getDownloadName(download),
            tone: 'success',
          })
        } finally {
          processingRef.current.delete(task.gid)
        }
      }
    }

    void processDue()
    const timer = window.setInterval(() => void processDue(), 10_000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [removeTask, toast])

  const scheduleDownload = useCallback((gid: string, at: Date, name: string) => {
    const task: ScheduledTask = {
      gid,
      at: at.toISOString(),
      name,
      createdAt: new Date().toISOString(),
      status: 'scheduled',
    }
    setTasks((current) => [...current.filter((item) => item.gid !== gid), task])
  }, [])

  const cancelSchedule = useCallback((gid: string) => {
    setTasks((current) => current.filter((task) => task.gid !== gid))
  }, [])

  const removeScheduledTask = useCallback((gid: string) => {
    setTasks((current) => current.filter((task) => task.gid !== gid))
  }, [])

  const startScheduledNow = useCallback(
    async (gid: string) => {
      if (!stateRef.current.connected) {
        toast({
          title: 'aria2 is not connected',
          description: 'Reconnect before starting a scheduled download.',
          tone: 'warning',
        })
        return
      }
      const task = tasks.find((item) => item.gid === gid)
      await resumeRef.current([gid])
      removeTask(gid)
      toast({
        title: 'Scheduled download started',
        description: task ? `${task.name} · due ${formatDate(task.at)}` : undefined,
        tone: 'success',
      })
    },
    [removeTask, tasks, toast],
  )

  const value = useMemo<ScheduleContextValue>(
    () => ({
      tasks: [...tasks].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime()),
      scheduleDownload,
      cancelSchedule,
      startScheduledNow,
      removeScheduledTask,
    }),
    [tasks, scheduleDownload, cancelSchedule, startScheduledNow, removeScheduledTask],
  )

  return <ScheduleContext.Provider value={value}>{children}</ScheduleContext.Provider>
}

export function useSchedule(): ScheduleContextValue {
  const context = useContext(ScheduleContext)
  if (!context) throw new Error('useSchedule must be used inside ScheduleProvider')
  return context
}
