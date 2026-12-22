import 'dotenv/config'
import { existsSync, writeFileSync, mkdirSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { Database, requireDemo } from '../src/database'
import { syntheticFactors, prepareCredential, readPrivateFile } from '../src/staff-credentials'

requireDemo()
const db = new Database()
async function provision() {
  const account = 'delhi-admin'
  const file = '../../.local/admin.json'
  const existing = await db.user.findUnique({
    where: { account },
    include: { credential: true, memberships: true },
  })
  const tenant = await db.organization.findUniqueOrThrow({ where: { name: 'Indigo Grove Health' } })
  if (existing) {
    if (
      !existing.credential ||
      !existing.memberships.some((m) => m.tenantId === tenant.id && m.teamAdmin) ||
      !existsSync(file)
    )
      throw Error(
        'Existing administrative identity or missing local fixture requires manual review',
      )
    return
  }
  mkdirSync('../../.local', { recursive: true, mode: 0o700 })
  if (!existsSync(file))
    writeFileSync(file, JSON.stringify({ [account]: syntheticFactors() }), {
      mode: 0o600,
      flag: 'wx',
    })
  const id = randomUUID()
  const factors = JSON.parse(readPrivateFile(file).toString())[account]
  const credential = await prepareCredential(id, factors)
  await db.$transaction(async (tx) => {
    await tx.user.create({
      data: {
        id,
        account,
        name: 'Delhi team administrator',
        role: 'STAFF',
        memberships: { create: { tenantId: tenant.id, teamAdmin: true } },
      },
    })
    await tx.staffCredential.create({ data: credential })
    await tx.auditEvent.create({
      data: { tenantId: tenant.id, actorId: id, action: 'fixture.team_admin' },
    })
  })
}
provision().finally(() => db.$disconnect())
