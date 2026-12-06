/** Calendar hand-offs for a booked visit: an .ics file, a Google Calendar link and a map link. */
export interface CalendarVisit {
  id: string
  title: string
  start: Date
  end: Date
  location: string | null
  details: string
}

const stamp = (date: Date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
const escapeText = (value: string) => value.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1')
const bytes = (value: string) => new TextEncoder().encode(value).length

/** Lines are folded at 75 octets, as calendar apps expect. */
function fold(line: string) {
  const parts: string[] = []
  let rest = line
  while (bytes(rest) > 75) {
    let cut = 74
    while (bytes(rest.slice(0, cut)) > 74) cut -= 1
    parts.push(rest.slice(0, cut))
    rest = ' ' + rest.slice(cut)
  }
  parts.push(rest)
  return parts.join('\r\n')
}

export function visitIcs(visit: CalendarVisit, host: string, url: string) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Openfront Salon//Booking//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    'UID:' + visit.id + '@' + host,
    'DTSTAMP:' + stamp(new Date()),
    'DTSTART:' + stamp(visit.start),
    'DTEND:' + stamp(visit.end),
    'SUMMARY:' + escapeText(visit.title),
    ...(visit.location ? ['LOCATION:' + escapeText(visit.location)] : []),
    'DESCRIPTION:' + escapeText(visit.details),
    'URL:' + url,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:' + escapeText(visit.title),
    'TRIGGER:-PT2H',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return lines.map(fold).join('\r\n') + '\r\n'
}

export function googleCalendarHref(visit: CalendarVisit) {
  const query = new URLSearchParams({ action: 'TEMPLATE', text: visit.title, dates: stamp(visit.start) + '/' + stamp(visit.end), details: visit.details })
  if (visit.location) query.set('location', visit.location)
  return 'https://calendar.google.com/calendar/render?' + query.toString()
}

export function directionsHref(address: string) {
  return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(address)
}
