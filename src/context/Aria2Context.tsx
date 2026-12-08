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
import type {
  Aria2Options,
  ConnectionState,
  DownloadStatus,
  GlobalStat,
  PeerInfo,
  RpcConfig,
  ServerInfo,
  SpeedSample,
  VersionInfo,
} from '../types/aria2'
import type { ConnectionSettings } from '../types/settings'
import {
  Aria2Client,
  Aria2Error,
  errorMessage,
  type MulticallCall,
} from '../lib/aria2'
import {
  findDownload,
  getAllUris,
} from '../lib/downloads'
import { pickSafeGlobalOptions, pickSafeRetryOptions } from '../lib/options'
import { toNumber } from '../lib/format'
import { useSettings } from './SettingsContext'
import { useToast } from './ToastContext'

const LIST_KEYS = [
  'gid',
  'status',
  'totalLength',
  'completedLength',
  'uploadLength',
  'downloadSpeed',
  'uploadSpeed',
  'connections',
  'numSeeders',
  'seeder',
  'pieceLength',
  'numPieces',
  'dir',
  'files',
  'bittorrent',
  'infoHash',
  'errorCode',
  'errorMessage',
  'followedBy',
  'following',
  'belongsTo',
  'verifiedLength',
  'verifyIntegrityPending',
]

const SPEED_SAMPLE_LIMIT = 150

const EMPTY_STAT: GlobalStat = {
  downloadSpeed: '0',
  uploadSpeed: '0',
  numActive: '0',
  numWaiting: '0',
  numStopped: '0',
}

export interface AddDownloadInput {
  kind: 'uri' | 'torrent' | 'metalink'
  uris?: string[]
  base64?: string
  options?: Aria2Options
  position?: number
}

export interface TestConnectionResult {
  version: VersionInfo
  latencyMs: number
}

export interface DownloadDetailsData {
  status: DownloadStatus
  options?: Aria2Options
  peers: Record<string, PeerInfo>
  servers: ServerInfo[]
}

interface Aria2ContextValue {
  connection: ConnectionState
  wsConnected: boolean
  active: DownloadStatus[]
  waiting: DownloadStatus[]
  stopped: DownloadStatus[]
  allDownloads: DownloadStatus[]
  globalStat: GlobalStat
  globalOptions: Aria2Options
  speedHistory: SpeedSample[]
  lastUpdated?: number
  isLoading: boolean
  refresh: (options?: { includeStopped?: boolean }) => Promise<void>
  testConnection: (override?: Partial<ConnectionSettings>) => Promise<TestConnectionResult>
  loadDownloadDetails: (gid: string) => Promise<DownloadDetailsData>
  addDownload: (input: AddDownloadInput) => Promise<string[]>
  addUriBatch: (
    tasks: Array<{ uris: string[]; options: Aria2Options }>,
  ) => Promise<{ gids: string[]; errors: string[] }>
  pauseDownloads: (gids: string[]) => Promise<void>
  resumeDownloads: (gids: string[]) => Promise<void>
  forceStartDownloads: (gids: string[]) => Promise<void>
  removeDownloads: (gids: string[], force?: boolean) => Promise<void>
  removeResults: (gids: string[]) => Promise<void>
  purgeResults: () => Promise<void>
  pauseAll: () => Promise<void>
  resumeAll: () => Promise<void>
  retryDownload: (gid: string) => Promise<void>
  setGlobalOptions: (options: Aria2Options) => Promise<void>
  setDownloadOptions: (gid: string, options: Aria2Options) => Promise<void>
  reorderDownload: (
    gid: string,
    direction: 'top' | 'up' | 'down' | 'bottom' | 'set',
    position?: number,
  ) => Promise<void>
  saveSession: () => Promise<void>
}

const Aria2Context = createContext<Aria2ContextValue | null>(null)

export function Aria2Provider({ children }: { children: ReactNode }) {
  const { settings } = useSettings()
  const { toast } = useToast()
  const [connection, setConnection] = useState<ConnectionState>({ status: 'idle' })
  const [wsConnected, setWsConnected] = useState(false)
  const [active, setActive] = useState<DownloadStatus[]>([])
  const [waiting, setWaiting] = useState<DownloadStatus[]>([])
  const [stopped, setStopped] = useState<DownloadStatus[]>([])
  const [globalStat, setGlobalStat] = useState<GlobalStat>(EMPTY_STAT)
  const [globalOptions, setGlobalOptionsState] = useState<Aria2Options>({})
  const [speedHistory, setSpeedHistory] = useState<SpeedSample[]>([])
  const [lastUpdated, setLastUpdated] = useState<number>()

  const clientRef = useRef<Aria2Client | undefined>(undefined)
  const versionRef = useRef<VersionInfo | undefined>(undefined)
  const wsConnectedRef = useRef(false)
  const activeCountRef = useRef(0)

  const {
    rpcUrl,
    wsUrl,
    secret,
    httpUser,
    httpPassword,
    requestTimeoutMs,
    useWebSocket,
  } = settings.connection

  const clientResult = useMemo<{ client?: Aria2Client; error?: string }>(() => {
    try {
      const config: RpcConfig = {
        url: rpcUrl,
        wsUrl,
        secret,
        httpUser,
        httpPassword,
        timeoutMs: requestTimeoutMs,
      }
      return { client: new Aria2Client(config) }
    } catch (error) {
      return { error: errorMessage(error) }
    }
  }, [rpcUrl, wsUrl, secret, httpUser, httpPassword, requestTimeoutMs])

  const client = clientResult.client

  useEffect(() => {
    clientRef.current = client
  }, [client])

  const recordSpeedSample = useCallback((stat: GlobalStat) => {
    const at = Date.now()
    setSpeedHistory((current) => {
      const last = current[current.length - 1]
      if (last && at - last.at < 700) return current
      return [
        ...current,
        {
          at,
          download: toNumber(stat.downloadSpeed),
          upload: toNumber(stat.uploadSpeed),
        },
      ].slice(-SPEED_SAMPLE_LIMIT)
    })
  }, [])

  const doRefresh = useCallback(
    async (includeStopped: boolean) => {
      const rpc = clientRef.current
      if (!rpc) return
      try {
        const calls: MulticallCall[] = [
          { method: 'aria2.tellActive', params: [LIST_KEYS] },
          { method: 'aria2.tellWaiting', params: [0, 1000, LIST_KEYS] },
          { method: 'aria2.getGlobalStat' },
        ]
        if (includeStopped) {
          calls.push({ method: 'aria2.tellStopped', params: [0, 500, LIST_KEYS] })
        }
        const results = await rpc.multicall(calls)
        const activeResult = results[0]
        if (!activeResult?.ok) {
          throw activeResult && !activeResult.ok
            ? activeResult.error
            : new Aria2Error('aria2 did not return the active download list.', {
                kind: 'rpc',
              })
        }
        const activeList = activeResult.value as DownloadStatus[]
        setActive(activeList)
        activeCountRef.current = activeList.length

        const waitingResult = results[1]
        if (waitingResult?.ok) setWaiting(waitingResult.value as DownloadStatus[])

        const statResult = results[2]
        if (statResult?.ok) {
          const stat = statResult.value as GlobalStat
          setGlobalStat(stat)
          recordSpeedSample(stat)
        }

        if (includeStopped) {
          const stoppedResult = results[3]
          if (stoppedResult?.ok) setStopped(stoppedResult.value as DownloadStatus[])
        }

        setLastUpdated(Date.now())
        setConnection((current) => ({
          ...current,
          status: 'connected',
          error: undefined,
          lastConnectedAt: current.lastConnectedAt ?? Date.now(),
        }))
      } catch (error) {
        setConnection((current) => ({
          ...current,
          status: error instanceof Aria2Error && error.kind === 'auth' ? 'error' : 'disconnected',
          error: errorMessage(error),
        }))
      }
    },
    [recordSpeedSample],
  )

  const refreshInFlightRef = useRef(false)
  const refreshAgainRef = useRef(false)
  const includeStoppedPendingRef = useRef(false)

  const refreshSnapshot = useCallback(
    async (includeStopped = false) => {
      if (includeStopped) includeStoppedPendingRef.current = true
      if (refreshInFlightRef.current) {
        refreshAgainRef.current = true
        return
      }
      refreshInFlightRef.current = true
      try {
        do {
          refreshAgainRef.current = false
          const shouldRefreshStopped = includeStoppedPendingRef.current
          includeStoppedPendingRef.current = false
          await doRefresh(shouldRefreshStopped)
        } while (refreshAgainRef.current)
      } finally {
        refreshInFlightRef.current = false
      }
    },
    [doRefresh],
  )

  const ensureConnection = useCallback(async () => {
    const rpc = clientRef.current
    if (!rpc) throw new Error('The aria2 RPC URL is not valid.')
    const started = performance.now()
    const version = await rpc.getVersion()
    const latencyMs = Math.max(1, Math.round(performance.now() - started))
    versionRef.current = version
    const options = await rpc.getGlobalOption()
    setGlobalOptionsState(options)
    setConnection({
      status: 'connected',
      version,
      latencyMs,
      lastConnectedAt: Date.now(),
    })
    await refreshSnapshot(true)
  }, [refreshSnapshot])

  useEffect(() => {
    versionRef.current = undefined
    activeCountRef.current = 0
    setSpeedHistory([])
    setStopped([])
    setActive([])
    setWaiting([])
    setGlobalStat(EMPTY_STAT)
    setGlobalOptionsState({})
    setLastUpdated(undefined)
  }, [client])

  useEffect(() => {
    if (!client) {
      setConnection({
        status: 'error',
        error: clientResult.error ?? 'The aria2 RPC client could not be created.',
      })
      return
    }
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let backoff = 3000
    let ready = false
    let tick = 0

    setConnection({
      status: 'connecting',
    })

    const nextDelay = () => {
      if (document.hidden) return 30_000
      if (!ready) return backoff
      if (wsConnectedRef.current) return activeCountRef.current > 0 ? 2000 : 7000
      return activeCountRef.current > 0 ? 1000 : 5000
    }

    const run = async () => {
      if (cancelled) return
      try {
        if (!ready) {
          await ensureConnection()
          ready = true
        } else {
          await refreshSnapshot(tick % 6 === 0)
        }
        backoff = 3000
      } catch (error) {
        ready = false
        setConnection((current) => ({
          ...current,
          status: 'disconnected',
          error: errorMessage(error),
        }))
      }
      tick += 1
      if (!cancelled) timer = setTimeout(run, nextDelay())
      if (!ready) backoff = Math.min(backoff * 2, 30_000)
    }

    void run()

    const onVisibility = () => {
      if (!document.hidden) {
        if (timer) clearTimeout(timer)
        void run()
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [client, clientResult.error, ensureConnection, refreshSnapshot])

  useEffect(() => {
    wsConnectedRef.current = false
    setWsConnected(false)
    if (!client || !useWebSocket) return
    let cancelled = false
    let socket: WebSocket | undefined
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined
    let refreshTimer: ReturnType<typeof setTimeout> | undefined
    let attempts = 0

    const triggerRefresh = (includeStopped: boolean) => {
      if (refreshTimer) clearTimeout(refreshTimer)
      refreshTimer = setTimeout(() => void refreshSnapshot(includeStopped), 250)
    }

    const connect = () => {
      if (cancelled) return
      try {
        socket = new WebSocket(client.webSocketEndpoint)
      } catch {
        scheduleReconnect()
        return
      }
      socket.onopen = () => {
        attempts = 0
        wsConnectedRef.current = true
        setWsConnected(true)
        triggerRefresh(false)
      }
      socket.onmessage = (event) => {
        try {
          const payload = JSON.parse(String(event.data)) as {
            method?: string
          }
          if (!payload.method?.startsWith('aria2.')) return
          const isFinal =
            payload.method.includes('DownloadStop') ||
            payload.method.includes('DownloadComplete') ||
            payload.method.includes('DownloadError')
          triggerRefresh(isFinal)
        } catch {
          // Non-JSON WebSocket traffic is ignored.
        }
      }
      socket.onerror = () => socket?.close()
      socket.onclose = () => {
        wsConnectedRef.current = false
        setWsConnected(false)
        socket = undefined
        scheduleReconnect()
      }
    }

    const scheduleReconnect = () => {
      if (cancelled) return
      const delay = Math.min(30_000, 2000 * 2 ** attempts)
      attempts += 1
      reconnectTimer = setTimeout(connect, delay)
    }

    connect()
    return () => {
      cancelled = true
      if (reconnectTimer) clearTimeout(reconnectTimer)
      if (refreshTimer) clearTimeout(refreshTimer)
      socket?.close()
      wsConnectedRef.current = false
    }
  }, [client, refreshSnapshot, useWebSocket])

  const refresh = useCallback(
    async (options?: { includeStopped?: boolean }) => {
      if (!clientRef.current) return
      try {
        if (!versionRef.current) {
          await ensureConnection()
        } else {
          await refreshSnapshot(options?.includeStopped)
        }
      } catch (error) {
        setConnection((current) => ({
          ...current,
          status: 'disconnected',
          error: errorMessage(error),
        }))
      }
    },
    [ensureConnection, refreshSnapshot],
  )

  const testConnection = useCallback(
    async (override?: Partial<ConnectionSettings>): Promise<TestConnectionResult> => {
      const merged = { ...settings.connection, ...override }
      const rpc = new Aria2Client({
        url: merged.rpcUrl,
        wsUrl: merged.wsUrl,
        secret: merged.secret,
        httpUser: merged.httpUser,
        httpPassword: merged.httpPassword,
        timeoutMs: merged.requestTimeoutMs,
      })
      const started = performance.now()
      const version = await rpc.getVersion()
      return { version, latencyMs: Math.max(1, Math.round(performance.now() - started)) }
    },
    [settings.connection],
  )

  const loadDownloadDetails = useCallback(async (gid: string): Promise<DownloadDetailsData> => {
    const rpc = clientRef.current
    if (!rpc) throw new Error('aria2 is not configured.')
    const results = await rpc.multicall([
      { method: 'aria2.tellStatus', params: [gid] },
      { method: 'aria2.getOption', params: [gid] },
      { method: 'aria2.getPeers', params: [gid] },
      { method: 'aria2.getServers', params: [gid] },
    ])
    const statusResult = results[0]
    if (!statusResult?.ok) {
      throw statusResult && !statusResult.ok
        ? statusResult.error
        : new Error('aria2 did not return download details.')
    }
    const optionsResult = results[1]
    const peersResult = results[2]
    const serversResult = results[3]
    return {
      status: statusResult.value as DownloadStatus,
      options: optionsResult?.ok ? (optionsResult.value as Aria2Options) : undefined,
      peers: peersResult?.ok
        ? (peersResult.value as Record<string, PeerInfo>)
        : {},
      servers: serversResult?.ok ? (serversResult.value as ServerInfo[]) : [],
    }
  }, [])

  const addDownload = useCallback(
    async (input: AddDownloadInput): Promise<string[]> => {
      const rpc = clientRef.current
      if (!rpc) throw new Error('aria2 is not configured.')
      let gids: string[]
      if (input.kind === 'torrent') {
        if (!input.base64) throw new Error('Torrent data is missing.')
        gids = [
          await rpc.addTorrent(
            input.base64,
            input.uris ?? [],
            input.options ?? {},
            input.position,
          ),
        ]
      } else if (input.kind === 'metalink') {
        if (!input.base64) throw new Error('Metalink data is missing.')
        gids = await rpc.addMetalink(input.base64, input.options ?? {}, input.position)
      } else {
        if (!input.uris?.length) throw new Error('At least one URL is required.')
        gids = [await rpc.addUri(input.uris, input.options ?? {}, input.position)]
      }
      await refreshSnapshot(true)
      return gids
    },
    [refreshSnapshot],
  )

  const addUriBatch = useCallback(
    async (
      tasks: Array<{ uris: string[]; options: Aria2Options }>,
    ): Promise<{ gids: string[]; errors: string[] }> => {
      const rpc = clientRef.current
      if (!rpc) throw new Error('aria2 is not configured.')
      if (tasks.length === 0) return { gids: [], errors: [] }
      const results = await rpc.multicall(
        tasks.map((task) => ({
          method: 'aria2.addUri',
          params: [task.uris, task.options],
        })),
      )
      const gids: string[] = []
      const errors: string[] = []
      for (const result of results) {
        if (result.ok) {
          if (typeof result.value === 'string') gids.push(result.value)
        } else {
          errors.push(result.error.message)
        }
      }
      await refreshSnapshot(true)
      return { gids, errors }
    },
    [refreshSnapshot],
  )

  const performBatch = useCallback(
    async (calls: MulticallCall[], verb: string) => {
      const rpc = clientRef.current
      if (!rpc || calls.length === 0) return
      try {
        const results = await rpc.multicall(calls)
        const successful = results.filter((result) => result.ok).length
        const failures = results.filter(
          (result): result is { ok: false; error: Aria2Error } => !result.ok,
        )
        if (successful > 0) {
          toast({
            title: `${verb} ${successful} download${successful === 1 ? '' : 's'}`,
            tone: 'success',
          })
        }
        if (failures.length > 0) {
          toast({
            title: failures.length === calls.length ? `Could not ${verb.toLowerCase()}` : `${failures.length} operation${failures.length === 1 ? '' : 's'} failed`,
            description: failures[0].error.message,
            tone: 'error',
          })
        }
      } catch (error) {
        toast({
          title: `Could not ${verb.toLowerCase()}`,
          description: errorMessage(error),
          tone: 'error',
        })
      }
      await refreshSnapshot(true)
    },
    [refreshSnapshot, toast],
  )

  const allDownloads = useMemo(() => [...active, ...waiting], [active, waiting])

  const lookup = useCallback(
    (gid: string) => findDownload([active, waiting, stopped], gid),
    [active, waiting, stopped],
  )

  const pauseDownloads = useCallback(
    async (gids: string[]) => {
      const targets = gids.filter((gid) => lookup(gid)?.status === 'active')
      await performBatch(
        targets.map((gid) => ({ method: 'aria2.pause', params: [gid] })),
        'Paused',
      )
    },
    [lookup, performBatch],
  )

  const resumeDownloads = useCallback(
    async (gids: string[]) => {
      const targets = gids.filter((gid) => lookup(gid)?.status === 'paused')
      await performBatch(
        targets.map((gid) => ({ method: 'aria2.unpause', params: [gid] })),
        'Resumed',
      )
    },
    [lookup, performBatch],
  )

  const forceStartDownloads = useCallback(
    async (gids: string[]) => {
      const calls: MulticallCall[] = []
      for (const gid of gids) {
        const download = lookup(gid)
        if (!download || download.status === 'active') continue
        if (download.status === 'paused') {
          calls.push({ method: 'aria2.unpause', params: [gid] })
        }
        if (download.status !== 'complete' && download.status !== 'error') {
          calls.push({ method: 'aria2.changePosition', params: [gid, 0, 'POS_SET'] })
        }
      }
      await performBatch(calls, 'Started')
    },
    [lookup, performBatch],
  )

  const removeDownloads = useCallback(
    async (gids: string[], force = false) => {
      const calls: MulticallCall[] = gids.map((gid) => {
        const status = lookup(gid)?.status
        if (status === 'complete' || status === 'error' || status === 'removed') {
          return { method: 'aria2.removeDownloadResult', params: [gid] }
        }
        return {
          method: force ? 'aria2.forceRemove' : 'aria2.remove',
          params: [gid],
        }
      })
      await performBatch(calls, 'Removed')
    },
    [lookup, performBatch],
  )

  const removeResults = useCallback(
    async (gids: string[]) => {
      await performBatch(
        gids.map((gid) => ({ method: 'aria2.removeDownloadResult', params: [gid] })),
        'Cleared',
      )
    },
    [performBatch],
  )

  const purgeResults = useCallback(async () => {
    const rpc = clientRef.current
    if (!rpc) return
    try {
      await rpc.purgeDownloadResult()
      toast({ title: 'Download results cleared', tone: 'success' })
    } catch (error) {
      toast({ title: 'Could not clear results', description: errorMessage(error), tone: 'error' })
    }
    await refreshSnapshot(true)
  }, [refreshSnapshot, toast])

  const pauseAll = useCallback(async () => {
    const rpc = clientRef.current
    if (!rpc) return
    try {
      await rpc.pauseAll()
      toast({ title: 'All downloads paused', tone: 'success' })
    } catch (error) {
      toast({ title: 'Could not pause downloads', description: errorMessage(error), tone: 'error' })
    }
    await refreshSnapshot()
  }, [refreshSnapshot, toast])

  const resumeAll = useCallback(async () => {
    const rpc = clientRef.current
    if (!rpc) return
    try {
      await rpc.unpauseAll()
      toast({ title: 'Downloads resumed', tone: 'success' })
    } catch (error) {
      toast({ title: 'Could not resume downloads', description: errorMessage(error), tone: 'error' })
    }
    await refreshSnapshot()
  }, [refreshSnapshot, toast])

  const retryDownload = useCallback(
    async (gid: string) => {
      const rpc = clientRef.current
      if (!rpc) return
      try {
        const status = await rpc.tellStatus(gid)
        const uris = getAllUris(status)
        if (uris.length === 0) {
          throw new Error(
            'No source URL is available for this download. Add it again with its magnet link or torrent file.',
          )
        }
        const options = pickSafeRetryOptions(await rpc.getOption(gid))
        await rpc.addUri(uris, options)
        try {
          await rpc.removeDownloadResult(gid)
        } catch {
          // The failed result may be kept if aria2 still considers it active.
        }
        toast({ title: 'Download restarted', tone: 'success' })
        await refreshSnapshot(true)
      } catch (error) {
        toast({ title: 'Could not retry download', description: errorMessage(error), tone: 'error' })
      }
    },
    [refreshSnapshot, toast],
  )

  const setGlobalOptions = useCallback(
    async (options: Aria2Options) => {
      const rpc = clientRef.current
      if (!rpc) return
      const safe = pickSafeGlobalOptions(options)
      if (Object.keys(safe).length === 0) return
      try {
        await rpc.changeGlobalOption(safe)
        setGlobalOptionsState(await rpc.getGlobalOption())
        toast({ title: 'Global settings applied', tone: 'success' })
        await refreshSnapshot()
      } catch (error) {
        toast({ title: 'Could not apply global settings', description: errorMessage(error), tone: 'error' })
      }
    },
    [refreshSnapshot, toast],
  )

  const setDownloadOptions = useCallback(
    async (gid: string, options: Aria2Options) => {
      const rpc = clientRef.current
      if (!rpc || Object.keys(options).length === 0) return
      try {
        await rpc.changeOption(gid, options)
        toast({ title: 'Download settings updated', tone: 'success' })
        await refreshSnapshot()
      } catch (error) {
        toast({ title: 'Could not update download', description: errorMessage(error), tone: 'error' })
      }
    },
    [refreshSnapshot, toast],
  )

  const reorderDownload = useCallback(
    async (
      gid: string,
      direction: 'top' | 'up' | 'down' | 'bottom' | 'set',
      position?: number,
    ) => {
      const rpc = clientRef.current
      if (!rpc) return
      const index = waiting.findIndex((download) => download.gid === gid)
      try {
        if (direction === 'top') await rpc.changePosition(gid, 0, 'POS_SET')
        else if (direction === 'bottom') await rpc.changePosition(gid, 0, 'POS_END')
        else if (direction === 'up' && index > 0) await rpc.changePosition(gid, -1, 'POS_CUR')
        else if (direction === 'down' && index >= 0 && index < waiting.length - 1)
          await rpc.changePosition(gid, 1, 'POS_CUR')
        else if (direction === 'set' && position !== undefined)
          await rpc.changePosition(gid, position, 'POS_SET')
        await refreshSnapshot()
      } catch (error) {
        toast({ title: 'Could not reorder queue', description: errorMessage(error), tone: 'error' })
      }
    },
    [refreshSnapshot, toast, waiting],
  )

  const saveSession = useCallback(async () => {
    const rpc = clientRef.current
    if (!rpc) return
    try {
      await rpc.saveSession()
      toast({ title: 'aria2 session saved', tone: 'success' })
    } catch (error) {
      toast({ title: 'Could not save session', description: errorMessage(error), tone: 'error' })
    }
  }, [toast])

  const isLoading = connection.status === 'connecting' && !lastUpdated

  const value = useMemo<Aria2ContextValue>(
    () => ({
      connection,
      wsConnected,
      active,
      waiting,
      stopped,
      allDownloads,
      globalStat,
      globalOptions,
      speedHistory,
      lastUpdated,
      isLoading,
      refresh,
      testConnection,
      loadDownloadDetails,
      addDownload,
      addUriBatch,
      pauseDownloads,
      resumeDownloads,
      forceStartDownloads,
      removeDownloads,
      removeResults,
      purgeResults,
      pauseAll,
      resumeAll,
      retryDownload,
      setGlobalOptions,
      setDownloadOptions,
      reorderDownload,
      saveSession,
    }),
    [
      connection,
      wsConnected,
      active,
      waiting,
      stopped,
      allDownloads,
      globalStat,
      globalOptions,
      speedHistory,
      lastUpdated,
      isLoading,
      refresh,
      testConnection,
      loadDownloadDetails,
      addDownload,
      addUriBatch,
      pauseDownloads,
      resumeDownloads,
      forceStartDownloads,
      removeDownloads,
      removeResults,
      purgeResults,
      pauseAll,
      resumeAll,
      retryDownload,
      setGlobalOptions,
      setDownloadOptions,
      reorderDownload,
      saveSession,
    ],
  )

  return <Aria2Context.Provider value={value}>{children}</Aria2Context.Provider>
}

export function useAria2(): Aria2ContextValue {
  const context = useContext(Aria2Context)
  if (!context) throw new Error('useAria2 must be used inside Aria2Provider')
  return context
}
