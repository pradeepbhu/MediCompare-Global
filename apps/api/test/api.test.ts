import 'dotenv/config'
import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { TOTP } from 'otpauth'
import { syntheticFactors, prepareCredential } from '../src/staff-credentials'
import type { AuthController } from '../src/auth'
import { createApp } from '../src/app'
import { Database, requireDemo, setCaseScope } from '../src/database'
import type { CatalogController } from '../src/catalog'
import type { CaseController } from '../src/cases'

type Catalog = Awaited<ReturnType<CatalogController['catalog']>>
type Queue = Awaited<ReturnType<CaseController['list']>>
type Item = Queue['items'][number]

requireDemo()
const ownerUrl = process.env.DATABASE_URL
process.loadEnvFile('../../.local/api.env')
process.env.DATABASE_URL = process.env.API_DATABASE_URL ?? ''
requireDemo('mc_api')
const staffIds: string[] = []
let app: Awaited<ReturnType<typeof createApp>>, url: string, db: Database
let catalog: Catalog, patientId: string, delhi: string, lucknow: string, other: string
const token = randomBytes(32).toString('base64url')

async function request(method: string, path: string, auth?: string, body?: object, key?: string) {
  return fetch(url + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(auth ? { authorization: 'Bearer ' + auth } : {}),
      ...(key ? { 'Idempotency-Key': key } : {}),
    },
    body: body && JSON.stringify(body),
  })
}
async function staffFixture(template: string) {
  const source = await db.user.findUniqueOrThrow({
    where: { account: template, role: 'STAFF' },
    include: { memberships: { orderBy: { createdAt: 'asc' } } },
  })
  const id = randomUUID()
  const account = randomUUID()
  const factors = syntheticFactors()
  const credential = await prepareCredential(id, factors)
  const staff = await db.user.create({
    data: {
      id,
      account,
      name: 'Isolated staff',
      role: 'STAFF',
      memberships: {
        create: source.memberships.map(({ tenantId, configAccess, createdAt, teamAdmin }) => ({
          teamAdmin,
          tenantId,
          configAccess,
          createdAt,
        })),
      },
    },
    include: { memberships: { orderBy: { createdAt: 'asc' } } },
  })
  staffIds.push(id)
  await db.staffCredential.create({ data: credential })
  const otp = new TOTP({ secret: factors.secret })
  return { staff, otp, login: { account, password: factors.password, code: otp.generate() } }
}

async function signIn(account: string) {
  const response =
    account === 'patient'
      ? await request('POST', '/auth/demo', undefined, { account })
      : await request('POST', '/auth/login', undefined, (await staffFixture(account)).login)
  assert.equal(response.status, 201)
  const data = (await response.json()) as { token: string }
  return data.token
}
async function queue(auth: string) {
  const response = await request('GET', '/cases', auth)
  assert.equal(response.status, 200)
  return ((await response.json()) as Queue).items
}
function cityId(city: string) {
  return catalog.locations.find((l) => l.city === city)!.id
}
function details(origin = 'Delhi', destination = 'Delhi', type = 'OPD') {
  const offer = catalog.offers.find((o) => o.locationId === cityId(destination) && o.type === type)!
  return { offerId: offer.id, originId: cityId(origin), consent: true }
}
function update(id: string, auth: string, status: string, version = 1) {
  return request('PATCH', '/cases/' + id, auth, { status, version })
}

before(async () => {
  app = await createApp()
  await app.listen(0, '127.0.0.1')
  url = (await app.getUrl()) + '/v1'
  db = new Database({ datasourceUrl: ownerUrl })
  const [role] = await app.get(Database).$queryRaw<{ name: string }[]>`SELECT current_user AS name`
  assert.equal(role?.name, 'mc_api')
  catalog = (await (await request('GET', '/catalog')).json()) as Catalog
  delhi = await signIn('delhi')
  lucknow = await signIn('lucknow')
  other = await signIn('patient')
  const patient = await db.user.create({
    data: {
      role: 'PATIENT',
      account: randomUUID(),
      name: 'Isolated test',
      sessions: {
        create: {
          expiresAt: new Date(Date.now() + 60000),
          digest: createHash('sha256').update(token).digest('hex'),
        },
      },
    },
  })
  patientId = patient.id
})
after(async () => {
  if (patientId) {
    await db.$transaction(async (tx) => {
      await setCaseScope(tx, { userId: patientId, tenantId: null })
      await tx.careCase.deleteMany({ where: { patientId } })
      await tx.session.deleteMany({ where: { userId: patientId } })
      await tx.user.delete({ where: { id: patientId } })
    })
  }
  for (const auth of [delhi, lucknow, other])
    if (auth) await request('DELETE', '/auth/session', auth)
  if (staffIds.length) {
    const userId = { in: staffIds }
    const tenants = await db.membership.findMany({ where: { userId, teamAdmin: true } })
    for (const { tenantId } of tenants)
      await db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT set_config('mc.invite_tenant',${tenantId},true)`
        await tx.staffInvitation.deleteMany({ where: { issuerId: userId } })
      })
    await db.session.deleteMany({ where: { userId } })
    await db.membership.deleteMany({ where: { userId } })
    await db.user.deleteMany({ where: { id: userId } })
  }
  await db?.$disconnect()
  await app?.close()
})

test('public catalog allows discovery, excludes internal fields and preserves unknown prices', () => {
  assert.ok(catalog.offers.some((o) => o.priceMinor === null))
  assert.ok(catalog.offers.every((o) => !('tenantId' in o)))
  assert.ok(
    catalog.offers.filter(
      (o) => o.locationId === cityId('Delhi') && o.service === 'Cardiology consultation',
    ).length >= 2,
  )
})

test('anonymous, invented accounts, revoked sessions and privilege escalation denied', async () => {
  const response = await request('GET', '/cases')
  assert.equal(response.status, 401)
  assert.equal(
    ((await response.json()) as { requestId: string }).requestId,
    response.headers.get('x-request-id'),
  )
  assert.equal((await request('POST', '/auth/demo', undefined, { account: 'admin' })).status, 400)
  const session = await signIn('dubai')
  assert.equal((await request('GET', '/auth/session', session)).status, 200)
  assert.equal((await request('DELETE', '/auth/session', session)).status, 204)
  assert.equal((await request('GET', '/cases', session)).status, 401)
  assert.equal((await request('POST', '/cases', delhi, details(), randomUUID())).status, 403)
})

test('explicit consent, matching enabled routes, strict DTO and idempotency key required', async () => {
  for (const body of [
    { ...details(), consent: false },
    { ...details(), consent: 'true' },
    { ...details(), tenantId: randomUUID() },
    details('Delhi', 'Dubai'),
    details('Delhi', 'Bangkok'),
  ]) {
    assert.equal((await request('POST', '/cases', token, body, randomUUID())).status, 400)
  }
  assert.equal((await request('POST', '/cases', token, details())).status, 400)
})

test('local, intercity, interstate and international routes derive journey on server', async () => {
  for (const [origin, destination, type, journey] of [
    ['Delhi', 'Delhi', 'OPD', 'LOCAL'],
    ['Azamgarh', 'Lucknow', 'SURGERY', 'INTERCITY'],
    ['Delhi', 'Lucknow', 'OPD', 'INTERSTATE'],
    ['Nairobi', 'Delhi', 'OPD', 'INTERNATIONAL'],
    ['Dubai', 'Dubai', 'OPD', 'LOCAL'],
  ] as const) {
    const response = await request(
      'POST',
      '/cases',
      token,
      details(origin, destination, type),
      randomUUID(),
    )
    assert.equal(response.status, 201)
    const item = (await response.json()) as Item
    assert.equal(item.journey, journey)
    assert.equal((await update(item.id, token, 'WITHDRAWN')).status, 200)
  }
})

test('RLS defaults to no access and transaction-local scope clears on pooled reuse', async () => {
  const single = new Database({ datasourceUrl: process.env.DATABASE_URL + '?connection_limit=1' })
  try {
    assert.equal(await single.careCase.count(), 0)
    await single.$transaction(async (tx) => {
      const seeded = await tx.user.findUniqueOrThrow({ where: { account: 'patient' } })
      await setCaseScope(tx, { userId: seeded.id, tenantId: null })
      assert.ok((await tx.careCase.count()) > 0)
    })
    assert.equal(await single.careCase.count(), 0)
  } finally {
    await single.$disconnect()
  }
})

test('concurrent retries create once, scoped queue and transitions, revocation and outbox', async () => {
  const key = randomUUID()
  const results = await Promise.all(
    [1, 2].map(() => request('POST', '/cases', token, details(), key)),
  )
  const items = await Promise.all(
    results.map(async (r) => {
      assert.equal(r.status, 201)
      return (await r.json()) as Item
    }),
  )
  const id = items[0]!.id
  assert.equal(id, items[1]!.id)
  assert.equal(
    (await request('POST', '/cases', token, details('Delhi', 'Lucknow'), key)).status,
    409,
  )
  assert.ok((await queue(delhi)).some((i) => i.id === id))
  for (const auth of [other, lucknow]) assert.ok(!(await queue(auth)).some((i) => i.id === id))
  assert.equal((await update(id, other, 'WITHDRAWN')).status, 403)
  assert.equal((await update(id, lucknow, 'REVIEWING')).status, 404)
  assert.equal((await update(id, delhi, 'WITHDRAWN')).status, 403)
  assert.equal((await update(id, token, 'REVIEWING')).status, 403)
  assert.equal((await update(id, delhi, 'CONFIRMED')).status, 409)
  const changes = await Promise.all([1, 2].map(() => update(id, delhi, 'REVIEWING')))
  assert.deepEqual(changes.map((r) => r.status).sort(), [200, 409])
  assert.equal((await update(id, delhi, 'CONFIRMED', 2)).status, 200)
  assert.equal((await update(id, token, 'WITHDRAWN', 3)).status, 200)
  assert.ok(!(await queue(delhi)).some((i) => i.id === id))
  assert.equal((await update(id, delhi, 'REVIEWING', 4)).status, 404)
  assert.equal((await queue(token)).find((i) => i.id === id)?.status, 'WITHDRAWN')
  assert.equal(await db.outboxEvent.count({ where: { caseId: id } }), 4)
  assert.equal(await db.auditEvent.count({ where: { caseId: id } }), 4)
})

test('deactivating a membership invalidates access on the next request', async () => {
  const account = randomUUID()
  const secret = randomBytes(32).toString('base64url')
  const tenant = await db.organization.create({ data: { name: account } })
  const user = await db.user.create({ data: { role: 'STAFF', account, name: 'Isolated staff' } })
  try {
    const membership = await db.membership.create({
      data: { tenantId: tenant.id, userId: user.id },
    })
    await db.session.create({
      data: {
        userId: user.id,
        membershipId: membership.id,
        digest: createHash('sha256').update(secret).digest('hex'),
        expiresAt: new Date(Date.now() + 60000),
      },
    })
    assert.deepEqual(await queue(secret), [])
    await db.membership.update({ where: { id: membership.id }, data: { active: false } })
    assert.equal((await request('GET', '/cases', secret)).status, 401)
  } finally {
    await db.session.deleteMany({ where: { userId: user.id } })
    await db.membership.deleteMany({ where: { userId: user.id } })
    await db.user.delete({ where: { id: user.id } })
    await db.organization.delete({ where: { id: tenant.id } })
  }
})

test('demo config privileges are separate from case privileges', async () => {
  const reviewer = await signIn('delhi-reviewer')
  try {
    for (const [session, access] of [
      [delhi, 'draft'],
      [reviewer, 'review'],
      [lucknow, 'read'],
    ] as const) {
      const response = await request('GET', '/config', session)
      assert.equal(response.status, 200)
      assert.equal(((await response.json()) as { access: string }).access, access)
    }
    assert.equal((await request('GET', '/config', token)).status, 403)
    assert.equal((await request('GET', '/cases', reviewer)).status, 403)
    assert.equal((await update(randomUUID(), reviewer, 'REVIEWING')).status, 403)
    assert.equal((await request('POST', '/cases', reviewer, details(), randomUUID())).status, 403)
    for (const session of [reviewer, lucknow]) {
      assert.equal(
        (await request('POST', '/config', session, { brand: 'Example', expectedVersion: 0 }))
          .status,
        403,
      )
    }
    for (const session of [delhi, lucknow]) {
      assert.equal(
        (await request('PATCH', '/config', session, { version: 1, action: 'approve' })).status,
        403,
      )
    }
  } finally {
    await request('DELETE', '/auth/session', reviewer)
  }
})

test('brand publishing isolates tenants, checks versions, audits changes and re-reviews rollback', async () => {
  const tenant = await db.organization.create({ data: { name: randomUUID() } })
  const tenantId = tenant.id
  const userIds: string[] = []
  async function member(configAccess: 'draft' | 'review') {
    const session = randomBytes(32).toString('base64url')
    const user = await db.user.create({
      data: { role: 'STAFF', account: randomUUID(), name: 'Synthetic staff' },
    })
    userIds.push(user.id)
    const membership = await db.membership.create({
      data: { userId: user.id, tenantId, configAccess },
    })
    await db.session.create({
      data: {
        userId: user.id,
        membershipId: membership.id,
        digest: createHash('sha256').update(session).digest('hex'),
        expiresAt: new Date(Date.now() + 60000),
      },
    })
    return session
  }
  try {
    const writer = await member('draft'),
      reviewer = await member('review')
    const post = (body: object) => request('POST', '/config', writer, body)
    const action = (version: number, action: string) =>
      request('PATCH', '/config', reviewer, { version, action })
    const read = async (session: string) => {
      const response = await request('GET', '/config', session)
      assert.equal(response.status, 200)
      return (await response.json()) as {
        brand: string
        history: { brand: string; state: string; version: number }[]
      }
    }
    const original = await read(writer)
    const otherTenant = await read(lucknow)
    assert.equal(original.brand, 'MediCompare Global')
    assert.deepEqual(original.history, [])
    for (const invalid of [
      { brand: null },
      { brand: ' ' },
      { brand: '<html>' },
      { brand: 'A', tenantId: randomUUID() },
      { brand: 'A', restoreVersion: 1 },
      { restoreVersion: 1 },
      { brand: 'a'.repeat(61) },
      {},
    ]) {
      assert.equal((await post({ ...invalid, expectedVersion: 0 })).status, 400)
    }
    const competing = await Promise.all(
      [1, 2].map(() => post({ brand: ' First ', expectedVersion: 0 })),
    )
    assert.deepEqual(competing.map((r) => r.status).sort(), [201, 409])
    assert.equal((await action(1, 'publish')).status, 409)
    assert.equal((await post({ restoreVersion: 1, expectedVersion: 1 })).status, 400)
    const approvals = await Promise.all([1, 2].map(() => action(1, 'approve')))
    assert.deepEqual(approvals.map((r) => r.status).sort(), [200, 409])
    assert.equal((await read(writer)).brand, original.brand)
    assert.equal((await action(1, 'publish')).status, 200)
    assert.equal((await read(writer)).brand, 'First')
    assert.equal((await post({ brand: 'Second', expectedVersion: 1 })).status, 201)
    assert.equal((await action(1, 'approve')).status, 409)
    assert.equal((await action(2, 'approve')).status, 200)
    assert.equal((await action(2, 'publish')).status, 200)
    assert.equal((await post({ restoreVersion: 1, expectedVersion: 2 })).status, 201)
    const pending = await read(reviewer)
    assert.equal(pending.brand, 'Second')
    assert.deepEqual(pending.history[0], { brand: 'First', state: 'draft', version: 3 })
    assert.equal((await action(3, 'approve')).status, 200)
    assert.equal((await action(3, 'publish')).status, 200)
    assert.equal((await read(writer)).brand, 'First')
    assert.deepEqual(await read(lucknow), otherTenant)
    assert.equal(
      await db.auditEvent.count({ where: { tenantId, configVersion: { not: null } } }),
      9,
    )
    assert.equal(await db.configRevision.count(), 0)
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT set_config('mc.config_tenant',${tenantId},true)`
      assert.equal(await tx.configRevision.count(), 3)
      assert.equal(await tx.careCase.count(), 0)
      await tx.$queryRaw`SELECT set_config('mc.config_tenant',${randomUUID()},true)`
      assert.equal(await tx.configRevision.count(), 0)
    })
  } finally {
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT set_config('mc.config_tenant',${tenantId},true)`
      await tx.configRevision.deleteMany({ where: { tenantId } })
      await tx.session.deleteMany({ where: { userId: { in: userIds } } })
      await tx.membership.deleteMany({ where: { tenantId } })
      await tx.user.deleteMany({ where: { id: { in: userIds } } })
      await tx.organization.delete({ where: { id: tenantId } })
    })
  }
})

test('staff requires both factors and rejects stale codes, replay and excessive attempts', async () => {
  const { login, otp, staff } = await staffFixture('delhi')
  const post = (body: object) => request('POST', '/auth/login', undefined, body)
  assert.equal((await request('POST', '/auth/demo', undefined, { account: 'delhi' })).status, 400)
  assert.equal((await post({ ...login, code: undefined })).status, 400)
  assert.equal((await post({ ...login, tenantId: randomUUID() })).status, 400)
  assert.equal((await post({ ...login, account: randomUUID() })).status, 401)
  assert.equal((await post({ ...login, account: 'patient' })).status, 401)
  assert.equal((await post({ ...login, password: randomUUID() })).status, 401)
  let timestamp = Date.now() - 120000
  let stale = otp.generate({ timestamp })
  while (otp.validate({ token: stale, window: 2 }) !== null) {
    timestamp -= 30000
    stale = otp.generate({ timestamp })
  }
  assert.equal((await post({ ...login, code: stale })).status, 401)
  const current = { ...login, code: otp.generate() }
  const attempts = await Promise.all([post(current), post(current)])
  assert.deepEqual(attempts.map((r) => r.status).sort(), [201, 401])
  assert.equal((await post(current)).status, 401)
  assert.equal((await post(current)).status, 429)
  assert.equal(await db.session.count({ where: { userId: staff.id } }), 1)
})

test('only own active memberships are selectable, switching rotates once and preserves expiry', async () => {
  type Session = Awaited<ReturnType<AuthController['login']>>
  const { login, staff } = await staffFixture('regional')
  const [first, second] = staff.memberships
  assert.ok(first && second)
  const foreign = await db.membership.findFirstOrThrow({ where: { user: { account: 'delhi' } } })
  const inactive = await db.membership.create({
    data: {
      userId: staff.id,
      active: false,
      tenantId: (
        await db.membership.findFirstOrThrow({
          where: { user: { account: 'dubai' } },
        })
      ).tenantId,
    },
  })
  const response = await request('POST', '/auth/login', undefined, login)
  assert.equal(response.status, 201)
  const original = (await response.json()) as Session
  assert.equal(original.membershipId, first.id)
  assert.deepEqual(
    original.memberships.map((m) => m.id),
    [first.id, second.id],
  )
  assert.equal(original.user.organization, 'Indigo Grove Health')
  const switchTo = (membershipId: string) =>
    request('POST', '/auth/switch', original.token, { membershipId })
  assert.equal(
    (await request('POST', '/auth/switch', token, { membershipId: second.id })).status,
    403,
  )
  for (const id of [first.id, foreign.id, inactive.id, randomUUID()]) {
    assert.equal((await switchTo(id)).status, 403)
  }
  assert.equal(
    (
      await request('POST', '/auth/switch', original.token, {
        membershipId: second.id,
        tenantId: second.tenantId,
      })
    ).status,
    400,
  )
  const prior = await queue(original.token)
  assert.ok(prior.length && prior.every((item) => item.destination === 'Delhi'))
  const outcomes = await Promise.all([switchTo(second.id), switchTo(second.id)])
  assert.deepEqual(outcomes.map((r) => r.status).sort(), [201, 401])
  const rotated = (await outcomes.find((r) => r.status === 201)!.json()) as Session
  assert.equal(rotated.membershipId, second.id)
  assert.equal(rotated.user.organization, 'Asterwind Care')
  assert.ok(rotated.token !== original.token)
  assert.equal((await request('GET', '/cases', original.token)).status, 401)
  const next = await queue(rotated.token)
  assert.ok(next.length && next.every((item) => item.destination === 'Lucknow'))
  const sessions = await db.session.findMany({ where: { userId: staff.id } })
  assert.equal(sessions.length, 2)
  assert.deepEqual(sessions[0]!.expiresAt, sessions[1]!.expiresAt)
  assert.equal(
    await db.auditEvent.count({
      where: { actorId: staff.id, action: 'auth.switch', tenantId: second.tenantId },
    }),
    1,
  )
  await db.membership.update({ where: { id: second.id }, data: { active: false } })
  assert.equal((await request('GET', '/auth/session', rotated.token)).status, 401)
  assert.equal(
    (await request('POST', '/auth/switch', rotated.token, { membershipId: first.id })).status,
    401,
  )
})

test('discovery-only provider has no credentials and inactive staff cannot log in', async () => {
  assert.equal(await db.staffCredential.count({ where: { user: { account: 'bangkok' } } }), 0)
  const { login, staff } = await staffFixture('delhi')
  const userId = staff.id
  await db.membership.updateMany({ where: { userId }, data: { active: false } })
  assert.equal((await request('POST', '/auth/login', undefined, login)).status, 401)
  assert.equal(await db.session.count({ where: { userId } }), 0)
  const credential = await db.staffCredential.findUniqueOrThrow({ where: { userId } })
  assert.equal(credential.lastStep, -1)
})

test('account-wide logout includes other memberships and cannot race a rotation into a live session', async () => {
  const { staff, login } = await staffFixture('regional')
  const { token: current } = (await (
    await request('POST', '/auth/login', undefined, login)
  ).json()) as { token: string }
  const alternate = randomBytes(32).toString('base64url')
  await db.session.create({
    data: {
      digest: createHash('sha256').update(alternate).digest('hex'),
      userId: staff.id,
      membershipId: staff.memberships[1]!.id,
      expiresAt: new Date(Date.now() + 60000),
    },
  })
  assert.equal((await request('DELETE', '/auth/sessions', token)).status, 403)
  const [ended, rotated] = await Promise.all([
    request('DELETE', '/auth/sessions', current),
    request('POST', '/auth/switch', alternate, { membershipId: staff.memberships[0]!.id }),
  ])
  assert.equal(ended.status, 204)
  assert.ok([201, 401].includes(rotated.status))
  for (const auth of [current, alternate])
    assert.equal((await request('GET', '/auth/session', auth)).status, 401)
  assert.equal(await db.session.count({ where: { userId: staff.id, revokedAt: null } }), 0)
  assert.equal(
    await db.auditEvent.count({ where: { actorId: staff.id, action: 'auth.logout_all' } }),
    1,
  )
  assert.equal((await request('GET', '/auth/session', lucknow)).status, 200)
})

test('team administrators cannot see cases; invitations are recipient-bound, expiring, revocable and single-use', async () => {
  const admin = await signIn('delhi-admin')
  const { staff, login } = await staffFixture('dubai')
  const { token: recipient } = (await (
    await request('POST', '/auth/login', undefined, login)
  ).json()) as { token: string }
  const tenantId = (await db.membership.findFirstOrThrow({ where: { user: { account: 'delhi' } } }))
    .tenantId
  const invite = () => request('POST', '/invitations', admin, { account: staff.account })
  const get = async (auth: string) => {
    const res = await request('GET', '/invitations', auth)
    assert.equal(res.status, 200)
    const { items } = (await res.json()) as {
      items: { account: string; id: string; status: string }[]
    }
    return items.filter((i) => i.account === staff.account)
  }
  for (const resource of ['/cases', '/config'])
    assert.equal((await request('GET', resource, admin)).status, 403)
  assert.equal((await request('GET', '/invitations', token)).status, 403)
  assert.equal(
    (await request('POST', '/invitations', delhi, { account: staff.account })).status,
    403,
  )
  assert.equal(
    (await request('POST', '/invitations', admin, { account: staff.account, teamAdmin: true }))
      .status,
    400,
  )
  assert.deepEqual(
    (await Promise.all([invite(), invite()])).map((r) => r.status).sort(),
    [201, 409],
  )
  const first = (await get(recipient))[0]!
  assert.equal(first.status, 'pending')
  assert.equal((await get(admin))[0]?.id, first.id)
  assert.deepEqual(await get(lucknow), [])
  assert.equal(await db.staffInvitation.count(), 0)
  const accept = (id: string, who = recipient) =>
    request('POST', '/invitations/' + id + '/accept', who)
  const revoke = (id: string) => request('DELETE', '/invitations/' + id, admin)
  assert.equal((await accept(first.id, lucknow)).status, 404)
  assert.equal((await revoke(first.id)).status, 204)
  assert.equal((await accept(first.id)).status, 404)
  assert.equal((await invite()).status, 201)
  const expired = (await get(recipient))[0]!
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT set_config('mc.invite_tenant',${tenantId},true)`
    await tx.staffInvitation.update({
      where: { id: expired.id },
      data: { createdAt: new Date(Date.now() - 60000), expiresAt: new Date(Date.now() - 30000) },
    })
  })
  assert.equal((await accept(expired.id)).status, 404)
  assert.equal((await get(recipient)).find((i) => i.id === expired.id)?.status, 'expired')
  assert.equal((await invite()).status, 201)
  const last = (await get(recipient))[0]!
  assert.deepEqual(
    (await Promise.all([accept(last.id), accept(last.id)])).map((r) => r.status).sort(),
    [204, 404],
  )
  assert.equal((await revoke(last.id)).status, 404)
  const member = await db.membership.findUniqueOrThrow({
    where: { userId_tenantId: { userId: staff.id, tenantId } },
  })
  assert.equal(member.teamAdmin, false)
  assert.equal(member.configAccess, 'read')
  const switched = await request('POST', '/auth/switch', recipient, { membershipId: member.id })
  assert.equal(switched.status, 201)
  const { token: next } = (await switched.json()) as { token: string }
  assert.ok((await queue(next)).every((i) => i.destination === 'Delhi'))
  assert.equal((await invite()).status, 409)
  assert.equal(
    await db.auditEvent.count({ where: { action: 'invitation.accepted.' + last.id, tenantId } }),
    1,
  )
})

test('review is scoped to accepted grants, serialized, audited and revokes only target sessions', async () => {
  const admin = await signIn('delhi-admin')
  const { staff, login } = await staffFixture('dubai')
  const { token: original } = (await (
    await request('POST', '/auth/login', undefined, login)
  ).json()) as { token: string }
  const home = staff.memberships[0]!
  const sibling = randomBytes(32).toString('base64url')
  await db.session.create({
    data: {
      userId: staff.id,
      membershipId: home.id,
      expiresAt: new Date(Date.now() + 120000),
      digest: createHash('sha256').update(sibling).digest('hex'),
    },
  })
  const { staff: foreign, login: otherLogin } = await staffFixture('lucknow')
  await db.membership.update({
    where: { id: foreign.memberships[0]!.id },
    data: { teamAdmin: true },
  })
  const { token: outsider } = (await (
    await request('POST', '/auth/login', undefined, otherLogin)
  ).json()) as { token: string }
  const path = '/access-reviews'
  const list = async (who: string) => {
    const result = await request('GET', path, who)
    assert.equal(result.status, 200)
    const { items } = (await result.json()) as {
      items: {
        account: string
        id: string
        active: boolean
        history: { kind: string; occurred: string }[]
        reviewedAt: string | null
        revokedAt: string | null
      }[]
    }
    return items.find((row) => row.account === staff.account)
  }
  for (const who of [token, delhi, original])
    assert.equal((await request('GET', path, who)).status, 403)
  assert.equal((await request('GET', path)).status, 401)
  assert.equal(
    (await request('POST', '/invitations', admin, { account: staff.account })).status,
    201,
  )
  assert.equal(await list(admin), undefined)
  const inbox = (await (await request('GET', '/invitations', original)).json()) as {
    items: { id: string }[]
  }
  assert.equal(
    (await request('POST', '/invitations/' + inbox.items[0]!.id + '/accept', original)).status,
    204,
  )
  const row = (await list(admin))!
  assert.equal(row.reviewedAt, null)
  assert.equal(await list(outsider), undefined)
  const { token: joined } = (await (
    await request('POST', '/auth/switch', original, { membershipId: row.id })
  ).json()) as { token: string }
  assert.equal((await request('GET', '/cases', joined)).status, 200)
  const url = path + '/' + row.id
  const retain = { decision: 'retain', reviewedAt: null }
  const seeded = await db.membership.findFirstOrThrow({ where: { user: { account: 'delhi' } } })
  assert.equal((await request('POST', path + '/' + seeded.id, admin, retain)).status, 404)
  assert.equal((await request('POST', url, outsider, retain)).status, 404)
  assert.equal((await request('POST', url, joined, retain)).status, 403)
  for (const invalid of [
    { decision: 'retain' },
    { ...retain, decision: 'promote' },
    { ...retain, tenantId: seeded.tenantId },
    { ...retain, reviewedAt: 'invalid' },
  ])
    assert.equal((await request('POST', url, admin, invalid)).status, 400)
  const race = async (body: object) =>
    assert.deepEqual(
      (await Promise.all([1, 2].map(() => request('POST', url, admin, body))))
        .map((r) => r.status)
        .sort(),
      [204, 409],
    )
  await race(retain)
  const reviewed = (await list(admin))!
  assert.ok(reviewed.reviewedAt)
  assert.equal((await request('POST', url, admin, { ...retain, decision: 'revoke' })).status, 409)
  assert.equal((await request('GET', '/cases', joined)).status, 200)
  await race({ decision: 'revoke', reviewedAt: reviewed.reviewedAt })
  const end = (await list(admin))!
  assert.equal(end.active, false)
  assert.ok(end.revokedAt)
  assert.deepEqual(
    end.history.map((e) => e.kind),
    ['revoked', 'retained', 'accepted', 'invited'],
  )
  for (const event of end.history) {
    assert.deepEqual(Object.keys(event).sort(), ['kind', 'occurred'])
    assert.ok(Number.isFinite(Date.parse(event.occurred)))
  }
  const foreignHistory = await app.get(Database).$transaction(async (tx) => {
    await tx.$queryRaw`SELECT set_config('mc.invite_tenant',${seeded.tenantId},true)`
    const digest = createHash('sha256').update(outsider).digest('hex')
    return tx.$queryRaw`SELECT * FROM public.access_history(${digest},${row.id}::uuid)`
  })
  assert.deepEqual(foreignHistory, [])
  assert.equal((await request('GET', '/cases', joined)).status, 401)
  assert.equal((await request('GET', '/cases', sibling)).status, 200)
  assert.equal(
    (await request('POST', '/auth/switch', sibling, { membershipId: row.id })).status,
    403,
  )
  assert.equal(await db.session.count({ where: { membershipId: row.id, revokedAt: null } }), 0)
  for (const decision of ['retained', 'revoked'])
    assert.equal(
      await db.auditEvent.count({
        where: { tenantId: seeded.tenantId, action: 'membership.' + decision + '.' + row.id },
      }),
      1,
    )
})

test('individual patient factors prevent replay, staff login and shared demo access', async () => {
  const account = (await db.user.findUniqueOrThrow({ where: { id: patientId } })).account
  const factors = syntheticFactors()
  await db.patientCredential.create({ data: await prepareCredential(patientId, factors) })
  const input = {
    account,
    password: factors.password,
    code: new TOTP({ secret: factors.secret }).generate(),
  }
  assert.equal((await request('POST', '/auth/demo', undefined, { account })).status, 400)
  assert.equal((await request('POST', '/auth/login', undefined, input)).status, 401)
  const sign = () => request('POST', '/auth/patient', undefined, input)
  const attempts = await Promise.all([sign(), sign()])
  assert.deepEqual(attempts.map((a) => a.status).sort(), [201, 401])
  const session = (await attempts.find((a) => a.ok)!.json()) as {
    token: string
    membershipId: string | null
    memberships: unknown[]
  }
  assert.equal(session.membershipId, null)
  assert.deepEqual(session.memberships, [])
  const key = randomUUID()
  const res = await request('POST', '/cases', session.token, details(), key)
  assert.equal(res.status, 201)
  const { id } = (await res.json()) as { id: string }
  assert.ok((await queue(session.token)).some((c) => c.id === id))
  assert.ok(!(await queue(other)).some((c) => c.id === id))
  assert.equal((await update(id, other, 'WITHDRAWN')).status, 403)
  assert.equal((await request('GET', '/access-reviews', session.token)).status, 403)
  assert.equal((await request('DELETE', '/auth/sessions', other)).status, 403)
  assert.equal((await request('DELETE', '/auth/sessions', session.token)).status, 204)
  assert.equal((await request('GET', '/cases', session.token)).status, 401)
  assert.equal((await request('GET', '/cases', token)).status, 401)
  assert.equal((await request('GET', '/cases', other)).status, 200)
  assert.equal(
    await db.auditEvent.count({ where: { actorId: patientId, action: 'auth.logout_all' } }),
    1,
  )
})

test('shared history and scoped observers reject direct writes', async () => {
  assert.equal((await request('POST', '/cases', other, details(), randomUUID())).status, 403)
  const { staff, login } = await staffFixture('delhi')
  await db.membership.update({
    where: { id: staff.memberships[0]!.id },
    data: { caseReadOnly: true, configAccess: 'read' },
  })
  const res = await request('POST', '/auth/login', undefined, login)
  assert.equal(res.status, 201)
  const { token: observer } = (await res.json()) as { token: string }
  const items = await queue(observer)
  assert.ok(items.length > 0 && items.every((i) => i.destination === 'Delhi'))
  assert.equal((await update(items[0]!.id, observer, 'REVIEWING')).status, 403)
  assert.equal((await request('GET', '/access-reviews', observer)).status, 403)
})

test('local signup, authenticator confirmation, recovery rotation and session invalidation', async () => {
  const { readFileSync, existsSync } = await import('node:fs')
  const email = randomUUID() + '@example.test'
  const password = randomBytes(18).toString('hex')
  const post = (name: string, data: object) => request('POST', '/auth/' + name, undefined, data)
  const input = { email, password, consent: true }
  for (const invalid of [
    { ...input, role: 'STAFF' },
    { ...input, consent: false },
    { ...input, email: 'no-address' },
  ])
    assert.equal((await post('register', invalid)).status, 400)
  const registration = await post('register', input)
  assert.equal(registration.status, 201)
  const { challengeId } = (await registration.json()) as { challengeId: string }
  const path = '../../.local/otp/' + challengeId + '.json'
  const { code } = JSON.parse(readFileSync(path, 'utf8'))
  const verify = () => post('verify', { challengeId, code })
  assert.equal(
    (await post('verify', { challengeId, code: code === '000000' ? '111111' : '000000' })).status,
    401,
  )
  const verified = await verify()
  assert.equal(verified.status, 201)
  assert.equal(existsSync(path), false)
  assert.equal((await verify()).status, 401)
  type Setup = { secret: string; enrollmentId: string }
  const setup = (await verified.json()) as Setup
  const step = (s: Setup) =>
    new TOTP({ secret: s.secret }).generate({ timestamp: Date.now() - 30000 })
  const enroll = (s: Setup) => post('enroll', { enrollmentId: s.enrollmentId, code: step(s) })
  assert.equal(await db.user.count({ where: { account: email } }), 0)
  const confirmed = await enroll(setup)
  assert.equal(confirmed.status, 201)
  const user = await db.user.findUniqueOrThrow({ where: { account: email } })
  try {
    assert.equal(user.role, 'PATIENT')
    assert.equal((await enroll(setup)).status, 401)
    const { recoveryCodes } = (await confirmed.json()) as { recoveryCodes: string[] }
    assert.equal(new Set(recoveryCodes).size, 8)
    const cred = await db.patientCredential.findUniqueOrThrow({ where: { userId: user.id } })
    assert.ok(cred.emailVerifiedAt && cred.consentedAt && cred.consentVersion === 'local-v1')
    assert.ok(recoveryCodes.every((value) => !JSON.stringify(cred).includes(value)))
    const login = (s: Setup, pw: string) =>
      post('patient', {
        account: email,
        password: pw,
        code: new TOTP({ secret: s.secret }).generate(),
      })
    const signed = await login(setup, password)
    assert.equal(signed.status, 201)
    const { token: before } = (await signed.json()) as { token: string }
    const replacement = randomBytes(24).toString('hex')
    const recover = () =>
      post('recover', { email, password: replacement, recoveryCode: recoveryCodes[0] })
    const a = await recover(),
      b = await recover()
    assert.equal(a.status, 201)
    assert.equal(b.status, 201)
    assert.equal((await request('GET', '/auth/session', before)).status, 200)
    const next = (await a.json()) as Setup
    assert.equal((await enroll(next)).status, 201)
    assert.equal((await enroll((await b.json()) as Setup)).status, 401)
    assert.equal((await recover()).status, 401)
    assert.equal((await request('GET', '/auth/session', before)).status, 401)
    assert.equal((await login(setup, password)).status, 401)
    assert.equal((await login(next, replacement)).status, 201)
    assert.equal(
      await db.auditEvent.count({ where: { actorId: user.id, action: 'patient.recovered' } }),
      1,
    )
  } finally {
    await db.session.deleteMany({ where: { userId: user.id } })
    await db.user.delete({ where: { id: user.id } })
  }
})

test('custom invited role has one branch, no write privilege and no cross-tenant assignment', async () => {
  const admin = await signIn('delhi-admin')
  const get = async (auth: string) =>
    (await (await request('GET', '/invitations', auth)).json()) as {
      branches: { id: string; provider: string }[]
      items: { id: string; scope: string }[]
    }
  const { branches } = await get(admin)
  assert.equal(branches.length, 2)
  const branch = branches.find((b) => b.provider === 'Indigo Grove Hospital')!
  const foreign = await db.branch.findFirstOrThrow({
    where: { id: { notIn: branches.map((b) => b.id) } },
  })
  const input = { name: 'Observer ' + randomUUID(), branchId: branch.id, canReview: false }
  const path = '/invitations/roles'
  const base = { name: input.name, branchId: branch.id }
  for (const permissions of [
    undefined,
    [],
    ['case.review'],
    ['case.read', 'team.admin'],
    ['case.read', 'case.read'],
    null,
  ]) {
    assert.equal((await request('POST', path, admin, { ...base, permissions })).status, 400)
  }
  assert.equal(
    (await request('POST', path, admin, { ...input, permissions: ['case.read', 'case.review'] }))
      .status,
    400,
  )
  const review = await request('POST', path, admin, {
    ...base,
    name: 'Review ' + randomUUID(),
    permissions: ['case.review', 'case.read'],
  })
  assert.equal(review.status, 201)
  const reviewer = (await review.json()) as {
    id: string
    permissions: string[]
    canReview: boolean
  }
  assert.deepEqual(reviewer.permissions, ['case.read', 'case.review'])
  assert.equal(reviewer.canReview, true)
  assert.equal((await request('POST', path, delhi, input)).status, 403)
  assert.equal((await request('POST', path, admin, { ...input, branchId: foreign.id })).status, 404)
  assert.equal((await request('POST', path, admin, { ...input, teamAdmin: true })).status, 400)
  const created = await request('POST', path, admin, input)
  assert.equal(created.status, 201)
  const { id: caseRoleId, permissions } = (await created.json()) as {
    id: string
    permissions: string[]
  }
  assert.deepEqual(permissions, ['case.read'])
  assert.equal((await request('POST', path, admin, input)).status, 409)
  const { staff, login } = await staffFixture('dubai')
  const { token: recipient } = (await (
    await request('POST', '/auth/login', undefined, login)
  ).json()) as { token: string }
  assert.equal(
    (await request('POST', '/invitations', admin, { account: staff.account, caseRoleId })).status,
    201,
  )
  const retire = (key: string) => request('DELETE', path + '/' + caseRoleId, key)
  assert.equal((await retire(delhi)).status, 403)
  const decisions = await Promise.all([retire(admin), retire(admin)])
  assert.deepEqual(decisions.map((r) => r.status).sort(), [204, 404])
  assert.equal(
    await db.auditEvent.count({ where: { action: 'caseRole.retired.' + caseRoleId } }),
    1,
  )
  assert.equal(
    (await request('POST', '/invitations', admin, { account: 'new-' + randomUUID(), caseRoleId }))
      .status,
    404,
  )
  const invite = (await get(recipient)).items[0]!
  assert.ok(invite.scope.includes(branch.provider))
  assert.equal(
    (await request('POST', '/invitations/' + invite.id + '/accept', recipient)).status,
    204,
  )
  const member = await db.membership.findFirstOrThrow({ where: { userId: staff.id, caseRoleId } })
  assert.equal(member.caseReadOnly, true)
  const { token: access } = (await (
    await request('POST', '/auth/switch', recipient, { membershipId: member.id })
  ).json()) as { token: string }
  const rows = await queue(access)
  assert.ok(rows.length && rows.every((r) => r.provider === branch.provider))
  assert.equal((await update(rows[0]!.id, access, 'REVIEWING')).status, 403)
  // The all-device logout test revokes the original patient fixture session.
  const casePatient = randomBytes(32).toString('base64url')
  await db.session.create({
    data: {
      userId: patientId,
      digest: createHash('sha256').update(casePatient).digest('hex'),
      expiresAt: new Date(Date.now() + 60000),
    },
  })
  const listed = catalog.offers.find((o) => o.provider === branch.provider && o.type === 'OPD')!
  const createdCase = await request(
    'POST',
    '/cases',
    casePatient,
    { ...details(), offerId: listed.id },
    randomUUID(),
  )
  assert.equal(createdCase.status, 201)
  const own = (await createdCase.json()) as Item
  await app.get(Database).$transaction(async (tx) => {
    await setCaseScope(tx, { userId: staff.id, tenantId: member.tenantId, branchId: branch.id })
    await tx.$queryRaw`SELECT set_config('mc.case_role',${caseRoleId},true)`
    assert.equal(await tx.careCase.count({ where: { id: own.id } }), 1)
    assert.equal(
      (await tx.careCase.updateMany({ where: { id: own.id }, data: { status: 'REVIEWING' } }))
        .count,
      0,
    )
  })
  // Reassign only the isolated fixture to exercise live role resolution without a second login.
  await db.membership.update({
    where: { id: member.id },
    data: { caseRoleId: reviewer.id, caseReadOnly: false },
  })
  assert.equal((await update(own.id, access, 'REVIEWING')).status, 200)
  const otherOffer = catalog.offers.find(
    (o) => o.locationId === listed.locationId && o.provider !== branch.provider && o.type === 'OPD',
  )!
  const sibling = await request(
    'POST',
    '/cases',
    casePatient,
    { ...details(), offerId: otherOffer.id },
    randomUUID(),
  )
  assert.equal(sibling.status, 201)
  assert.equal((await update(((await sibling.json()) as Item).id, access, 'REVIEWING')).status, 404)
  assert.equal(await db.caseRole.count(), 0)
  await db.$transaction(async (tx) => {
    await setCaseScope(tx, { userId: staff.id, tenantId: member.tenantId, branchId: branch.id })
    assert.equal(await tx.careCase.count({ where: { offer: { branchId: { not: branch.id } } } }), 0)
  })
})

test('local OTP and signed provider proofs are single-use, tenant-free and bound to the linking session', async () => {
  const { readFileSync } = await import('node:fs')
  const post = (path: string, body: object, bearer?: string) =>
    request('POST', '/auth/identity/' + path, bearer, body)
  const address = randomUUID() + '@example.test'
  const phone = '+447700900' + String(Math.floor(Math.random() * 1000)).padStart(3, '0')
  async function proof(provider: string, contact: string, auth?: string) {
    const started = await post('start', { provider, address: contact }, auth)
    assert.equal(started.status, 201)
    const challenge = (await started.json()) as { challengeId: string; state: string }
    const { code } = JSON.parse(
      readFileSync('../../.local/otp/' + challenge.challengeId + '.json', 'utf8'),
    )
    const body = { ...challenge, code }
    assert.equal((await post('verify', { ...body, state: 'a'.repeat(43) }, auth)).status, 401)
    if (auth) assert.equal((await post('verify', body)).status, 401)
    const verified = await post('verify', body, auth)
    assert.equal(verified.status, 201)
    assert.equal((await post('verify', body, auth)).status, 401)
    return (await verified.json()) as { action: string; grant: string }
  }
  assert.equal((await post('start', { provider: 'mobile', address: '+1' })).status, 400)
  assert.equal((await post('start', { provider: 'google', address }, delhi)).status, 403)
  assert.equal((await post('start', { provider: 'apple', address }, other)).status, 403)
  const { grant, action } = await proof('google', address)
  assert.equal(action, 'signup')
  const payload = { grant, consent: true, password: randomBytes(16).toString('hex') }
  assert.equal((await post('signup', { ...payload, role: 'STAFF' })).status, 400)
  const setup = await post('signup', payload)
  assert.equal(setup.status, 201)
  assert.equal((await post('signup', payload)).status, 401)
  const { secret, enrollmentId } = (await setup.json()) as { secret: string; enrollmentId: string }
  const otp = new TOTP({ secret })
  const paired = await request('POST', '/auth/enroll', undefined, {
    enrollmentId,
    code: otp.generate({ timestamp: Date.now() - 30000 }),
  })
  assert.equal(paired.status, 201)
  const user = await db.user.findUniqueOrThrow({ where: { account: address } })
  try {
    assert.equal(user.role, 'PATIENT')
    assert.equal(await db.membership.count({ where: { userId: user.id } }), 0)
    assert.equal((await proof('apple', address)).action, 'link')
    assert.equal((await proof('email', address)).action, 'login')
    const google = await proof('google', address)
    assert.equal(google.action, 'login')
    const login = await post('login', { grant: google.grant, code: otp.generate() })
    assert.equal(login.status, 201)
    const { token: patient } = (await login.json()) as { token: string }
    assert.equal((await request('GET', '/access-reviews', patient)).status, 403)
    const mobile = await proof('mobile', phone, patient)
    assert.equal(mobile.action, 'link')
    const body = { grant: mobile.grant, code: otp.generate() }
    assert.equal((await post('link', body, other)).status, 403)
    await new Promise((resolve) => setTimeout(resolve, 30200 - (Date.now() % 30000)))
    body.code = otp.generate()
    assert.equal((await post('link', body, patient)).status, 204)
    assert.equal((await post('link', body, patient)).status, 401)
    assert.equal((await proof('mobile', phone)).action, 'login')
  } finally {
    await db.session.deleteMany({ where: { userId: user.id } })
    await db.user.delete({ where: { id: user.id } })
  }
})

// Keep this group independent of login throttling consumed by other suites.
describe('staff enrollment', () => {
  let originalUrl: string
  let pairingApp: Awaited<ReturnType<typeof createApp>>
  before(async () => {
    originalUrl = url
    pairingApp = await createApp()
    await pairingApp.listen(0, '127.0.0.1')
    url = (await pairingApp.getUrl()) + '/v1'
  })
  after(async () => {
    url = originalUrl
    await pairingApp?.close()
  })
  const post = (path: string, body: object) =>
    request('POST', '/auth/staff/' + path, undefined, body)
  async function fixture() {
    const admin = await signIn('delhi-admin')
    const account = 'new-' + randomUUID()
    const password = randomBytes(20).toString('hex')
    const invite = (auth: string) => request('POST', '/invitations', auth, { account })
    assert.equal((await invite(lucknow)).status, 403)
    assert.equal((await invite(admin)).status, 201)
    const user = await db.user.findUniqueOrThrow({ where: { account } })
    staffIds.push(user.id)
    const inbox = (await (await request('GET', '/invitations', admin)).json()) as {
      items: { id: string; account: string }[]
    }
    const invitation = inbox.items.find((i) => i.account === account)!
    async function start() {
      const { readFileSync } = await import('node:fs')
      const response = await post('start', { account })
      assert.equal(response.status, 201)
      const { challengeId } = (await response.json()) as { challengeId: string }
      const path = '../../.local/otp/' + challengeId + '.json'
      const { code } = JSON.parse(readFileSync(path, 'utf8')) as { code: string }
      const setup = (input = code) => post('setup', { challengeId, password, code: input })
      return { path, code, setup }
    }
    return { admin, account, password, invite, user, invitation, start }
  }
  type Proof = { secret: string; enrollmentId: string }
  test('invited staff pairing respects revocation, tenant scope and single-use recovery', async () => {
    const { admin, account, password, invite, user, invitation, start } = await fixture()
    async function prepare() {
      const { setup } = await start()
      const response = await setup()
      assert.equal(response.status, 201)
      assert.equal((await setup()).status, 401)
      return response.json() as Promise<Proof>
    }
    const confirm = ({ secret, enrollmentId }: Proof) =>
      post('confirm', {
        enrollmentId,
        code: new TOTP({ secret }).generate({ timestamp: Date.now() - 30000 }),
      })
    const foreign = await staffFixture('lucknow')
    await db.membership.updateMany({
      where: { userId: foreign.staff.id },
      data: { teamAdmin: true, configAccess: 'read' },
    })
    const signed = await request('POST', '/auth/login', undefined, foreign.login)
    assert.equal(signed.status, 201)
    const foreignToken = ((await signed.json()) as { token: string }).token
    assert.equal((await invite(foreignToken)).status, 409)
    assert.equal(
      (await request('DELETE', '/invitations/' + invitation.id, foreignToken)).status,
      404,
    )
    const rejected = await prepare()
    assert.equal((await request('DELETE', '/invitations/' + invitation.id, admin)).status, 204)
    assert.equal((await confirm(rejected)).status, 401)
    assert.equal((await invite(foreignToken)).status, 409)
    assert.equal(await db.staffCredential.count({ where: { userId: user.id } }), 0)
    assert.equal((await invite(admin)).status, 201)
    const valid = await prepare()
    const result = await confirm(valid)
    assert.equal(result.status, 201)
    assert.equal((await confirm(valid)).status, 401)
    const { codes } = (await result.json()) as { codes: string[] }
    assert.equal(new Set(codes).size, 8)
    const members = await db.membership.findMany({
      where: { userId: user.id },
      include: { tenant: true },
    })
    assert.equal(members.length, 1)
    assert.equal(members[0]?.tenant.name, 'Indigo Grove Health')
    assert.equal(members[0]?.teamAdmin, false)
    const login = await request('POST', '/auth/login', undefined, {
      account,
      password,
      code: new TOTP({ secret: valid.secret }).generate(),
    })
    assert.equal(login.status, 201)
    const auth = ((await login.json()) as { token: string }).token
    assert.equal((await request('GET', '/access-reviews', auth)).status, 403)
    const recovery = { account, password, recoveryCode: codes[0] }
    const proofs = await Promise.all(
      [0, 1].map(async () => {
        const r = await post('recover', recovery)
        assert.equal(r.status, 201)
        return r.json() as Promise<Proof>
      }),
    )
    const results = await Promise.all(proofs.map(confirm))
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 401])
    assert.equal((await request('GET', '/auth/session', auth)).status, 401)
    assert.equal((await post('recover', recovery)).status, 401)
    assert.equal(
      await db.auditEvent.count({ where: { actorId: user.id, action: 'auth.staff.recovered' } }),
      1,
    )
  })
  test('staff challenge expiry and lockout invalidate the local code before pairing', async (t) => {
    const { existsSync } = await import('node:fs')
    const { start, user } = await fixture()
    const first = await start()
    for (let i = 0; i < 5; i++)
      assert.equal((await first.setup(first.code === '000000' ? '111111' : '000000')).status, 401)
    assert.equal(existsSync(first.path), false)
    assert.equal((await first.setup()).status, 401)
    const second = await start()
    const future = Date.now() + 301000
    const clock = t.mock.method(Date, 'now', () => future)
    try {
      assert.equal((await second.setup()).status, 401)
      assert.equal(existsSync(second.path), false)
    } finally {
      clock.mock.restore()
    }
    assert.equal(await db.membership.count({ where: { userId: user.id } }), 0)
  })
})
