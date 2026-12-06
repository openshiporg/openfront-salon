import { visitIcs } from '@/features/storefront/lib/calendar'
import { getCalendarVisit } from '@/features/storefront/lib/visitCalendar'
import { siteOrigin } from '@/features/storefront/lib/siteOrigin'

export const dynamic = 'force-dynamic'

/** The client's own upcoming visit as a calendar file. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const visit = /^[a-z0-9]{1,40}$/.test(id) ? await getCalendarVisit(id) : null
  if (!visit) return new Response('Not found', { status: 404 })
  const origin = siteOrigin(request)
  return new Response(visitIcs(visit, new URL(origin).host, origin + '/booking/' + id), {
    headers: {
      'content-type': 'text/calendar; charset=utf-8',
      'content-disposition': 'attachment; filename="appointment-' + id.slice(-8).toUpperCase() + '.ics"',
      'cache-control': 'private, no-store',
    },
  })
}
