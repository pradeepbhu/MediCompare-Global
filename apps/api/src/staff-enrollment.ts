import {
  Body,
  Controller,
  OnModuleDestroy,
  Post,
  HttpException,
  UnauthorizedException,
} from '@nestjs/common'
import { ApiCreatedResponse, ApiProperty } from '@nestjs/swagger'
import { IsString, IsUUID, Length, Matches } from 'class-validator'
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { rmSync } from 'node:fs'
import { TOTP } from 'otpauth'
import { Database, requireDemo } from './database'
import { deliver, inbox } from './enrollment'
import { prepareCredential, syntheticFactors } from './staff-credentials'

class StaffAccount {
  @ApiProperty() @Matches(/^new-[a-z0-9-]{3,48}$/) account!: string
}
class StaffPassword {
  @ApiProperty({ writeOnly: true }) @IsString() @Length(12, 128) password!: string
}
class StaffSetup extends StaffPassword {
  @ApiProperty() @IsUUID('4') challengeId!: string
  @ApiProperty({ writeOnly: true }) @Matches(/^\d{6}$/) code!: string
}
class StaffRecover extends StaffPassword {
  @ApiProperty() @Matches(/^new-[a-z0-9-]{3,48}$/) account!: string
  @ApiProperty({ writeOnly: true }) @Matches(/^[a-f0-9]{32}$/) recoveryCode!: string
}
class StaffConfirm {
  @ApiProperty() @IsUUID('4') enrollmentId!: string
  @ApiProperty({ writeOnly: true }) @Matches(/^\d{6}$/) code!: string
}
class StaffChallenge {
  @ApiProperty() challengeId!: string
}
class StaffPairing {
  @ApiProperty() enrollmentId!: string
  @ApiProperty() secret!: string
  @ApiProperty() organization!: string
}
class StaffCodes {
  @ApiProperty({ type: [String] }) codes!: string[]
}
type Target = { userId: string; tenantId: string; invitationId: string }
type Timed = { expires: number; remaining: number }
type Pending = Timed &
  Target & {
    secret: string
    credential: Awaited<ReturnType<typeof prepareCredential>>
    proof: string | null
  }
const digest = (s: string) => createHash('sha256').update(s).digest()
const expire = () => ({ expires: Date.now() + 300000, remaining: 5 })

@Controller('auth/staff')
export class StaffEnrollmentController implements OnModuleDestroy {
  constructor(private db: Database) {}
  private attempts: { account: string; time: number }[] = []
  private challenges = new Map<string, Timed & { target?: Target; otp: Buffer }>()
  private pending = new Map<string, Pending>()
  private drop(id: string) {
    if (this.challenges.delete(id)) rmSync(inbox + '/' + id + '.json', { force: true })
    this.pending.delete(id)
  }
  private timer = setInterval(() => {
    for (const [id, item] of [...this.challenges, ...this.pending])
      if (item.expires <= Date.now()) this.drop(id)
  }, 30000).unref()
  onModuleDestroy() {
    clearInterval(this.timer)
    for (const id of this.challenges.keys()) this.drop(id)
    this.pending.clear()
  }
  private throttle(account: string) {
    requireDemo('mc_api')
    const time = Date.now()
    this.attempts = this.attempts.filter((a) => a.time > time - 60000)
    if (
      this.attempts.length >= 24 ||
      this.attempts.filter((a) => a.account === account).length >= 5
    )
      throw new HttpException('Try again later', 429)
    this.attempts.push({ account, time })
  }
  private attempt<T extends Timed>(id: string, item?: T) {
    if (!item) throw new UnauthorizedException()
    if (item.expires <= Date.now()) {
      this.drop(id)
      throw new UnauthorizedException()
    }
    if (--item.remaining === 0) this.drop(id)
    return item
  }
  @Post('start')
  @ApiCreatedResponse({ type: StaffChallenge })
  async start(@Body() input: StaffAccount) {
    this.throttle(input.account)
    const target = await this.db.$transaction(async (tx) => {
      const user = await tx.user.findFirst({
        where: {
          account: input.account,
          role: 'STAFF',
          credential: null,
          memberships: { none: {} },
        },
        select: { id: true },
      })
      if (!user) return
      await tx.$queryRaw`SELECT set_config('mc.invitee',${user.id},true)`
      const invite = await tx.staffInvitation.findFirst({
        where: {
          recipientId: user.id,
          acceptedAt: null,
          revokedAt: null,
          expiresAt: { gt: new Date() },
        },
        orderBy: { createdAt: 'desc' },
      })
      if (invite) return { userId: user.id, tenantId: invite.tenantId, invitationId: invite.id }
    })
    const challengeId = randomUUID(),
      limits = expire()
    this.challenges.set(challengeId, {
      ...limits,
      target,
      otp: deliver(challengeId, limits.expires),
    })
    return { challengeId }
  }
  private async prepare(target: Target, password: string, proof: string | null) {
    const { name } = await this.db.organization.findUniqueOrThrow({
      where: { id: target.tenantId },
    })
    const enrollmentId = randomUUID(),
      { secret } = syntheticFactors()
    const credential = await prepareCredential(target.userId, { secret, password })
    this.pending.set(enrollmentId, { ...target, ...expire(), credential, proof, secret })
    return { organization: name, secret, enrollmentId }
  }
  @Post('setup')
  @ApiCreatedResponse({ type: StaffPairing })
  async setup(@Body() input: StaffSetup) {
    const item = this.attempt(input.challengeId, this.challenges.get(input.challengeId))
    if (!timingSafeEqual(item.otp, digest(input.code)) || !item.target)
      throw new UnauthorizedException()
    this.drop(input.challengeId)
    return this.prepare(item.target, input.password, null)
  }
  @Post('recover')
  @ApiCreatedResponse({ type: StaffPairing })
  async recover(@Body() input: StaffRecover) {
    this.throttle(input.account)
    const proof = digest(input.recoveryCode).toString('hex')
    const member = await this.db.membership.findFirst({
      where: {
        active: true,
        invitationId: { not: null },
        user: {
          account: input.account,
          role: 'STAFF',
          credential: { recoveryHashes: { has: proof } },
        },
      },
      orderBy: { createdAt: 'asc' },
      select: { userId: true, tenantId: true, invitationId: true },
    })
    if (!member?.invitationId) throw new UnauthorizedException()
    return this.prepare({ ...member, invitationId: member.invitationId }, input.password, proof)
  }
  @Post('confirm')
  @ApiCreatedResponse({ type: StaffCodes })
  async confirm(@Body() input: StaffConfirm) {
    const item = this.attempt(input.enrollmentId, this.pending.get(input.enrollmentId))
    const timestamp = Date.now()
    const delta = new TOTP({ secret: item.secret }).validate({
      token: input.code,
      timestamp,
      window: 1,
    })
    if (delta === null || delta > 0) throw new UnauthorizedException()
    this.drop(input.enrollmentId)
    const codes = Array.from({ length: 8 }, () => randomBytes(16).toString('hex'))
    const hashes = codes.map((c) => digest(c).toString('hex'))
    const {
      userId,
      tenantId,
      invitationId,
      proof,
      credential: { salt, passwordHash, sealedSecret },
    } = item
    await this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT set_config('mc.invitee',${userId},true)`
      const [row] = await tx.$queryRaw<
        { ok: boolean }[]
      >`SELECT public.pair_staff(${userId}::uuid,${invitationId}::uuid,${salt},${passwordHash},${sealedSecret},${Math.floor(timestamp / 30000) + delta}::integer,${hashes}::text[],${proof}::text) AS ok`
      if (!row?.ok) throw new UnauthorizedException()
      await tx.auditEvent.createMany({
        data: {
          actorId: userId,
          tenantId,
          action: proof ? 'auth.staff.recovered' : 'auth.staff.enrolled.' + invitationId,
        },
      })
    })
    return { codes }
  }
}
