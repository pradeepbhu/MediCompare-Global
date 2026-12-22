import {
  BadRequestException,
  Controller,
  Body,
  Headers,
  Post,
  Get,
  Delete,
  Param,
  ParseUUIDPipe,
  HttpCode,
  ForbiddenException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common'
import {
  ApiBearerAuth,
  ApiProperty,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
} from '@nestjs/swagger'
import {
  Matches,
  IsUUID,
  IsBoolean,
  ValidateIf,
  IsArray,
  ArrayUnique,
  ArrayContains,
  IsIn,
} from 'class-validator'
import { Prisma } from '@prisma/client'
import { randomUUID } from 'node:crypto'
import { AuthService, type Actor } from './auth'
import { Database, type Tx } from './database'

const casePermissions = ['case.read', 'case.review']
class RoleFields {
  @ApiProperty() @Matches(/^[a-zA-Z][a-zA-Z0-9 -]{1,46}[a-zA-Z0-9]$/) name!: string
  @ApiProperty() @IsUUID() branchId!: string
}
class CaseRoleInput extends RoleFields {
  @ApiProperty({ required: false, description: 'Legacy alternative to permissions' })
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  canReview?: boolean

  @ApiProperty({ required: false, enum: casePermissions, isArray: true })
  @ValidateIf((_, value) => value !== undefined)
  @IsArray()
  @ArrayUnique()
  @ArrayContains(['case.read'])
  @IsIn(casePermissions, { each: true })
  permissions?: string[]
}
class RoleView extends RoleFields {
  @ApiProperty({ enum: casePermissions, isArray: true }) permissions!: string[]
  @ApiProperty() canReview!: boolean
  @ApiProperty() id!: string
}
class BranchOption {
  @ApiProperty() id!: string
  @ApiProperty() provider!: string
}
class InviteStaff {
  @ApiProperty({ required: false })
  @ValidateIf((_, value) => value !== undefined)
  @IsUUID()
  caseRoleId?: string
  @ApiProperty({ maxLength: 64 }) @Matches(/^[a-z0-9-]{1,64}$/) account!: string
}
class InvitationView {
  @ApiProperty() scope!: string
  @ApiProperty({ format: 'uuid' }) id!: string
  @ApiProperty() organization!: string
  @ApiProperty() account!: string
  @ApiProperty() expiresAt!: Date
  @ApiProperty({ enum: ['pending', 'revoked', 'accepted', 'expired'] }) status!: string
}
class Invitations {
  @ApiProperty({ type: [RoleView] }) roles!: RoleView[]
  @ApiProperty({ type: [BranchOption] }) branches!: BranchOption[]
  @ApiProperty() admin!: boolean
  @ApiProperty({ type: [InvitationView] }) items!: InvitationView[]
}

type Staff = Actor & { tenantId: string }
@ApiBearerAuth()
@Controller('invitations')
export class InvitationController {
  constructor(
    private db: Database,
    private auth: AuthService,
  ) {}
  private async scoped<T>(
    header: string,
    admin: boolean | null,
    run: (tx: Tx, user: Staff) => Promise<T>,
  ) {
    return this.db.$transaction(async (tx) => {
      const { actor } = await this.auth.session(header, tx)
      if (
        !actor.tenantId ||
        actor.user.role !== 'STAFF' ||
        (admin !== null && actor.teamAdmin !== admin)
      )
        throw new ForbiddenException()
      await tx.$queryRaw`SELECT set_config('mc.invite_tenant',${actor.teamAdmin ? actor.tenantId : ''},true) AS team,
        set_config('mc.invitee',${actor.teamAdmin ? '' : actor.userId},true) AS recipient`
      return run(tx, { ...actor, tenantId: actor.tenantId })
    })
  }

  @Get()
  @ApiOkResponse({ type: Invitations })
  list(@Headers('authorization') header: string) {
    return this.scoped(header, null, async (tx, actor) => {
      const admin = actor.teamAdmin
      const items = await tx.$queryRaw<InvitationView[]>`
        SELECT i.id, o.name AS organization, u.account, i."expiresAt",
          CASE WHEN i."caseRoleId" IS NULL THEN 'Case coordinator · All branches'
            ELSE r.name || ' · ' || b.provider || CASE WHEN r."canReview" THEN ' · Review' ELSE ' · Read only' END END AS scope,
          CASE WHEN i."acceptedAt" IS NOT NULL THEN 'accepted' WHEN i."revokedAt" IS NOT NULL THEN 'revoked'
            WHEN i."expiresAt" <= CURRENT_TIMESTAMP AT TIME ZONE 'UTC' THEN 'expired' ELSE 'pending' END AS status
        FROM "StaffInvitation" i JOIN "Organization" o ON i."tenantId"=o.id
        JOIN "User" u ON i."recipientId"=u.id
        LEFT JOIN "CaseRole" r ON r.id=i."caseRoleId" AND r."tenantId"=i."tenantId"
        LEFT JOIN "Branch" b ON b.id=r."branchId" AND b."tenantId"=i."tenantId"
        WHERE ${admin ? Prisma.sql`i."tenantId"=${actor.tenantId}::uuid` : Prisma.sql`i."recipientId"=${actor.userId}::uuid`}
        ORDER BY i."createdAt" DESC,i.id`
      const where = { tenantId: actor.tenantId }
      const roles = admin
        ? await tx.caseRole.findMany({
            where: { ...where, retiredAt: null },
            select: { id: true, name: true, branchId: true, canReview: true, permissions: true },
            orderBy: { name: 'asc' },
          })
        : []
      const branches = admin
        ? await tx.branch.findMany({
            where,
            select: { id: true, provider: true },
            orderBy: { provider: 'asc' },
          })
        : []
      return { admin, items, roles, branches }
    })
  }

  @Post('roles')
  @ApiCreatedResponse({ type: RoleView })
  async role(@Headers('authorization') header: string, @Body() input: CaseRoleInput) {
    return this.scoped(header, true, async (tx, actor) => {
      const tenantId = actor.tenantId
      if (!(await tx.branch.count({ where: { id: input.branchId, tenantId } })))
        throw new NotFoundException()
      if ((input.permissions === undefined) === (input.canReview === undefined))
        throw new BadRequestException('Supply exactly one permission set or legacy review flag')
      const canReview = input.permissions?.includes('case.review') ?? input.canReview === true
      const permissions = canReview ? [...casePermissions] : ['case.read']
      const role = {
        id: randomUUID(),
        name: input.name,
        branchId: input.branchId,
        canReview,
        permissions,
      }
      const result = await tx.caseRole.createMany({
        data: { ...role, tenantId },
        skipDuplicates: true,
      })
      if (!result.count) throw new ConflictException('Role name already in use')
      await tx.auditEvent.createMany({
        data: { tenantId, actorId: actor.userId, action: 'caseRole.created.' + role.id },
      })
      return role
    })
  }

  @Delete('roles/:id')
  @HttpCode(204)
  @ApiNoContentResponse({ description: 'Retired for new invitations only' })
  async retire(@Headers('authorization') header: string, @Param('id', ParseUUIDPipe) id: string) {
    await this.scoped(header, true, async (tx, actor) => {
      const { tenantId } = actor
      const changed = await tx.caseRole.updateMany({
        where: { id, tenantId, retiredAt: null },
        data: { retiredAt: new Date() },
      })
      if (!changed.count) throw new NotFoundException()
      await tx.auditEvent.createMany({
        data: { actorId: actor.userId, tenantId, action: 'caseRole.retired.' + id },
      })
    })
  }

  @Post()
  @ApiCreatedResponse({ description: 'Invitation added to the staff inbox' })
  async invite(@Headers('authorization') header: string, @Body() input: InviteStaff) {
    await this.scoped(header, true, async (tx, actor) => {
      if (input.caseRoleId) {
        const [available] = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM "CaseRole" WHERE id=${input.caseRoleId}::uuid
            AND "tenantId"=${actor.tenantId}::uuid AND "retiredAt" IS NULL FOR SHARE`
        if (!available) throw new NotFoundException()
      }
      let recipient = await tx.user.findFirst({
        where: {
          role: 'STAFF',
          account: input.account,
          credential: { isNot: null },
          memberships: {
            some: {
              active: true,
              caseReadOnly: false,
              teamAdmin: false,
              configAccess: { not: 'review' },
            },
            none: { tenantId: actor.tenantId },
          },
        },
        select: { id: true },
      })
      const conflict = new ConflictException('This account is unavailable for an invitation')
      if (!recipient && /^new-[a-z0-9-]{3,48}$/.test(input.account)) {
        const [row] = await tx.$queryRaw<
          { id: string | null }[]
        >`SELECT public.reserve_staff(${input.account},${actor.userId}::uuid) AS id`
        if (row?.id) recipient = { id: row.id }
        else {
          // Only the original tenant may reissue a revoked or expired first invitation.
          const pending = await tx.user.findFirst({
            where: {
              account: input.account,
              role: 'STAFF',
              credential: null,
              memberships: { none: {} },
            },
            select: { id: true },
          })
          if (
            pending &&
            (await tx.staffInvitation.count({
              where: { tenantId: actor.tenantId, recipientId: pending.id },
            }))
          )
            recipient = pending
        }
      }
      if (!recipient) throw conflict
      const tenantId = actor.tenantId,
        recipientId = recipient.id
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${tenantId + recipientId},1))`
      const now = new Date()
      if (
        (await tx.staffInvitation.findFirst({
          where: {
            tenantId,
            recipientId,
            acceptedAt: null,
            revokedAt: null,
            expiresAt: { gt: now },
          },
        })) ||
        (await tx.membership.findFirst({ where: { tenantId, userId: recipientId } }))
      )
        throw conflict
      const id = randomUUID()
      // Only request INSERT privileges for issuance fields. Status fields are database controlled.
      await tx.$executeRaw`INSERT INTO "StaffInvitation"(id,"tenantId","issuerId","recipientId","caseRoleId","expiresAt")
        VALUES (${id}::uuid,${tenantId}::uuid,${actor.userId}::uuid,${recipientId}::uuid,${input.caseRoleId ?? null}::uuid,
        (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') + interval '24 hours')`
      await this.audit(tx, actor, tenantId, id, 'created')
    })
  }

  @Post(':id/accept')
  @HttpCode(204)
  @ApiNoContentResponse()
  async accept(@Headers('authorization') header: string, @Param('id', ParseUUIDPipe) id: string) {
    try {
      await this.scoped(header, false, async (tx, actor) => {
        const where = {
          id,
          recipientId: actor.userId,
          revokedAt: null,
          acceptedAt: null,
          expiresAt: { gt: new Date() },
        }
        const row = await tx.staffInvitation.findFirst({ where })
        if (!row) throw new NotFoundException()
        const result = await tx.staffInvitation.updateMany({
          where,
          data: { acceptedAt: new Date() },
        })
        if (result.count !== 1) throw new NotFoundException()
        await this.audit(tx, actor, row.tenantId, id, 'accepted')
      })
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        ['P2002', 'P2004', 'P2003'].includes(error.code)
      )
        throw new ConflictException('Invitation no longer available')
      throw error
    }
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiNoContentResponse()
  async revoke(@Headers('authorization') header: string, @Param('id', ParseUUIDPipe) id: string) {
    await this.scoped(header, true, async (tx, actor) => {
      const result = await tx.staffInvitation.updateMany({
        where: {
          id,
          tenantId: actor.tenantId,
          revokedAt: null,
          acceptedAt: null,
          expiresAt: { gt: new Date() },
        },
        data: { revokedAt: new Date() },
      })
      if (result.count !== 1) throw new NotFoundException()
      await this.audit(tx, actor, actor.tenantId, id, 'revoked')
    })
  }

  private audit(tx: Tx, actor: Staff, tenantId: string, id: string, verb: string) {
    return tx.auditEvent.createMany({
      data: { tenantId, actorId: actor.userId, action: 'invitation.' + verb + '.' + id },
    })
  }
}
