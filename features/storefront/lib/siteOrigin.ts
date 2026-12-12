import { originFromHeaders } from '@/features/keystone/mcp-oauth/core'

/** The public origin of this request: APP_URL when set, else the Host header. X-Forwarded-* is never trusted. */
export function siteOrigin(request: Request) {
  return originFromHeaders(request.headers) || new URL(request.url).origin
}

/** The same origin, inside a page or layout render. */
export async function pageOrigin() {
  const { headers } = await import('next/headers')
  return originFromHeaders(await headers())
}
