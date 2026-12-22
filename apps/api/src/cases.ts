import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common'
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiProperty,
  ApiQuery,
} from '@nestjs/swagger'
import { CaseStatus, Journey, Prisma, ServiceType } from '@prisma/client'
import { Equals, IsIn, IsInt, IsUUID, isUUID, Min } from 'class-validator'
import { type Actor, AuthService } from './auth'
import { Database, recordCase, setCaseScope, type Tx } from './database'
import { journey } from './journey'

class CreateRequest {
  @ApiProperty({ format: 'uuid' }) @IsUUID() offerId!: string
  @ApiProperty({ format: 'uuid' }) @IsUUID() originId!: string
  @ApiProperty({ enum: [true] }) @Equals(true) consent!: boolean
}

const targets = ['REVIEWING', 'CONFIRMED', 'DECLINED', 'WITHDRAWN']
class ChangeRequest {
  @ApiProperty({ enum: targets }) @IsIn(targets) status!: CaseStatus
  @ApiProperty({ minimum: 1 }) @IsInt() @Min(1) version!: number
}

class CaseView {
  @ApiProperty() id!: string
  @ApiProperty() provider!: string
  @ApiProperty() service!: string
  @ApiProperty({ enum: ServiceType }) type!: ServiceType
  @ApiProperty() origin!: string
  @ApiProperty() destination!: string
  @ApiProperty({ enum: Journey }) journey!: Journey
  @ApiProperty({ enum: CaseStatus }) status!: CaseStatus
  @ApiProperty() version!: number
  @ApiProperty() createdAt!: Date
  @ApiProperty() updatedAt!: Date
}

class Queue {
  @ApiProperty({ type: [CaseView] }) items!: CaseView[]
  @ApiProperty({ type: String, nullable: true }) next!: string | null
}

const include = {
  origin: true,
  offer: { include: { branch: { include: { location: true } } } },
} as const
type Row = Prisma.CareCaseGetPayload<{ include: typeof include }>

function present(row: Row): CaseView {
  const { id, offer, origin, status, version, journey, createdAt, updatedAt } = row
  return {
    id,
    provider: offer.branch.provider,
    service: offer.service,
    type: offer.type,
    origin: origin.city,
    destination: offer.branch.location.city,
    journey,
    status,
    version,
    createdAt,
    updatedAt,
  }
}

type Action = 'case.create' | 'case.read' | 'case.withdraw' | 'case.review'
const permissions: Record<Actor['user']['role'], Action[]> = {
  PATIENT: ['case.create', 'case.read', 'case.withdraw'],
  STAFF: ['case.read', 'case.review'],
}
function authorize(actor: Actor, action: Action): Prisma.CareCaseWhereInput {
  if ((actor.sharedDemo || actor.caseReadOnly) && action !== 'case.read')
    throw new ForbiddenException()
  if (!permissions[actor.user.role].includes(action)) throw new ForbiddenException()
  if (actor.user.role === 'PATIENT') return { patientId: actor.userId }
  if (actor.teamAdmin || !actor.tenantId || actor.configAccess === 'review')
    throw new ForbiddenException()
  return { tenantId: actor.tenantId, revokedAt: null }
}

export function transitionAllowed(from: CaseStatus, to: CaseStatus) {
  if (to === 'WITHDRAWN') return from !== 'WITHDRAWN'
  return (
    (from === 'REQUESTED' && to === 'REVIEWING') ||
    (from === 'REVIEWING' && (to === 'CONFIRMED' || to === 'DECLINED'))
  )
}

@ApiBearerAuth()
@Controller('cases')
export class CaseController {
  constructor(
    private db: Database,
    private auth: AuthService,
  ) {}

  private async scoped<T>(
    header: string,
    action: Action,
    perform: (tx: Tx, actor: Actor, where: Prisma.CareCaseWhereInput) => Promise<T>,
  ) {
    return this.db.$transaction(async (tx) => {
      const { actor } = await this.auth.session(header, tx)
      const where = authorize(actor, action)
      if (actor.caseRoleId) {
        if (!actor.tenantId) throw new ForbiddenException()
        await tx.$queryRaw`SELECT set_config('mc.case_role',${actor.caseRoleId},true)`
        const role = await tx.caseRole.findUnique({
          where: { id: actor.caseRoleId, tenantId: actor.tenantId },
        })
        if (!role || !role.permissions.includes('case.read') || !role.permissions.includes(action))
          throw new ForbiddenException()
        actor.branchId = role.branchId
        where.offer = { branchId: role.branchId }
      }
      await setCaseScope(tx, actor)
      return perform(tx, actor, where)
    })
  }

  @Get()
  @ApiQuery({ name: 'after', required: false, type: String })
  @ApiOkResponse({ type: Queue })
  async list(@Headers('authorization') header: string, @Query('after') after?: string) {
    if (after !== undefined && !isUUID(after)) throw new BadRequestException('Invalid cursor')
    return this.scoped(header, 'case.read', async (tx, actor, where) => {
      const rows = await tx.careCase.findMany({
        where,
        include,
        take: 101,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...(after ? { cursor: { id: after }, skip: 1 } : {}),
      })
      await tx.auditEvent.createMany({
        data: { actorId: actor.userId, tenantId: actor.tenantId, action: 'case.read' },
      })
      return {
        items: rows.slice(0, 100).map(present),
        next: rows.length > 100 ? rows[99]!.id : null,
      }
    })
  }

  @Post()
  @ApiCreatedResponse({ type: CaseView })
  async create(
    @Headers('authorization') header: string,
    @Headers('idempotency-key') key: string,
    @Body() data: CreateRequest,
  ) {
    if (!isUUID(key)) throw new BadRequestException('Idempotency-Key must be a UUID')
    return this.scoped(header, 'case.create', async (tx, actor) => {
      const patientId = actor.userId
      // Serialize simultaneous submissions by this patient, including retries.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${patientId}, 0))`
      const existing = await tx.careCase.findUnique({
        where: { patientId_idempotencyKey: { patientId, idempotencyKey: key } },
        include,
      })
      if (existing) {
        if (existing.offerId !== data.offerId || existing.originId !== data.originId)
          throw new ConflictException('Idempotency key reused with different details')
        return present(existing)
      }
      const offer = await tx.offer.findFirst({
        where: { id: data.offerId, eligible: true },
        include: { branch: { include: { location: true } } },
      })
      const unavailable = new BadRequestException('Requests unavailable for this offer and origin')
      if (!offer) throw unavailable
      const route = await tx.marketRoute.findFirst({
        where: {
          originId: data.originId,
          destinationId: offer.branch.locationId,
          type: offer.type,
          enabled: true,
        },
        include: { origin: true },
      })
      if (!route) throw unavailable
      const row = await tx.careCase.create({
        include,
        data: {
          patientId,
          offerId: offer.id,
          tenantId: offer.tenantId,
          originId: data.originId,
          idempotencyKey: key,
          consentVersion: 'direct-v1',
          journey: journey(route.origin, offer.branch.location),
        },
      })
      await recordCase(tx, patientId, row)
      return present(row)
    })
  }

  @Patch(':id')
  @ApiOkResponse({ type: CaseView })
  async update(
    @Headers('authorization') header: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() change: ChangeRequest,
  ) {
    const withdrawing = change.status === 'WITHDRAWN'
    return this.scoped(
      header,
      withdrawing ? 'case.withdraw' : 'case.review',
      async (tx, actor, scope) => {
        const where = { ...scope, id }
        const current = await tx.careCase.findFirst({ where })
        if (!current) throw new NotFoundException()
        if (current.version !== change.version) throw new ConflictException('Reload the case')
        if (!transitionAllowed(current.status, change.status))
          throw new ConflictException('Invalid transition')
        const result = await tx.careCase.updateMany({
          where: { ...where, version: change.version },
          data: {
            status: change.status,
            version: { increment: 1 },
            revokedAt: withdrawing ? new Date() : null,
          },
        })
        if (!result.count) throw new ConflictException('Reload the case')
        const row = await tx.careCase.findFirstOrThrow({ where, include })
        await recordCase(tx, actor.userId, row)
        return present(row)
      },
    )
  }
}
