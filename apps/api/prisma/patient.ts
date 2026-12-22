import 'dotenv/config'
import { existsSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { Database, requireDemo } from '../src/database'
import { syntheticFactors, prepareCredential, readPrivateFile } from '../src/staff-credentials'

requireDemo()
const db = new Database()
async function provision() {
  const account = 'patient-local'
  const file = '../../.local/patient.json'
  const existing = await db.user.findUnique({
    where: { account },
    include: { patientCredential: true },
  })
  if (existing) {
    if (existing.role !== 'PATIENT' || !existing.patientCredential || !existsSync(file))
      throw Error('Existing patient fixture requires manual review')
    readPrivateFile(file)
    return
  }
  const id = randomUUID()
  if (!existsSync(file))
    writeFileSync(file, JSON.stringify({ [account]: syntheticFactors() }), { mode: 0o600, flag: 'wx' })
  const factors = JSON.parse(readPrivateFile(file).toString())[account]
  const data = await prepareCredential(id, factors)
  await db.$transaction(async (tx) => {
    await tx.user.create({ data: { id, account, role: 'PATIENT', name: 'Local patient' } })
    await tx.patientCredential.create({ data })
    await tx.auditEvent.create({ data: { actorId: id, action: 'fixture.patient' } })
  })
}
provision().finally(() => db.$disconnect())
