export interface LegacyLocation {
  pathname: string
  search?: string
  hash?: string
}

const LEGACY_ROUTE = /^(downloads|queue|history|settings)(\/|$)/

/**
 * Old AriaFlow builds used browser-history routes such as /downloads.
 * The app now uses hash routes, so translate legacy paths before rendering.
 * This can only run when the host already serves index.html for the path.
 */
export function legacyHashRedirect(
  location: LegacyLocation,
  baseUrl = '/',
): string | null {
  if (location.hash) return null
  const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`
  if (!location.pathname.startsWith(base)) return null
  const route = location.pathname
    .slice(base.length)
    .replace(/^\/+/, '')
    .replace(/\/+$/, '')
  if (!route || !LEGACY_ROUTE.test(route)) return null
  return `${base}#/${route}${location.search ?? ''}`
}
