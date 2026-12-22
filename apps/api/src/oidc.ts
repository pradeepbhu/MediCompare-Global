import { createHash, randomBytes } from 'node:crypto'
import { createRemoteJWKSet, generateKeyPair, jwtVerify, SignJWT } from 'jose'
import { UnauthorizedException } from '@nestjs/common'

export type Social = 'google' | 'apple'
const providers = {
  google: {
    issuer: 'https://accounts.google.com',
    authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
    token: 'https://oauth2.googleapis.com/token',
    keys: 'https://www.googleapis.com/oauth2/v3/certs',
  },
  apple: {
    issuer: 'https://appleid.apple.com',
    authorize: 'https://appleid.apple.com/auth/authorize',
    token: 'https://appleid.apple.com/auth/token',
    keys: 'https://appleid.apple.com/auth/keys',
  },
}
const remoteKeys = {
  google: createRemoteJWKSet(new URL(providers.google.keys)),
  apple: createRemoteJWKSet(new URL(providers.apple.keys)),
}
const hash = (v: string) => createHash('sha256').update(v).digest('base64url')
const random = () => randomBytes(32).toString('base64url')
const localKeys = generateKeyPair('RS256')
export type Client = { clientId: string; clientSecret: string; redirectUri: string }

// Server-side, single-use authorization transaction. No client-supplied issuer, keys or redirect.
export class ProviderFlow {
  static configured(provider: Social, env: NodeJS.ProcessEnv = process.env) {
    const prefix = provider.toUpperCase()
    const clientId = env[prefix + '_CLIENT_ID']?.trim()
    const clientSecret = env[prefix + '_CLIENT_SECRET']?.trim()
    const redirectUri = env[prefix + '_REDIRECT_URI']?.trim()
    if (!clientId || !clientSecret || !redirectUri || !URL.canParse(redirectUri))
      throw new UnauthorizedException()
    const url = new URL(redirectUri)
    if (url.protocol !== 'https:' || url.username || url.password || url.hash || url.search)
      throw new UnauthorizedException()
    return new ProviderFlow(provider, { clientId, clientSecret, redirectUri })
  }
  readonly state = random()
  private readonly nonce = random()
  private readonly verifier = random()
  private readonly challenge = hash(this.verifier)
  private readonly expires = Date.now() + 300000
  private spent = false
  constructor(
    readonly provider: Social,
    private client?: Client,
  ) {}
  authorize() {
    if (
      !this.client ||
      !this.client.clientId ||
      !this.client.clientSecret ||
      !this.client.redirectUri.startsWith('https://')
    )
      throw new UnauthorizedException()
    const target = new URL(providers[this.provider].authorize)
    target.search = new URLSearchParams({
      client_id: this.client.clientId,
      redirect_uri: this.client.redirectUri,
      response_type: 'code',
      scope: 'openid email',
      state: this.state,
      nonce: this.nonce,
      code_challenge: this.challenge,
      code_challenge_method: 'S256',
      ...(this.provider === 'apple' ? { response_mode: 'form_post' } : {}),
    }).toString()
    return target.href
  }
  private consume(state: string) {
    if (this.spent || this.expires <= Date.now() || state !== this.state)
      throw new UnauthorizedException()
    this.spent = true
  }
  async callback(state: string, code: string) {
    this.consume(state)
    if (!this.client || !code || code.length > 4096) throw new UnauthorizedException()
    const { clientId, redirectUri, clientSecret } = this.client
    const provider = providers[this.provider]
    const response = await fetch(provider.token, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        code_verifier: this.verifier,
      }),
    })
    if (!response.ok) throw new UnauthorizedException()
    const { id_token } = (await response.json()) as { id_token?: string }
    if (!id_token) throw new UnauthorizedException()
    const { payload } = await jwtVerify(id_token, remoteKeys[this.provider], {
      algorithms: ['RS256'],
      issuer: provider.issuer,
      audience: clientId,
      requiredClaims: ['sub', 'exp', 'iat', 'nonce'],
      maxTokenAge: 600,
    })
    if (
      payload.nonce !== this.nonce ||
      !payload.sub ||
      !payload.email ||
      typeof payload.email !== 'string' ||
      (payload.email_verified !== true && payload.email_verified !== 'true') ||
      (payload.azp !== undefined && payload.azp !== clientId) ||
      (Array.isArray(payload.aud) && payload.aud.length > 1 && payload.azp !== clientId)
    )
      throw new UnauthorizedException()
    return {
      provider: this.provider,
      subject: hash(payload.sub),
      address: payload.email.toLowerCase(),
    }
  }
  async sandbox(state: string, address: string) {
    this.consume(state)
    if (
      this.client ||
      process.env.DEMO_MODE !== 'true' ||
      process.env.NODE_ENV === 'production' ||
      hash(this.verifier) !== this.challenge
    )
      throw new UnauthorizedException()
    const { privateKey, publicKey } = await localKeys
    const issuer = 'urn:medicompare:mock:' + this.provider
    const token = await new SignJWT({ email: address, nonce: this.nonce, email_verified: true })
      .setProtectedHeader({ alg: 'RS256' })
      .setAudience('mc-local')
      .setIssuer(issuer)
      .setIssuedAt()
      .setExpirationTime('60s')
      .setSubject(hash(issuer + address))
      .sign(privateKey)
    const { payload } = await jwtVerify(token, publicKey, {
      algorithms: ['RS256'],
      issuer,
      audience: 'mc-local',
      requiredClaims: ['exp', 'iat', 'sub', 'nonce'],
    })
    if (!payload.sub || payload.nonce !== this.nonce || payload.email !== address)
      throw new UnauthorizedException()
    return { provider: 'mock-' + this.provider, subject: payload.sub, address }
  }
}
