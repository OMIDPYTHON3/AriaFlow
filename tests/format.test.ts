import { describe, expect, it } from 'vitest'
import {
  basename,
  bytesPerSecondFromLimit,
  formatBytes,
  formatDuration,
  formatEta,
  formatLimitForInput,
  formatPercent,
  formatSpeed,
  optionFirst,
  splitLines,
  toNumber,
  truncateMiddle,
  validateDownloadUri,
} from '../src/lib/format'

describe('format helpers', () => {
  it('formats byte and speed values', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(1536)).toBe('1.5 KB')
    expect(formatBytes(1024 ** 3)).toBe('1.0 GB')
    expect(formatSpeed(2048)).toBe('2.0 KB/s')
  })

  it('formats durations and ETAs', () => {
    expect(formatDuration(12)).toBe('12s')
    expect(formatDuration(125)).toBe('2m 5s')
    expect(formatDuration(7300)).toBe('2h 1m')
    expect(formatEta(0, 100)).toBe('Done')
    expect(formatEta(1000, 0)).toBe('--')
    expect(formatEta(1000, 100)).toBe('10s')
  })

  it('clamps percentages and parses numbers safely', () => {
    expect(formatPercent(50, 100)).toBe(50)
    expect(formatPercent(200, 100)).toBe(100)
    expect(formatPercent(1, 0)).toBe(0)
    expect(toNumber('42')).toBe(42)
    expect(toNumber('nope')).toBe(0)
    expect(toNumber(undefined)).toBe(0)
    expect(optionFirst(['first', 'second'])).toBe('first')
    expect(optionFirst(undefined)).toBe('')
  })

  it('parses human speed limits', () => {
    expect(bytesPerSecondFromLimit('')).toBe(0)
    expect(bytesPerSecondFromLimit('0')).toBe(0)
    expect(bytesPerSecondFromLimit('500K')).toBe(500 * 1024)
    expect(bytesPerSecondFromLimit('5M')).toBe(5 * 1024 * 1024)
    expect(bytesPerSecondFromLimit('1.5 MB/s')).toBe(Math.round(1.5 * 1024 * 1024))
    expect(formatLimitForInput('1048576')).toBe('1')
  })

  it('validates supported download schemes', () => {
    expect(validateDownloadUri('https://example.com/file.zip').valid).toBe(true)
    expect(validateDownloadUri('ftp://example.com/file').valid).toBe(true)
    expect(validateDownloadUri('sftp://example.com/file').valid).toBe(true)
    expect(validateDownloadUri('magnet:?xt=urn:btih:abc').valid).toBe(true)
    expect(validateDownloadUri('file:///etc/passwd').valid).toBe(false)
    expect(validateDownloadUri('javascript:alert(1)').valid).toBe(false)
    expect(validateDownloadUri('not a url').valid).toBe(false)
  })

  it('handles paths and line splitting', () => {
    expect(basename('/downloads/archive.zip')).toBe('archive.zip')
    expect(splitLines(' one \n\n two \r\n three ')).toEqual(['one', 'two', 'three'])
    expect(truncateMiddle('short', 20)).toBe('short')
    expect(truncateMiddle('a'.repeat(60), 20)).toContain('…')
  })
})
