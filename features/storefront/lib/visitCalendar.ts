import { getAppointmentById } from './data/appointments'
import { getStorefrontBrand } from './data/brand'
import type { CalendarVisit } from './calendar'

/** The signed-in client's own visit, shaped for a calendar. Null when it is not theirs or no longer upcoming. */
export async function getCalendarVisit(appointmentId: string): Promise<CalendarVisit | null> {
  const appointment = await getAppointmentById(appointmentId)
  if (!appointment || !['pending', 'confirmed'].includes(appointment.status)) return null
  const start = new Date(appointment.startTime)
  if (Number.isNaN(start.getTime())) return null
  const end = appointment.endTime ? new Date(appointment.endTime) : new Date(start.getTime() + appointment.duration * 60000)
  const brand = await getStorefrontBrand()
  const place = appointment.location
  const address = place ? [place.address, [place.city, place.state].filter(Boolean).join(', '), place.zipCode].filter(Boolean).join(' ') : ''
  const services = appointment.services.map((item) => item.name).join(', ') || 'Appointment'
  const salon = place?.name || brand.name || ''
  const details = [
    appointment.stylist?.user?.name ? 'Stylist: ' + appointment.stylist.user.name : null,
    'Reference: ' + appointment.id.slice(-8).toUpperCase(),
    brand.phone ? 'Salon: ' + brand.phone : null,
  ].filter(Boolean).join('\n')
  return {
    id: appointment.id,
    title: salon ? services + ' at ' + salon : services,
    start,
    end,
    location: [salon, address].filter(Boolean).join(', ') || null,
    details,
  }
}
