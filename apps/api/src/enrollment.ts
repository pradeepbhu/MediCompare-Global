import {
  Body,
  Headers,
  ForbiddenException,
  BadRequestException,
  ConflictException,
  HttpCode,
  Controller,
  HttpException,
  OnModuleDestroy,
  Post,
  UnauthorizedException,
} from '@nestjs/common'
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiCreatedResponse,
  ApiProperty,
} from '@nestjs/swagger'
import { isEmail, IsIn, Equals, IsEmail, IsString, IsUUID, Length, Matches } from 'class-validator'
import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { TOTP } from 'otpauth'
import { ProviderFlow } from './oidc'
import { active, AuthService, Credentials, issue } from './auth'
import { isPossiblePhoneNumber } from 'libphonenumber-js/max'
import { verifyAuthenticator } from './staff-credentials'
import { Database, requireDemo, type Tx } from './database'
import { prepareCredential, syntheticFactors } from './staff-credentials'

class IdentityInput {
  @ApiProperty({ example: 'member@example.test' })
  @IsEmail()
  @Matches(/^[a-z0-9._+-]{1,64}@example\.test$/)
  email!: string

  @ApiProperty({ writeOnly: true, minLength: 12, maxLength: 128 })
  @IsString()
  @Length(12, 128)
  @Matches(/\S/)
  password!: string
}
class Registration extends IdentityInput {
  @ApiProperty({ enum: [true] }) @Equals(true) consent!: true
}
class Recovery {
  @ApiProperty()
  @Matches(/^(?:[+]120255501[0-9]{2}|[+]447700900[0-9]{3}|[a-z0-9._+-]{1,64}@example\.test)$/)
  email!: string
  @ApiProperty({ writeOnly: true }) @IsString() @Length(12, 128) @Matches(/\S/) password!: string
  @ApiProperty({ writeOnly: true })
  @Matches(/^[a-f0-9]{32}$/)
  recoveryCode!: string
}
class Code {
  @ApiProperty({ writeOnly: true }) @Matches(/^[0-9]{6}$/) code!: string
}
class Challenge {
  @ApiProperty({ format: 'uuid' }) challengeId!: string
}
class Verify extends Code {
  @ApiProperty({ format: 'uuid' }) @IsUUID('4') challengeId!: string
}
class Confirm extends Code {
  @ApiProperty({ format: 'uuid' }) @IsUUID('4') enrollmentId!: string
}
class Setup {
  @ApiProperty({ format: 'uuid' }) enrollmentId!: string
  @ApiProperty() secret!: string
}
class Codes {
  @ApiProperty({ type: [String] }) recoveryCodes!: string[]
}
type Pending = {
  identity?: { provider: string; subject: string }
  email: string
  credential: Awaited<ReturnType<typeof prepareCredential>>
  secret: string
  proof: string | null
  expires: number
  remaining: number
  otp?: Buffer
}
const hash = (value: string) => createHash('sha256').update(value).digest()
export const inbox = process.env.MC_OTP_DIR ?? '../../.local/otp'

const emailPattern = /^[a-z0-9._+-]{1,64}@example\.test$/
const providers = ['email', 'mobile', 'google', 'apple']
class Start {
  @ApiProperty({ enum: providers }) @IsIn(providers) provider!: string
  @ApiProperty() @IsString() @Length(1, 77) address!: string
}
class IdentityChallenge extends Challenge {
  @ApiProperty() state!: string
}
class VerifyIdentity extends Verify {
  @ApiProperty() @IsString() @Length(43, 43) state!: string
}
class GrantResponse {
  @ApiProperty() grant!: string
  @ApiProperty({ enum: ['signup', 'login', 'link'] }) action!: string
}
class Redeem extends Code {
  @ApiProperty() @IsUUID('4') grant!: string
}
class Complete {
  @ApiProperty() @IsUUID('4') grant!: string
  @ApiProperty({ writeOnly: true }) @IsString() @Length(12, 128) @Matches(/\S/) password!: string
  @ApiProperty() @Equals(true) consent!: true
}
type IdentityAttempt = Start & {
  expires: number
  binding: string | null
  otp: Buffer
  state: string
  flow?: ProviderFlow
  remaining: number
}
type Grant = {
  address: string
  provider: string
  subject: string
  userId?: string
  binding: string | null
  action: string
  expires: number
}

export function deliver(id: string, expires: number) {
  const code = String(randomInt(1000000)).padStart(6, '0')
  mkdirSync(inbox, { recursive: true, mode: 0o700 })
  writeFileSync(inbox + '/' + id + '.json', JSON.stringify({ code, expires }), {
    mode: 0o600,
    flag: 'wx',
  })
  return hash(code)
}

@Controller('auth')
export class EnrollmentController implements OnModuleDestroy {
  constructor(
    private db: Database,
    private auth: AuthService,
  ) {}
  private challenges = new Map<string, IdentityAttempt>()
  private grants = new Map<string, Grant>()
  private removeChallenge(key: string) {
    if (this.challenges.delete(key)) rmSync(inbox + '/' + key + '.json', { force: true })
  }

  private pending = new Map<string, Pending>()
  private attempts: { email: string; time: number }[] = []
  private sweep = setInterval(() => {
    for (const [key, item] of this.challenges)
      if (item.expires <= Date.now()) this.removeChallenge(key)
    for (const [key, item] of this.grants) if (item.expires <= Date.now()) this.grants.delete(key)
    for (const [key, item] of this.pending) if (item.expires <= Date.now()) this.drop(key)
  }, 30000).unref()
  onModuleDestroy() {
    clearInterval(this.sweep)
    for (const key of this.challenges.keys()) this.removeChallenge(key)
    for (const key of this.pending.keys()) this.drop(key)
  }
  private drop(key: string) {
    if (this.pending.get(key)?.otp) rmSync(inbox + '/' + key + '.json', { force: true })
    this.pending.delete(key)
  }
  private throttle(email: string) {
    requireDemo('mc_api')
    const time = Date.now()
    this.attempts = this.attempts.filter((a) => time - a.time < 60000)
    if (
      this.attempts.length >= 24 ||
      this.pending.size + this.challenges.size + this.grants.size >= 100 ||
      this.attempts.filter((a) => a.email === email).length >= 5
    )
      throw new HttpException('Please retry later', 429)
    this.attempts.push({ email, time })
  }
  private take(key: string, mail: boolean) {
    const item = this.pending.get(key)
    if (!item || !!item.otp !== mail) throw new UnauthorizedException()
    if (item.expires <= Date.now() || --item.remaining <= 0) this.drop(key)
    if (item.expires <= Date.now()) throw new UnauthorizedException()
    return item
  }
  private async prepare(input: IdentityInput, id: string, proof: string | null): Promise<Pending> {
    const { secret } = syntheticFactors()
    const credential = await prepareCredential(id, { password: input.password, secret })
    return {
      credential,
      email: input.email,
      secret,
      proof,
      expires: Date.now() + 300000,
      remaining: 5,
    }
  }
  private setup(item: Pending) {
    const enrollmentId = randomUUID()
    this.pending.set(enrollmentId, {
      ...item,
      otp: undefined,
      expires: Date.now() + 300000,
      remaining: 5,
    })
    return { enrollmentId, secret: item.secret }
  }

  @Post('register')
  @ApiCreatedResponse({ type: Challenge })
  async register(@Body() input: Registration) {
    this.throttle(input.email)
    const item = await this.prepare(input, randomUUID(), null)
    const challengeId = randomUUID()
    this.pending.set(challengeId, { ...item, otp: deliver(challengeId, item.expires) })
    return { challengeId }
  }

  @Post('verify')
  @ApiCreatedResponse({ type: Setup })
  async verify(@Body() input: Verify) {
    const item = this.take(input.challengeId, true)
    if (!timingSafeEqual(item.otp!, hash(input.code))) throw new UnauthorizedException()
    this.drop(input.challengeId)
    if (await this.db.user.findUnique({ where: { account: item.email }, select: { id: true } }))
      throw new UnauthorizedException(
        'Unable to enroll. Try signing in or recovering your account.',
      )
    return this.setup(item)
  }

  @Post('recover')
  @ApiCreatedResponse({ type: Setup })
  async recover(@Body() input: Recovery) {
    this.throttle(input.email)
    const proof = hash(input.recoveryCode).toString('hex')
    const user = await this.db.patientCredential.findFirst({
      where: {
        user: { account: input.email, role: 'PATIENT' },
        OR: [{ emailVerifiedAt: { not: null } }, { phoneVerifiedAt: { not: null } }],
        recoveryHashes: { has: proof },
      },
      select: { userId: true },
    })
    const item = await this.prepare(input, user?.userId ?? randomUUID(), proof)
    if (!user) throw new UnauthorizedException()
    return this.setup(item)
  }

  @Post('enroll')
  @ApiCreatedResponse({ type: Codes })
  async confirm(@Body() input: Confirm) {
    const item = this.take(input.enrollmentId, false)
    const otp = new TOTP({ secret: item.secret })
    const timestamp = Date.now()
    const delta = otp.validate({ token: input.code, timestamp, window: 1 })
    if (delta === null || delta > 0) throw new UnauthorizedException()
    this.drop(input.enrollmentId)
    const step = Math.floor(timestamp / (1000 * otp.period)) + delta
    const recoveryCodes = Array.from({ length: 8 }, () => randomBytes(16).toString('hex'))
    const hashes = recoveryCodes.map((code) => hash(code).toString('hex'))
    const { userId, salt, passwordHash, sealedSecret } = item.credential
    await this.db.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<{ ok: boolean }[]>`
      SELECT public.enroll_patient(${userId}::uuid,${item.email},${salt},${passwordHash},
        ${sealedSecret},${step}::integer,${hashes}::text[],${item.proof}::text) AS ok`
      if (!row?.ok) throw new UnauthorizedException()
      if (!item.proof) {
        const identity = item.identity ?? {
          provider: 'email',
          subject: hash(item.email).toString('hex'),
        }
        const linked = await tx.patientIdentity.createMany({
          data: { userId, ...identity },
          skipDuplicates: true,
        })
        if (!linked.count) throw new ConflictException('Identity unavailable')
      }
    })
    return { recoveryCodes }
  }
  private async binding(header?: string) {
    if (!header) return null
    const actor = await this.auth.actor(header)
    if (actor.user.role !== 'PATIENT' || actor.sharedDemo) throw new ForbiddenException()
    return actor.digest
  }

  @Post('identity/start')
  @ApiCreatedResponse({ type: IdentityChallenge })
  async start(@Body() input: Start, @Headers('authorization') header?: string) {
    const { provider, address } = input
    const mobile = provider === 'mobile'
    if (
      mobile
        ? !/^\+(120255501\d{2}|447700900\d{3})$/.test(address) || !isPossiblePhoneNumber(address)
        : !isEmail(address) || !emailPattern.test(address)
    )
      throw new BadRequestException('Use a synthetic contact address')
    const binding = await this.binding(header)
    this.throttle(address)
    const flow =
      provider === 'google' || provider === 'apple' ? new ProviderFlow(provider) : undefined
    const state = flow?.state ?? randomBytes(32).toString('base64url')
    const challengeId = randomUUID()
    const expires = Date.now() + 300000
    const otp = deliver(challengeId, expires)
    this.challenges.set(challengeId, {
      provider,
      address,
      flow,
      state,
      binding,
      otp,
      remaining: 5,
      expires,
    })
    return { challengeId, state }
  }

  @Post('identity/verify')
  @ApiCreatedResponse({ type: GrantResponse })
  async verifyIdentity(@Body() input: VerifyIdentity, @Headers('authorization') header?: string) {
    const binding = await this.binding(header)
    const item = this.challenges.get(input.challengeId)
    if (
      !item ||
      item.binding !== binding ||
      item.expires <= Date.now() ||
      input.state !== item.state
    )
      throw new UnauthorizedException()
    const valid = timingSafeEqual(hash(input.code), item.otp)
    if (--item.remaining === 0 || valid) this.removeChallenge(input.challengeId)
    if (!valid) throw new UnauthorizedException()
    const { address } = item
    const identity = item.flow
      ? await item.flow.sandbox(item.state, address)
      : { provider: item.provider, subject: hash(address).toString('hex') }
    const { provider, subject } = identity
    const linked = await this.db.patientIdentity.findUnique({
      where: { provider_subject: { provider, subject } },
    })
    const user = await this.db.user.findUnique({
      where: { account: address },
      select: {
        id: true,
        patientCredential: { select: { emailVerifiedAt: true, phoneVerifiedAt: true } },
      },
    })
    const primary =
      (provider === 'email' && user?.patientCredential?.emailVerifiedAt) ||
      (provider === 'mobile' && user?.patientCredential?.phoneVerifiedAt)
    const userId = linked?.userId ?? (primary ? user?.id : undefined)
    const action = binding ? 'link' : userId ? 'login' : user ? 'link' : 'signup'
    const grant = randomUUID()
    this.grants.set(grant, {
      address,
      provider,
      subject,
      userId,
      binding,
      action,
      expires: Date.now() + 120000,
    })
    return { grant, action }
  }
  private consumeGrant(id: string, action: string, binding: string | null) {
    const item = this.grants.get(id)
    if (!item || item.expires <= Date.now() || item.action !== action || item.binding !== binding)
      throw new UnauthorizedException()
    this.grants.delete(id)
    return item
  }

  @Post('identity/signup')
  @ApiCreatedResponse({ type: Setup })
  async complete(@Body() input: Complete) {
    const { address, provider, subject } = this.consumeGrant(input.grant, 'signup', null)
    const item = await this.prepare(
      { email: address, password: input.password },
      randomUUID(),
      null,
    )
    return this.setup({ ...item, identity: { provider, subject } })
  }

  private async authenticate(tx: Tx, userId: string, code: string) {
    const credential = await tx.patientCredential.findUnique({ where: { userId } })
    const step = credential && verifyAuthenticator(credential, code)
    if (!credential || step === null) throw new UnauthorizedException()
    const result = await tx.patientCredential.updateMany({
      where: { userId, passwordHash: credential.passwordHash, lastStep: { lt: step } },
      data: { lastStep: step },
    })
    if (!result.count) throw new UnauthorizedException()
    const user = await tx.user.findUnique({
      where: { id: userId, role: 'PATIENT' },
      include: active,
    })
    if (!user || user.memberships.length || user.account === 'patient')
      throw new UnauthorizedException()
    return user
  }

  @Post('identity/login')
  @ApiCreatedResponse({ type: Credentials })
  async identityLogin(@Body() input: Redeem) {
    const { userId } = this.consumeGrant(input.grant, 'login', null)
    if (!userId) throw new UnauthorizedException()
    return this.db.$transaction(async (tx) =>
      issue(tx, await this.authenticate(tx, userId, input.code), null, 'auth.login'),
    )
  }

  @ApiBearerAuth()
  @Post('identity/link')
  @HttpCode(204)
  @ApiNoContentResponse()
  async link(@Body() input: Redeem, @Headers('authorization') header: string) {
    const binding = await this.binding(header)
    if (!binding) throw new UnauthorizedException()
    const { address, provider, subject } = this.consumeGrant(input.grant, 'link', binding)
    await this.db.$transaction(async (tx) => {
      const { actor } = await this.auth.session(header, tx)
      const user = await this.authenticate(tx, actor.userId, input.code)
      await this.auth.session(header, tx)
      if (await tx.user.count({ where: { account: address, id: { not: user.id } } }))
        throw new ConflictException('Identity unavailable')
      const result = await tx.patientIdentity.createMany({
        data: { provider, subject, userId: user.id },
        skipDuplicates: true,
      })
      if (!result.count) throw new ConflictException('Identity unavailable')
      await tx.auditEvent.createMany({
        data: { actorId: user.id, action: 'patient.link.' + provider },
      })
    })
  }
}
