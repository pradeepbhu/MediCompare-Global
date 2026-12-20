import 'dotenv/config'
import { after, before, test } from 'node:test'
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
        create: source.memberships.map(({ tenantId, configAccess, createdAt }) => ({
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
  assert.equal((await update(id, other, 'WITHDRAWN')).status, 404)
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
