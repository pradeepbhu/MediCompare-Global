import { Controller, Get } from '@nestjs/common'
import { ApiProperty, ApiOkResponse } from '@nestjs/swagger'
import { ServiceType } from '@prisma/client'
import { Database } from './database'

class Location {
  @ApiProperty() id!: string
  @ApiProperty() city!: string
  @ApiProperty() region!: string
  @ApiProperty() country!: string
  @ApiProperty() countryCode!: string
}

class PublicOffer {
  @ApiProperty() id!: string
  @ApiProperty() provider!: string
  @ApiProperty() locationId!: string
  @ApiProperty() service!: string
  @ApiProperty() specialty!: string
  @ApiProperty({ enum: ServiceType }) type!: ServiceType
  @ApiProperty({ type: Number, nullable: true }) priceMinor!: number | null
  @ApiProperty() currency!: string
  @ApiProperty({ type: [String] }) languages!: string[]
  @ApiProperty({ type: [String] }) inclusions!: string[]
  @ApiProperty({ type: [String] }) exclusions!: string[]
  @ApiProperty({ type: [String] }) originIds!: string[]
}

class Catalog {
  @ApiProperty({ type: [Location] }) locations!: Location[]
  @ApiProperty({ type: [PublicOffer] }) offers!: PublicOffer[]
}

@Controller('catalog')
export class CatalogController {
  constructor(private db: Database) {}

  @Get()
  @ApiOkResponse({ type: Catalog })
  async catalog(): Promise<Catalog> {
    const [locations, offers, routes] = await this.db.$transaction([
      this.db.geoLocation.findMany({ orderBy: { city: 'asc' } }),
      this.db.offer.findMany({
        include: { branch: true },
        orderBy: [{ service: 'asc' }, { branch: { provider: 'asc' } }],
      }),
      this.db.marketRoute.findMany({ where: { enabled: true } }),
    ])
    return {
      locations,
      offers: offers.map(
        ({
          id,
          service,
          specialty,
          type,
          currency,
          priceMinor,
          inclusions,
          exclusions,
          eligible,
          branch: { provider, locationId, languages },
        }) => ({
          id,
          service,
          specialty,
          type,
          currency,
          priceMinor,
          inclusions,
          exclusions,
          provider,
          locationId,
          languages,
          originIds: eligible
            ? routes
                .filter((r) => r.destinationId === locationId && r.type === type)
                .map((r) => r.originId)
            : [],
        }),
      ),
    }
  }
}
