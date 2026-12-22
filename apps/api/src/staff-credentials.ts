import type { StaffCredential } from '@prisma/client'
import { createCipheriv, createDecipheriv, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { lstatSync, readFileSync } from 'node:fs'
import { Secret, TOTP } from 'otpauth'

export const keyPath = '../../.local/staff.key'

export function readPrivateFile(path: string) {
  const info = lstatSync(path)
  if (!info.isFile() || info.mode & 0o077) throw Error('Expected a private local file')
  return readFileSync(path)
}

export function syntheticFactors() {
  return {
    password: randomBytes(24).toString('base64url'),
    secret: new Secret({ size: 20 }).base32,
  }
}

function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 32, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (err, key) =>
      err ? reject(err) : resolve(key),
    )
  })
}

export async function prepareCredential(
  userId: string,
  factors: ReturnType<typeof syntheticFactors>,
) {
  const salt = randomBytes(16).toString('hex')
  const passwordHash = (await derive(factors.password, salt)).toString('hex')
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', readPrivateFile(keyPath), iv)
  cipher.setAAD(Buffer.from(userId))
  const data = Buffer.concat([cipher.update(factors.secret), cipher.final()])
  const sealedSecret = Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64')
  return { userId, salt, passwordHash, sealedSecret }
}

export async function verifyFactors(
  credential: StaffCredential | null,
  password: string,
  code: string,
) {
  // Always perform the password derivation, including for unknown accounts.
  const hash = await derive(password, credential?.salt ?? randomBytes(16).toString('hex'))
  if (!credential || !timingSafeEqual(hash, Buffer.from(credential.passwordHash, 'hex')))
    return null

  return verifyAuthenticator(credential, code)
}

export function verifyAuthenticator(credential: StaffCredential, code: string) {
  const blob = Buffer.from(credential.sealedSecret, 'base64')
  const cipher = createDecipheriv('aes-256-gcm', readPrivateFile(keyPath), blob.subarray(0, 12))
  cipher.setAAD(Buffer.from(credential.userId))
  cipher.setAuthTag(blob.subarray(12, 28))
  const secret = Buffer.concat([cipher.update(blob.subarray(28)), cipher.final()]).toString()
  const otp = new TOTP({ secret })
  const timestamp = Date.now()
  const delta = otp.validate({ token: code, timestamp, window: 1 })
  if (delta === null || delta > 0) return null
  return Math.floor(timestamp / (1000 * otp.period)) + delta
}
