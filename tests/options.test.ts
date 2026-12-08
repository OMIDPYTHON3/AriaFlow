import { describe, expect, it } from 'vitest'
import {
  buildAddOptions,
  maskOptionValue,
  parseHeaderLines,
  pickSafeGlobalOptions,
  pickSafeRetryOptions,
} from '../src/lib/options'
import { DEFAULT_DOWNLOAD_DEFAULTS } from '../src/lib/settings'

describe('aria2 option builders', () => {
  it('omits unset defaults', () => {
    expect(buildAddOptions(DEFAULT_DOWNLOAD_DEFAULTS)).toEqual({})
  })

  it('builds options from defaults and overrides', () => {
    const options = buildAddOptions(
      {
        ...DEFAULT_DOWNLOAD_DEFAULTS,
        dir: '/downloads',
        split: 6,
        maxConnections: 3,
        maxDownloadLimit: '2M',
        timeout: 45,
      },
      { out: 'file.bin', pause: true, selectFile: '1,3' },
    )
    expect(options).toMatchObject({
      dir: '/downloads',
      split: '6',
      'max-connection-per-server': '3',
      'max-download-limit': String(2 * 1024 * 1024),
      timeout: '45',
      out: 'file.bin',
      pause: 'true',
      'select-file': '1,3',
    })
  })

  it('adds headers and a cookie header', () => {
    const options = buildAddOptions(DEFAULT_DOWNLOAD_DEFAULTS, {
      headerLines: 'Accept-Language: en-US\nX-Test: yes',
      cookie: 'session=abc',
    })
    expect(options.header).toEqual([
      'Accept-Language: en-US',
      'X-Test: yes',
      'Cookie: session=abc',
    ])
  })

  it('does not duplicate an explicit Cookie header', () => {
    const options = buildAddOptions(DEFAULT_DOWNLOAD_DEFAULTS, {
      headerLines: 'Cookie: provided=1',
      cookie: 'ignored=2',
    })
    expect(options.header).toEqual(['Cookie: provided=1'])
  })

  it('rejects malformed headers', () => {
    expect(() => parseHeaderLines('no colon')).toThrow(/Invalid header/)
    expect(() => parseHeaderLines('Bad Name: value')).toThrow(/Invalid header name/)
    expect(() => parseHeaderLines('X-Test: value\rInjected: yes')).toThrow()
    expect(() =>
      buildAddOptions(DEFAULT_DOWNLOAD_DEFAULTS, { cookie: 'a=1\r\nInjected: yes' }),
    ).toThrow(/Cookie values/)
  })

  it('carries only safe options into a retry', () => {
    const options = pickSafeRetryOptions({
      dir: '/downloads',
      out: 'file.bin',
      header: ['Authorization: secret'],
      'on-download-complete': '/tmp/evil.sh',
      pause: 'true',
      'select-file': '1',
      'max-tries': '5',
    })
    expect(options.dir).toBe('/downloads')
    expect(options.header).toEqual(['Authorization: secret'])
    expect(options['max-tries']).toBe('5')
    expect(options).not.toHaveProperty('on-download-complete')
    expect(options).not.toHaveProperty('pause')
    expect(options).not.toHaveProperty('select-file')
  })

  it('allows only runtime-safe global options', () => {
    expect(
      pickSafeGlobalOptions({
        'max-overall-download-limit': '1000',
        'max-concurrent-downloads': '4',
        'save-session': '/tmp/session',
        'on-download-complete': '/tmp/evil.sh',
      }),
    ).toEqual({
      'max-overall-download-limit': '1000',
      'max-concurrent-downloads': '4',
    })
  })

  it('masks sensitive option values', () => {
    expect(maskOptionValue('http-passwd', 'hunter2')).toBe('••••••••')
    const masked = maskOptionValue(
      'header',
      'Accept: */*\nCookie: session=1\nAuthorization: Bearer abc',
    )
    expect(masked).toContain('Accept: */*')
    expect(masked).not.toContain('session=1')
    expect(masked).not.toContain('Bearer abc')
  })
})
