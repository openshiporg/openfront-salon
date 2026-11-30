import { siteOrigin } from '@/features/storefront/lib/siteOrigin'

export const dynamic = 'force-dynamic'

const PUBLIC_PAGES = ['/', '/services', '/team', '/stylists', '/book', '/gift-cards', '/memberships', '/gallery', '/reviews', '/contact']

/** The storefront's public pages for search engines. */
export function GET(request: Request) {
  const origin = siteOrigin(request)
  const urls = PUBLIC_PAGES.map((path) => `  <url><loc>${origin}${path === '/' ? '' : path}</loc></url>`).join('\n')
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`
  return new Response(body, { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' } })
}
