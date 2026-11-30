/** The public origin a crawler used, from the proxy headers (Railway forwards the real host). */
export function siteOrigin(request: Request) {
  const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim()
  const host = forwardedHost || request.headers.get('host') || new URL(request.url).host
  const proto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || (host.startsWith('localhost') ? 'http' : 'https')
  return `${proto}://${host}`
}
