import 'dotenv/config'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { Database, requireDemo } from '../src/database'
import { prepareCredential, syntheticFactors } from '../src/staff-credentials'

// Only the Playwright parent receives the disposable credentials, via private IPC.
async function run() {
  requireDemo()
  if (!process.send) throw Error('Requires IPC')
  const db = new Database()
  const id = randomUUID()
  const account = 'review-' + id.slice(0, 12)
  const factors = syntheticFactors()
  const closed = once(process, 'disconnect')
  try {
    const { tenantId } = await db.membership.findFirstOrThrow({
      where: { user: { account: 'dubai' }, active: true, teamAdmin: false },
      orderBy: { createdAt: 'asc' },
    })
    const credential = await prepareCredential(id, factors)
    await db.$transaction(async (tx) => {
      await tx.user.create({
        data: {
          id,
          account,
          name: 'Access review test',
          role: 'STAFF',
          memberships: { create: { tenantId } },
        },
      })
      await tx.staffCredential.create({ data: credential })
    })
    try {
      if (process.connected) process.send({ account, ...factors })
      await closed
    } finally {
      await db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT set_config('mc.invitee',${id},true)`
        await tx.session.deleteMany({ where: { userId: id } })
        await tx.staffInvitation.deleteMany({ where: { recipientId: id } })
        await tx.membership.deleteMany({ where: { userId: id } })
        await tx.user.delete({ where: { id, account } })
      })
    }
  } finally {
    await db.$disconnect()
  }
}
run().catch(() => {
  console.error('Temporary browser staff setup or cleanup failed')
  process.exit(1)
})
