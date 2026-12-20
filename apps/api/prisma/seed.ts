import 'dotenv/config'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import {
  keyPath,
  prepareCredential,
  readPrivateFile,
  syntheticFactors,
} from '../src/staff-credentials'
import type { GeoLocation } from '@prisma/client'
import { Database, recordCase, requireDemo, setCaseScope } from '../src/database'
import { journey } from '../src/journey'

const cities = [
  ['Delhi', 'Delhi', 'IN', 'India'],
  ['Lucknow', 'Uttar Pradesh', 'IN', 'India'],
  ['Azamgarh', 'Uttar Pradesh', 'IN', 'India'],
  ['Dubai', 'Dubai', 'AE', 'United Arab Emirates'],
  ['Bangkok', 'Bangkok', 'TH', 'Thailand'],
  ['Nairobi', 'Nairobi', 'KE', 'Kenya'],
] as const

// Synthetic display values only, expressed in major units here.
const branches = [
  [
    'delhi',
    'Indigo Grove Health',
    'Indigo Grove Hospital',
    'Delhi',
    'INR',
    [900, 245000, 750, 500],
  ],
  ['delhi', 'Indigo Grove Health', 'Indigo Grove North', 'Delhi', 'INR', [1100, 260000, 800, null]],
  [
    'lucknow',
    'Asterwind Care',
    'Asterwind Medical Centre',
    'Lucknow',
    'INR',
    [800, 220000, 650, 400],
  ],
  ['dubai', 'Palmglass Health', 'Palmglass Hospital', 'Dubai', 'AED', [350, null, 280, 190]],
  ['bangkok', 'Jade Kite Care', 'Jade Kite Hospital', 'Bangkok', 'THB', [1600, null, 1200, 650]],
] as const
const services = [
  ['Cardiology consultation', 'Cardiology', 'OPD'],
  ['Knee replacement', 'Orthopedics', 'SURGERY'],
  ['Dermatology consultation', 'Dermatology', 'OPD'],
  ['Eye exam', 'Ophthalmology', 'OPD'],
] as const

requireDemo()
const db = new Database()
async function seed() {
  const accounts = ['delhi', 'delhi-reviewer', 'lucknow', 'dubai', 'regional']
  const fixture = '../../.local/staff.json'
  mkdirSync('../../.local', { mode: 0o700, recursive: true })
  if (!existsSync(keyPath)) writeFileSync(keyPath, randomBytes(32), { mode: 0o600, flag: 'wx' })
  if (!existsSync(fixture)) {
    const factors = Object.fromEntries(accounts.map((account) => [account, syntheticFactors()]))
    writeFileSync(fixture, JSON.stringify(factors), { mode: 0o600, flag: 'wx' })
  }
  const factors: Record<string, ReturnType<typeof syntheticFactors>> = JSON.parse(
    readPrivateFile(fixture).toString(),
  )
  await db.$transaction(
    async (tx) => {
      const locations: Record<string, GeoLocation> = {}
      for (const [city, region, countryCode, country] of cities) {
        const key = { countryCode, region, city }
        locations[city] = await tx.geoLocation.upsert({
          where: { countryCode_region_city: key },
          update: {},
          create: { ...key, country },
        })
      }
      const patient = await tx.user.upsert({
        where: { account: 'patient' },
        update: {},
        create: { account: 'patient', name: 'Demo patient', role: 'PATIENT' },
      })
      await setCaseScope(tx, { userId: patient.id, tenantId: null })
      const regional = await tx.user.upsert({
        where: { account: 'regional' },
        update: {},
        create: { account: 'regional', name: 'Regional coordinator', role: 'STAFF' },
      })
      for (const [index, [account, name, provider, city, currency, prices]] of branches.entries()) {
        const tenant = await tx.organization.upsert({
          where: { name },
          update: {},
          create: { name },
        })
        const tenantId = tenant.id
        const staff = await tx.user.upsert({
          where: { account },
          update: {},
          create: { account, name: city + ' coordinator', role: 'STAFF' },
        })
        const member = { tenantId, userId: staff.id }
        const configAccess = account === 'delhi' ? 'draft' : 'read'
        await tx.membership.upsert({
          where: { userId_tenantId: member },
          update: { configAccess },
          create: { ...member, configAccess },
        })
        if (account === 'bangkok') {
          // The discovery-only provider has no sign-in, including on upgraded fixtures.
          await tx.session.updateMany({
            where: { userId: staff.id, revokedAt: null },
            data: { revokedAt: new Date() },
          })
          await tx.staffCredential.deleteMany({ where: { userId: staff.id } })
        }
        if (account === 'delhi' || account === 'lucknow') {
          const key = { tenantId, userId: regional.id }
          await tx.membership.upsert({
            where: { userId_tenantId: key },
            update: {},
            // PostgreSQL now() is identical for both rows in this transaction.
            create: { ...key, createdAt: new Date(regional.createdAt.valueOf() + index) },
          })
        }
        if (account === 'delhi') {
          const reviewer = await tx.user.upsert({
            where: { account: 'delhi-reviewer' },
            update: {},
            create: { account: 'delhi-reviewer', name: 'Delhi brand reviewer', role: 'STAFF' },
          })
          const key = { tenantId, userId: reviewer.id }
          await tx.membership.upsert({
            where: { userId_tenantId: key },
            update: { configAccess: 'review' },
            create: { ...key, configAccess: 'review' },
          })
        }
        const location = locations[city]!
        const languages =
          city === 'Dubai'
            ? ['Arabic', 'English']
            : city === 'Bangkok'
              ? ['Thai', 'English']
              : ['Hindi', 'English']
        const branch = await tx.branch.upsert({
          where: { provider },
          update: {},
          create: { provider, tenantId, locationId: location.id, languages },
        })
        const eligible = city !== 'Bangkok'
        for (const origin of Object.values(locations)) {
          if (
            !eligible ||
            (origin.countryCode !== location.countryCode &&
              !(origin.countryCode === 'KE' && location.countryCode === 'IN'))
          )
            continue
          for (const type of ['OPD', 'SURGERY'] as const) {
            const route = { originId: origin.id, destinationId: location.id, type }
            await tx.marketRoute.upsert({
              where: { originId_destinationId_type: route },
              update: {},
              create: { ...route, enabled: true },
            })
          }
        }
        for (const [i, [service, specialty, type]] of services.entries()) {
          const price = prices[i]
          const key = { branchId: branch.id, service, version: 1 }
          const offer = await tx.offer.upsert({
            where: { branchId_service_version: key },
            update: {},
            create: {
              ...key,
              tenantId,
              specialty,
              type,
              currency,
              eligible,
              priceMinor: price == null ? null : price * 100,
              inclusions:
                type === 'OPD' ? ['One outpatient visit'] : ['Procedure fee', 'Standard room'],
              exclusions: type === 'OPD' ? ['Tests', 'Medicines'] : ['Implant', 'Rehabilitation'],
            },
          })
          if (!eligible || i > 1) continue
          const idempotencyKey = '00000000-0000-4000-8000-0000000000' + index + i
          const patientId = patient.id
          if (
            await tx.careCase.findUnique({
              where: { patientId_idempotencyKey: { patientId, idempotencyKey } },
            })
          )
            continue
          const origin =
            city === 'Lucknow'
              ? locations.Azamgarh!
              : city === 'Delhi' && i === 1
                ? locations.Nairobi!
                : location
          const row = await tx.careCase.create({
            data: {
              tenantId,
              patientId,
              offerId: offer.id,
              originId: origin.id,
              journey: journey(origin, location),
              idempotencyKey,
              status: i === 1 ? 'REVIEWING' : 'REQUESTED',
              consentVersion: 'direct-v1',
            },
          })
          await recordCase(tx, patient.id, row)
        }
      }
      for (const account of accounts) {
        const user = await tx.user.findUniqueOrThrow({ where: { account, role: 'STAFF' } })
        const data = await prepareCredential(user.id, factors[account]!)
        await tx.staffCredential.upsert({
          where: { userId: user.id },
          create: data,
          // Preserve replay protection across seed runs.
          update: {
            salt: data.salt,
            passwordHash: data.passwordHash,
            sealedSecret: data.sealedSecret,
          },
        })
      }
    },
    { timeout: 30000 },
  )
}
seed().finally(() => db.$disconnect())
