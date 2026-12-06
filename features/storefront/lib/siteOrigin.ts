/** The public origin a crawler used, from the proxy headers (Railway forwards the real host). */
export function siteOrigin(request: Request) {
  const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim()
  const host = forwardedHost || request.headers.get('host') || new URL(request.url).host
  const proto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || (host.startsWith('localhost') ? 'http' : 'https')
  return `${proto}://${host}`
}

/** The same origin, inside a page or layout render. */
export async function pageOrigin() {
  const { headers } = await import('next/headers')
  const list = await headers()
  const host = list.get('x-forwarded-host')?.split(',')[0]?.trim() || list.get('host')
  if (!host) return null
  const proto = list.get('x-forwarded-proto')?.split(',')[0]?.trim() || (host.startsWith('localhost') ? 'http' : 'https')
  return `${proto}://${host}`
}
