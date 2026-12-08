import { describe, expect, it } from 'vitest'
import { legacyHashRedirect } from '../src/lib/legacyRoutes'

describe('legacy route redirects', () => {
  it('maps old path routes to hash routes', () => {
    expect(legacyHashRedirect({ pathname: '/downloads' })).toBe('/#/downloads')
    expect(legacyHashRedirect({ pathname: '/downloads/abc123' })).toBe('/#/downloads/abc123')
    expect(legacyHashRedirect({ pathname: '/settings/' })).toBe('/#/settings')
    expect(legacyHashRedirect({ pathname: '/history', search: '?filter=error' })).toBe(
      '/#/history?filter=error',
    )
  })

  it('respects a deployment base path', () => {
    expect(legacyHashRedirect({ pathname: '/app/queue' }, '/app/')).toBe('/app/#/queue')
    expect(legacyHashRedirect({ pathname: '/other/queue' }, '/app/')).toBeNull()
  })

  it('leaves modern, unrelated, and already-hashed locations alone', () => {
    expect(legacyHashRedirect({ pathname: '/' })).toBeNull()
    expect(legacyHashRedirect({ pathname: '/downloads', hash: '#/queue' })).toBeNull()
    expect(legacyHashRedirect({ pathname: '/assets/app.js' })).toBeNull()
    expect(legacyHashRedirect({ pathname: '/download-history' })).toBeNull()
  })
})
