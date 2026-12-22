import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  Patch,
  NotFoundException,
  Query,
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
import {
  IsUUID,
  Equals,
  IsIn,
  IsInt,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator'
import { draft, approve, publish, restore, resolveSettings } from '@medicompare/config'
import { AuthService } from './auth'
import { Database } from './database'

class BrandScopeQuery {
  @ApiPropertyOptional({ format: 'uuid' })
  @ValidateIf((_, value) => value !== undefined)
  @IsUUID()
  branchId?: string
}
class DraftInput {
  @ApiPropertyOptional({ enum: [true] })
  @ValidateIf((_, value) => value !== undefined)
  @Equals(true)
  inherit?: boolean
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
    'approve' | 'publish'
}
class BrandBranch {
  @ApiProperty() id!: string
  @ApiProperty() provider!: string
}
class HistoryEntry {
  @ApiPropertyOptional() inherit?: boolean
  @ApiProperty() version!: number
  @ApiProperty() brand!: string
  @ApiProperty({ enum: ConfigState }) state!: ConfigState
}
class ConfigView {
  @ApiProperty({ type: [BrandBranch] }) branches!: BrandBranch[]
  @ApiProperty({ type: String, nullable: true }) branchId!: string | null
  @ApiProperty() branchLocked!: boolean
  @ApiProperty() organizationBrand!: string
  @ApiProperty() inherited!: boolean
  @ApiProperty() brand!: string
  @ApiProperty({ enum: ConfigAccess }) access!: ConfigAccess
  @ApiProperty({ type: [HistoryEntry] }) history!: HistoryEntry[]
}

function revision(row: ConfigRevision): ReturnType<typeof draft> {
  return {
    scope: row.branchId
      ? { level: 'branch', id: row.branchId }
      : { level: 'tenant', id: row.tenantId },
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
  read(@Headers('authorization') header: string, @Query() query: BrandScopeQuery) {
    return this.execute(header, query.branchId)
  }

  @Post()
  @ApiCreatedResponse({ type: ConfigView })
  create(
    @Headers('authorization') header: string,
    @Query() query: BrandScopeQuery,
    @Body() data: DraftInput,
  ) {
    if (
      [data.brand, data.restoreVersion, data.inherit].filter((value) => value !== undefined)
        .length !== 1 ||
      (data.inherit && !query.branchId) ||
      data.brand?.trim() === '' ||
      (data.brand?.length ?? 0) > 60
    )
      throw new BadRequestException('Choose a brand, a published version or branch inheritance')
    return this.execute(header, query.branchId, data)
  }

  @Patch()
  @ApiOkResponse({ type: ConfigView })
  transition(
    @Headers('authorization') header: string,
    @Query() query: BrandScopeQuery,
    @Body() data: ReviewInput,
  ) {
    return this.execute(header, query.branchId, data)
  }

  private async execute(
    header: string,
    requested?: string,
    input?: DraftInput | ReviewInput,
  ): Promise<ConfigView> {
    return this.db.$transaction(async (tx) => {
      const {
        actor: { teamAdmin, userId, tenantId, caseRoleId, configAccess: access },
      } = await this.auth.session(header, tx)
      if (teamAdmin || !tenantId || !access) throw new ForbiddenException()
      let branchId = requested?.toLowerCase() ?? null
      if (caseRoleId) {
        await tx.$queryRaw`SELECT set_config('mc.case_role',${caseRoleId},true)`
        const role = await tx.caseRole.findUnique({
          where: { id: caseRoleId, tenantId },
          select: { branchId: true },
        })
        if (!role || (branchId && role.branchId !== branchId)) throw new NotFoundException()
        branchId = role.branchId
      }
      const branches = await tx.branch.findMany({
        where: { tenantId, ...(caseRoleId && branchId ? { id: branchId } : {}) },
        select: { id: true, provider: true },
        orderBy: { provider: 'asc' },
      })
      if (branchId && !branches.some((b) => b.id === branchId)) throw new NotFoundException()
      const scopeKey = branchId ?? 'tenant'
      const scope = branchId
        ? ({ level: 'branch', id: branchId } as const)
        : ({ level: 'tenant', id: tenantId } as const)
      const grants =
        access === 'draft'
          ? [{ scope, action: 'draft' } as const]
          : access === 'review'
            ? [{ scope, action: 'approve' } as const, { scope, action: 'publish' } as const]
            : []
      const actor = { id: userId, grants }
      if (input && access !== ('expectedVersion' in input ? 'draft' : 'review'))
        throw new ForbiddenException()
      // Brand reviewers never receive a patient or case-tenant scope.
      await tx.$queryRaw`SELECT set_config('mc.config_tenant',${tenantId},true),set_config('mc.config_branch',${branchId ?? ''},true) AS branch`
      if (input) {
        // Serialize writers for this tenant even before the first revision exists.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${tenantId}, 0))`
      }
      const visible = await tx.configRevision.findMany({
        where: { tenantId, scopeKey: { in: ['tenant', scopeKey] } },
        orderBy: { version: 'desc' },
      })
      const rows = visible.filter((row) => row.scopeKey === scopeKey)
      const parent = branchId ? visible.filter((row) => !row.branchId) : rows
      const fallback = () =>
        resolveSettings({ tenant: tenantId }, parent.map(revision), Date.now()).brand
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
          : draft(actor, scope, version, { brand: input.inherit ? fallback() : input.brand })
        rows.unshift(
          await tx.configRevision.create({
            data: {
              tenantId,
              branchId,
              scopeKey,
              inherit: source?.inherit ?? input.inherit ?? false,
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
          where: {
            tenantId_scopeKey_version: { tenantId, scopeKey, version: input.version },
            state: current.state,
          },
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
            configBranchId: branchId,
          },
        })
      }
      const organizationBrand = fallback()
      const live = rows.find(
        (row) =>
          row.state === 'published' && row.effectiveAt && row.effectiveAt.valueOf() <= Date.now(),
      )
      const inherited = !!branchId && (!live || live.inherit)
      return {
        branches,
        branchId,
        branchLocked: !!caseRoleId,
        organizationBrand,
        inherited,
        brand: !branchId || inherited ? organizationBrand : live!.brand,
        access,
        history: rows.map(({ version, brand, state, inherit }) => ({
          version,
          brand,
          state,
          ...(inherit ? { inherit: true } : {}),
        })),
      }
    })
  }
}
