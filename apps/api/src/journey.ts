import type { GeoLocation, Journey } from '@prisma/client'

export function journey(origin: GeoLocation, destination: GeoLocation): Journey {
  if (origin.countryCode !== destination.countryCode) return 'INTERNATIONAL'
  if (origin.region !== destination.region) return 'INTERSTATE'
  return origin.id === destination.id ? 'LOCAL' : 'INTERCITY'
}
