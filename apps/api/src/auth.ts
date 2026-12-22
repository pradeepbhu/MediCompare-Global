import {
  Controller,
  Injectable,
  Body,
  Post,
  Delete,
  Get,
  Headers,
  ForbiddenException,
  HttpException,
  UnauthorizedException,
  HttpCode,
} from '@nestjs/common'
import {
  ApiBearerAuth,
  ApiProperty,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
} from '@nestjs/swagger'
import { Equals, IsString, IsUUID, Length, Matches } from 'class-validator'
import { createHash, randomBytes } from 'node:crypto'
import { ConfigAccess, type Prisma } from '@prisma/client'
import { Database, type Scope, type Tx } from './database'
import { verifyFactors } from './staff-credentials'

class SignIn {
  @ApiProperty({ enum: ['patient'] })
  @Equals('patient')
  account!: string
}

class StaffLogin {
  @ApiProperty({ maxLength: 64 })
  @Matches(/^[a-z0-9-]{1,64}$/)
  account!: string

  @ApiProperty({ writeOnly: true, minLength: 1, maxLength: 256 })
  @IsString()
  @Length(1, 256)
  password!: string

  @ApiProperty({ writeOnly: true, pattern: '^[0-9]{6}$' })
  @Matches(/^[0-9]{6}$/)
  code!: string
}

class PatientLogin {
  @ApiProperty({ maxLength: 77 })
  @Matches(
    /^(?:patient-local|[+]120255501[0-9]{2}|[+]447700900[0-9]{3}|[a-z0-9._+-]{1,64}@example\.test|[a-f0-9-]{36})$/,
  )
  account!: string
  @ApiProperty({ writeOnly: true }) @IsString() @Length(1, 256) password!: string
  @ApiProperty({ writeOnly: true }) @Matches(/^[0-9]{6}$/) code!: string
}

class SwitchMembership {
  @ApiProperty({ format: 'uuid' }) @IsUUID() membershipId!: string
}

class Profile {
  @ApiProperty() name!: string
  @ApiProperty({ enum: ['PATIENT', 'STAFF'] }) role!: 'PATIENT' | 'STAFF'
  @ApiProperty({ type: String, nullable: true }) organization!: string | null
}

class MembershipView {
  @ApiProperty() caseReadOnly!: boolean
  @ApiProperty() teamAdmin!: boolean
  @ApiProperty({ format: 'uuid' }) id!: string
  @ApiProperty() organization!: string
  @ApiProperty({ enum: ConfigAccess }) configAccess!: ConfigAccess
}

class SessionView {
  @ApiProperty() user!: Profile
  @ApiProperty({ type: [MembershipView] }) memberships!: MembershipView[]
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) membershipId!: string | null
}

export class Credentials extends SessionView {
  @ApiProperty() token!: string
}

export const active = {
  memberships: {
    where: { active: true },
    include: { tenant: true },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  },
} satisfies Prisma.UserInclude

type Identity = Prisma.UserGetPayload<{ include: typeof active }>

export interface Actor extends Scope {
  caseReadOnly: boolean
  sharedDemo: boolean
  caseRoleId: string | null
  teamAdmin: boolean
  configAccess: ConfigAccess | null
  user: Profile
  digest: string
}

function digest(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

function view(identity: Identity, membershipId: string | null): SessionView {
  const { role, name } = identity
  const memberships = role === 'STAFF' ? identity.memberships : []
  const membership = memberships.find((m) => m.id === membershipId)
  if (role === 'STAFF' ? !membership : membershipId !== null) throw new UnauthorizedException()
  return {
    user: { name, role, organization: membership?.tenant.name ?? null },
    memberships: memberships.map(({ id, tenant, configAccess, teamAdmin, caseReadOnly }) => ({
      caseReadOnly,
      teamAdmin,
      id,
      organization: tenant.name,
      configAccess,
    })),
    membershipId,
  }
}

export async function issue(
  tx: Tx,
  identity: Identity,
  membershipId: string | null,
  action: 'auth.demo' | 'auth.login' | 'auth.switch',
  expiresAt = new Date(Date.now() + 3600000),
): Promise<Credentials> {
  const session = view(identity, membershipId)
  const tenantId = identity.memberships.find((m) => m.id === membershipId)?.tenantId
  const token = randomBytes(32).toString('base64url')
  await tx.session.create({
    data: { digest: digest(token), userId: identity.id, membershipId, expiresAt },
  })
  await tx.auditEvent.createMany({ data: { actorId: identity.id, tenantId, action } })
  return { token, ...session }
}

async function revoke(tx: Tx, digest: string) {
  const now = new Date()
  const changed = await tx.session.updateMany({
    where: { digest, revokedAt: null, expiresAt: { gt: now } },
    data: { revokedAt: now },
  })
  if (!changed.count) throw new UnauthorizedException()
}

@Injectable()
export class AuthService {
  constructor(private db: Database) {}

  async session(header?: string, tx: Tx = this.db) {
    const token = header?.match(/^Bearer ([\w-]{43})$/)?.[1]
    if (!token) throw new UnauthorizedException()
    const session = await tx.session.findUnique({
      where: { digest: digest(token) },
      include: { user: { include: active } },
    })
    if (!session || session.revokedAt || session.expiresAt <= new Date())
      throw new UnauthorizedException()
    const profile = view(session.user, session.membershipId)
    const member = session.user.memberships.find((m) => m.id === session.membershipId)
    const actor: Actor = {
      caseRoleId: member?.caseRoleId ?? null,
      sharedDemo: session.user.account === 'patient',
      caseReadOnly: member?.caseReadOnly ?? false,
      teamAdmin: member?.teamAdmin ?? false,
      configAccess: member?.configAccess ?? null,
      userId: session.userId,
      tenantId: member?.tenantId ?? null,
      digest: session.digest,
      user: profile.user,
    }
    return { session, profile, actor }
  }

  async actor(header?: string): Promise<Actor> {
    return (await this.session(header)).actor
  }
}

@Controller('auth')
export class AuthController {
  private attempts: { account: string; time: number }[] = []

  constructor(
    private db: Database,
    private auth: AuthService,
  ) {}

  private throttle(account: string) {
    const time = Date.now()
    this.attempts = this.attempts.filter((entry) => entry.time > time - 60000)
    if (
      this.attempts.length >= 30 ||
      this.attempts.filter((entry) => entry.account === account).length >= 5
    )
      throw new HttpException('Retry later', 429)
    this.attempts.push({ account, time })
  }

  @Post('demo')
  @ApiCreatedResponse({ type: Credentials })
  async demo(@Body() input: SignIn) {
    const user = await this.db.user.findUnique({
      where: { account: input.account, role: 'PATIENT' },
      include: active,
    })
    if (!user) throw new UnauthorizedException()
    return this.db.$transaction((tx) => issue(tx, user, null, 'auth.demo'))
  }

  @Post('patient')
  @ApiCreatedResponse({ type: Credentials })
  async patient(@Body() input: PatientLogin) {
    this.throttle(input.account)
    const credential = await this.db.patientCredential.findFirst({
      where: { user: { account: input.account, role: 'PATIENT', NOT: { account: 'patient' } } },
    })
    const step = await verifyFactors(credential, input.password, input.code)
    if (!credential || step === null) throw new UnauthorizedException()
    const { userId, passwordHash } = credential
    return this.db.$transaction(async (tx) => {
      const consumed = await tx.patientCredential.updateMany({
        where: { userId, passwordHash, lastStep: { lt: step } },
        data: { lastStep: step },
      })
      if (!consumed.count) throw new UnauthorizedException()
      const user = await tx.user.findUnique({
        where: { id: userId, account: input.account, role: 'PATIENT' },
        include: active,
      })
      if (!user || user.memberships.length) throw new UnauthorizedException()
      return issue(tx, user, null, 'auth.login')
    })
  }

  @Post('login')
  @ApiCreatedResponse({ type: Credentials })
  async login(@Body() input: StaffLogin) {
    this.throttle(input.account)
    const credential = await this.db.staffCredential.findFirst({
      where: { user: { account: input.account, role: 'STAFF' } },
    })
    const step = await verifyFactors(credential, input.password, input.code)
    if (!credential || step === null) throw new UnauthorizedException()
    const { userId, passwordHash } = credential
    return this.db.$transaction(async (tx) => {
      // Exactly one request can consume a time step, even across processes.
      const result = await tx.staffCredential.updateMany({
        where: { userId, passwordHash, lastStep: { lt: step } },
        data: { lastStep: step },
      })
      if (!result.count) throw new UnauthorizedException()
      const user = await tx.user.findUnique({
        where: { id: userId, account: input.account, role: 'STAFF' },
        include: active,
      })
      const membership = user?.memberships[0]
      if (!user || !membership) throw new UnauthorizedException()
      return issue(tx, user, membership.id, 'auth.login')
    })
  }

  // Login consumes the step under this same row lock. Re-read the session after
  // acquiring it so rotation cannot race account-wide revocation.
  private async lockedIdentity(header: string, tx: Tx, allowPatient = false) {
    const { session } = await this.auth.session(header, tx)
    if (session.user.role === 'PATIENT') {
      if (!allowPatient || session.user.account === 'patient') throw new ForbiddenException()
      const patient = await tx.$queryRaw<{ userId: string }[]>`
        SELECT "userId" FROM "PatientCredential" WHERE "userId"=${session.userId}::uuid FOR UPDATE`
      if (!patient.length) throw new ForbiddenException()
      return this.auth.session(header, tx)
    }
    const credential = await tx.$queryRaw<{ userId: string }[]>`
      SELECT "userId" FROM "StaffCredential" WHERE "userId"=${session.userId}::uuid FOR UPDATE`
    if (!credential.length) throw new UnauthorizedException()
    return this.auth.session(header, tx)
  }

  @ApiBearerAuth()
  @Delete('sessions')
  @HttpCode(204)
  @ApiNoContentResponse({
    description: 'All sessions for the authenticated staff member or individual patient revoked',
  })
  async logoutEverywhere(@Headers('authorization') header: string) {
    await this.db.$transaction(async (tx) => {
      const { actor } = await this.lockedIdentity(header, tx, true)
      const now = new Date()
      await tx.session.updateMany({
        where: { userId: actor.userId, revokedAt: null, expiresAt: { gt: now } },
        data: { revokedAt: now },
      })
      await tx.auditEvent.createMany({
        data: { actorId: actor.userId, tenantId: actor.tenantId, action: 'auth.logout_all' },
      })
    })
  }

  @ApiBearerAuth()
  @Post('switch')
  @ApiCreatedResponse({ type: Credentials })
  async switchMembership(
    @Headers('authorization') header: string,
    @Body() input: SwitchMembership,
  ) {
    return this.db.$transaction(async (tx) => {
      const { session } = await this.lockedIdentity(header, tx)
      if (
        session.user.role !== 'STAFF' ||
        session.membershipId === input.membershipId ||
        !session.user.memberships.some((m) => m.id === input.membershipId)
      )
        throw new ForbiddenException()
      await revoke(tx, session.digest)
      return issue(tx, session.user, input.membershipId, 'auth.switch', session.expiresAt)
    })
  }

  @ApiBearerAuth()
  @ApiOkResponse({ type: SessionView })
  @Get('session')
  async current(@Headers('authorization') header?: string) {
    return (await this.auth.session(header)).profile
  }

  @ApiBearerAuth()
  @Delete('session')
  @HttpCode(204)
  async logout(@Headers('authorization') header?: string) {
    const actor = await this.auth.actor(header)
    await this.db.$transaction(async (tx) => {
      await revoke(tx, actor.digest)
      await tx.auditEvent.createMany({
        data: { actorId: actor.userId, tenantId: actor.tenantId, action: 'auth.logout' },
      })
    })
  }
}
