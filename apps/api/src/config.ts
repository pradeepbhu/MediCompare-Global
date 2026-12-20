import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  Patch,
  Post,
} from '@nestjs/common'
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiProperty,
  ApiPropertyOptional,
} from '@nestjs/swagger'
import { ConfigAccess, type ConfigRevision, ConfigState } from '@prisma/client'
import { IsIn, IsInt, IsString, Matches, Max, MaxLength, Min, ValidateIf } from 'class-validator'
import { draft, approve, publish, restore, resolveSettings } from '@medicompare/config'
import { AuthService } from './auth'
import { Database } from './database'

class DraftInput {
  @ApiProperty({ minimum: 0 }) @IsInt() @Min(0) @Max(2147483646) expectedVersion!: number
  @ApiPropertyOptional({ maxLength: 60 })
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MaxLength(60)
  @Matches(/^[^<>\x00-\x1F\x7F]+$/u)
  brand?: string
  @ApiPropertyOptional({ minimum: 1 })
  @ValidateIf((_, value) => value !== undefined)
  @IsInt()
  @Min(1)
  restoreVersion?: number
}
class ReviewInput {
  @ApiProperty({ minimum: 1 }) @IsInt() @Min(1) version!: number
  @ApiProperty({ enum: ['approve', 'publish'] }) @IsIn(['approve', 'publish']) action!:
    | 'approve'
    | 'publish'
}
class HistoryEntry {
  @ApiProperty() version!: number
  @ApiProperty() brand!: string
  @ApiProperty({ enum: ConfigState }) state!: ConfigState
}
class ConfigView {
  @ApiProperty() brand!: string
  @ApiProperty({ enum: ConfigAccess }) access!: ConfigAccess
  @ApiProperty({ type: [HistoryEntry] }) history!: HistoryEntry[]
}

function revision(row: ConfigRevision): ReturnType<typeof draft> {
  return {
    scope: { level: 'tenant', id: row.tenantId },
    version: row.version,
    state: row.state,
    patch: { brand: row.brand },
    author: row.author,
    reviewer: row.reviewer ?? undefined,
    publisher: row.publisher ?? undefined,
    effectiveAt: row.effectiveAt?.valueOf(),
    restoredFrom: row.restoredFrom ?? undefined,
  }
}

@ApiBearerAuth()
@Controller('config')
export class ConfigController {
  constructor(
    private db: Database,
    private auth: AuthService,
  ) {}

  @Get()
  @ApiOkResponse({ type: ConfigView })
  read(@Headers('authorization') header: string) {
    return this.execute(header)
  }

  @Post()
  @ApiCreatedResponse({ type: ConfigView })
  create(@Headers('authorization') header: string, @Body() data: DraftInput) {
    if (
      (data.brand === undefined) === (data.restoreVersion === undefined) ||
      data.brand?.trim() === '' ||
      (data.brand?.length ?? 0) > 60
    )
      throw new BadRequestException('Supply one brand or published version')
    return this.execute(header, data)
  }

  @Patch()
  @ApiOkResponse({ type: ConfigView })
  transition(@Headers('authorization') header: string, @Body() data: ReviewInput) {
    return this.execute(header, data)
  }

  private async execute(header: string, input?: DraftInput | ReviewInput): Promise<ConfigView> {
    const { userId, tenantId, configAccess: access } = await this.auth.actor(header)
    if (!tenantId || !access) throw new ForbiddenException()
    const scope = { level: 'tenant', id: tenantId } as const
    const grants =
      access === 'draft'
        ? [{ scope, action: 'draft' } as const]
        : access === 'review'
          ? [{ scope, action: 'approve' } as const, { scope, action: 'publish' } as const]
          : []
    const actor = { id: userId, grants }
    if (input && access !== ('expectedVersion' in input ? 'draft' : 'review'))
      throw new ForbiddenException()
    return this.db.$transaction(async (tx) => {
      // Brand reviewers never receive a patient or case-tenant scope.
      await tx.$queryRaw`SELECT set_config('mc.config_tenant',${tenantId},true)`
      if (input) {
        // Serialize writers for this tenant even before the first revision exists.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${tenantId}, 0))`
      }
      const rows = await tx.configRevision.findMany({
        where: { tenantId },
        orderBy: { version: 'desc' },
      })
      const current = rows[0]
      const conflict = new ConflictException(
        'Reload the configuration and check the latest version',
      )
      if (input && 'expectedVersion' in input) {
        if ((current?.version ?? 0) !== input.expectedVersion) throw conflict
        const version = input.expectedVersion + 1
        const source = rows.find(
          (r) => r.version === input.restoreVersion && r.state === 'published',
        )
        if (input.restoreVersion !== undefined && !source)
          throw new BadRequestException('Select a published version')
        const created = source
          ? restore(actor, revision(source), version)
          : draft(actor, scope, version, { brand: input.brand })
        rows.unshift(
          await tx.configRevision.create({
            data: {
              tenantId,
              version,
              author: userId,
              brand: created.patch.brand!,
              restoredFrom: created.restoredFrom,
            },
          }),
        )
      } else if (input) {
        if (
          !current ||
          current.version !== input.version ||
          current.state !== (input.action === 'approve' ? 'draft' : 'approved')
        )
          throw conflict
        if (current.author === userId) throw new ForbiddenException('Independent review required')
        const changed =
          input.action === 'approve'
            ? approve(actor, revision(current))
            : publish(actor, revision(current), Date.now())
        rows[0] = await tx.configRevision.update({
          where: { tenantId_version: { tenantId, version: input.version }, state: current.state },
          data: {
            state: changed.state,
            reviewer: changed.reviewer,
            publisher: changed.publisher,
            effectiveAt:
              changed.effectiveAt === undefined ? undefined : new Date(changed.effectiveAt),
          },
        })
      }
      if (input) {
        const action = 'action' in input ? input.action : input.restoreVersion ? 'restore' : 'draft'
        await tx.auditEvent.createMany({
          data: {
            actorId: userId,
            tenantId,
            action: 'config.' + action,
            configVersion: rows[0]!.version,
          },
        })
      }
      const active = resolveSettings({ tenant: tenantId }, rows.map(revision), Date.now())
      return {
        brand: active.brand,
        access,
        history: rows.map(({ version, brand, state }) => ({ version, brand, state })),
      }
    })
  }
}
