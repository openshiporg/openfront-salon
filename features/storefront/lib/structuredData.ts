import type { StorefrontBrand } from './data/brand'
import type { Service } from './data/services'
import { WEEK } from './hours'

/** schema.org HairSalon: what search engines and maps read for the name, address, hours and booking link. */
export function salonStructuredData(brand: StorefrontBrand, origin: string | null, menu: Service[]) {
  const hours = WEEK.flatMap((key) => {
    const day = brand.hours?.[key]
    if (!day || day.closed || !day.open || !day.close) return []
    return [{ '@type': 'OpeningHoursSpecification', dayOfWeek: 'https://schema.org/' + key.replace(/^./, (letter) => letter.toUpperCase()), opens: day.open, closes: day.close }]
  })
  const prices = menu.map((service) => Number(service.basePrice)).filter((price) => Number.isFinite(price) && price > 0)
  return {
    '@context': 'https://schema.org',
    '@type': 'HairSalon',
    name: brand.name,
    ...(brand.description ? { description: brand.description } : {}),
    ...(origin ? { url: origin, image: origin + '/images/salon/interior.webp' } : {}),
    ...(brand.phone ? { telephone: brand.phone } : {}),
    ...(brand.email ? { email: brand.email } : {}),
    ...(brand.address ? { address: { '@type': 'PostalAddress', streetAddress: brand.address, addressLocality: brand.city || undefined, addressRegion: brand.state || undefined, postalCode: brand.zipCode || undefined } } : {}),
    ...(hours.length ? { openingHoursSpecification: hours } : {}),
    ...(prices.length ? { priceRange: '$' + Math.min(...prices) + ' - $' + Math.max(...prices) } : {}),
    ...(origin ? { potentialAction: { '@type': 'ReserveAction', target: origin + '/book' } } : {}),
  }
}
