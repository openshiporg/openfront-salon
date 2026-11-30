import { siteOrigin } from '@/features/storefront/lib/siteOrigin'

export const dynamic = 'force-dynamic'

/** Public pages are crawlable; the dashboard, accounts, bookings, payments and the API are not. */
export function GET(request: Request) {
  const origin = siteOrigin(request)
  const body = [
    'User-agent: *',
    'Allow: /',
    'Disallow: /dashboard',
    'Disallow: /account',
    'Disallow: /booking',
    'Disallow: /appointments',
    'Disallow: /pay',
    'Disallow: /api',
    '',
    `Sitemap: ${origin}/sitemap.xml`,
    '',
  ].join('\n')
  return new Response(body, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' } })
}
