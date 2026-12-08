import { describe, expect, it } from 'vitest'
import type { DownloadStatus } from '../src/types/aria2'
import {
  canRetry,
  findDownload,
  getAllUris,
  getDownloadKind,
  getDownloadMetrics,
  getDownloadName,
  getSelectedFiles,
  isTorrent,
  matchesFilter,
  matchesSearch,
  sortDownloads,
} from '../src/lib/downloads'

function makeDownload(overrides: Partial<DownloadStatus> = {}): DownloadStatus {
  return {
    gid: '0123456789abcdef',
    status: 'active',
    totalLength: '1000',
    completedLength: '250',
    uploadLength: '0',
    downloadSpeed: '100',
    uploadSpeed: '0',
    connections: '2',
    dir: '/downloads',
    files: [
      {
        index: '1',
        path: '/downloads/example.bin',
        length: '1000',
        completedLength: '250',
        selected: 'true',
        uris: [{ uri: 'https://example.com/example.bin', status: 'used' }],
      },
    ],
    ...overrides,
  }
}

describe('download helpers', () => {
  it('computes metrics and ETA', () => {
    const metrics = getDownloadMetrics(makeDownload())
    expect(metrics.total).toBe(1000)
    expect(metrics.completed).toBe(250)
    expect(metrics.progress).toBe(25)
    expect(metrics.eta).toBe('7s')
    expect(metrics.connections).toBe(2)
  })

  it('handles zero-length and complete downloads', () => {
    expect(getDownloadMetrics(makeDownload({ totalLength: '0', completedLength: '0' })).progress).toBe(0)
    expect(
      getDownloadMetrics(makeDownload({ status: 'complete', totalLength: '0' })).progress,
    ).toBe(100)
  })

  it('derives names from torrents, files, and metadata', () => {
    expect(getDownloadName(makeDownload())).toBe('example.bin')
    expect(
      getDownloadName(
        makeDownload({ bittorrent: { name: 'Ubuntu ISO' }, files: [] }),
      ),
    ).toBe('Ubuntu ISO')
    expect(
      getDownloadName(
        makeDownload({
          infoHash: 'abcdef1234567890',
          files: [
            {
              index: '1',
              path: '/downloads/[METADATA]abcdef',
              length: '0',
              completedLength: '0',
              selected: 'true',
              uris: [],
            },
          ],
        }),
      ),
    ).toBe('Magnet · abcdef12')
  })

  it('detects torrent and magnet kinds', () => {
    expect(getDownloadKind(makeDownload())).toBe('http')
    expect(
      getDownloadKind(
        makeDownload({
          files: [
            {
              index: '1',
              path: 'magnet',
              length: '0',
              completedLength: '0',
              selected: 'true',
              uris: [{ uri: 'magnet:?xt=urn:btih:abc', status: 'used' }],
            },
          ],
        }),
      ),
    ).toBe('magnet')
    expect(getDownloadKind(makeDownload({ bittorrent: { name: 'torrent' } }))).toBe('torrent')
    expect(isTorrent(makeDownload({ infoHash: 'abc' }))).toBe(true)
  })

  it('collects unique URIs and selected files', () => {
    const download = makeDownload({
      files: [
        {
          index: '1',
          path: 'a',
          length: '10',
          completedLength: '0',
          selected: 'true',
          uris: [{ uri: 'https://example.com/a', status: 'used' }],
        },
        {
          index: '2',
          path: 'b',
          length: '10',
          completedLength: '0',
          selected: 'false',
          uris: [
            { uri: 'https://example.com/a', status: 'waiting' },
            { uri: 'https://example.com/b', status: 'used' },
          ],
        },
      ],
    })
    expect(getAllUris(download)).toEqual(['https://example.com/a', 'https://example.com/b'])
    expect(getSelectedFiles(download).map((file) => file.index)).toEqual(['1'])
  })

  it('filters, searches, and sorts downloads', () => {
    const active = makeDownload({ gid: 'a', status: 'active' })
    const paused = makeDownload({
      gid: 'b',
      status: 'paused',
      totalLength: '5000',
      completedLength: '5000',
      files: [
        {
          index: '1',
          path: '/downloads/ubuntu.iso',
          length: '5000',
          completedLength: '5000',
          selected: 'true',
          uris: [],
        },
      ],
    })
    const error = makeDownload({ gid: 'c', status: 'error', errorMessage: 'Not found' })
    expect(matchesFilter(active, 'active')).toBe(true)
    expect(matchesFilter(paused, 'active')).toBe(false)
    expect(matchesSearch(paused, 'ubuntu')).toBe(true)
    expect(matchesSearch(paused, 'missing')).toBe(false)
    expect(sortDownloads([active, paused, error], 'size').map((item) => item.gid)).toEqual([
      'b',
      'a',
      'c',
    ])
    expect(findDownload([[active], [paused]], 'b')?.gid).toBe('b')
  })

  it('only retries failed downloads that still have a source URL', () => {
    expect(canRetry(makeDownload({ status: 'error' }))).toBe(true)
    expect(canRetry(makeDownload({ status: 'error', files: [] }))).toBe(false)
    expect(canRetry(makeDownload({ status: 'active' }))).toBe(false)
  })
})
