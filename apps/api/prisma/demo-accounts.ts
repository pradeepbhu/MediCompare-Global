import 'dotenv/config'
import { randomUUID } from 'node:crypto'
import { existsSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import type { Prisma, StaffCredential } from '@prisma/client'
import { TOTP } from 'otpauth'
import { Database, requireDemo, setCaseScope } from '../src/database'
import {
  prepareCredential,
  readPrivateFile,
  syntheticFactors,
  verifyFactors,
} from '../src/staff-credentials'

type Factors = ReturnType<typeof syntheticFactors>
const fixtureFile = '../../.local/demo-accounts.json'
const documentation = '../../DEMO_CREDENTIALS.local.md'
const delhi = 'Indigo Grove Health'
const lucknow = 'Asterwind Care'

const additions = [
  {
    account: 'desk-observer',
    name: 'Delhi case observer',
    tenant: delhi,
    active: true,
    revoked: false,
    caseReadOnly: true,
  },
  {
    account: 'desk-suspended',
    name: 'Suspended Delhi coordinator',
    tenant: delhi,
    active: false,
    revoked: false,
    caseReadOnly: false,
  },
  {
    account: 'desk-revoked',
    name: 'Revoked Delhi coordinator',
    tenant: delhi,
    active: false,
    revoked: true,
    caseReadOnly: false,
  },
  {
    account: 'desk-invitee',
    name: 'Lucknow coordinator with Delhi invitation',
    tenant: lucknow,
    active: true,
    revoked: false,
    caseReadOnly: false,
  },
]
const inventory = [
  {
    account: 'patient',
    name: 'Shared demonstration patient',
    section: 'Marketplace and patient accounts',
    file: null,
  },
  {
    account: 'patient-local',
    name: 'Individual patient',
    section: 'Marketplace and patient accounts',
    file: '../../.local/patient.json',
  },
  {
    account: 'delhi',
    name: 'Hospital coordinator and brand author',
    section: 'Hospital and clinic ERP',
    file: '../../.local/staff.json',
  },
  {
    account: 'delhi-admin',
    name: 'Hospital team administrator',
    section: 'Hospital and clinic ERP',
    file: '../../.local/admin.json',
  },
  {
    account: 'delhi-reviewer',
    name: 'Independent brand reviewer',
    section: 'Hospital and clinic ERP',
    file: '../../.local/staff.json',
  },
  {
    account: 'lucknow',
    name: 'Hospital coordinator',
    section: 'Hospital and clinic ERP',
    file: '../../.local/staff.json',
  },
  {
    account: 'dubai',
    name: 'Hospital coordinator',
    section: 'Hospital and clinic ERP',
    file: '../../.local/staff.json',
  },
  {
    account: 'regional',
    name: 'Multi-organization coordinator',
    section: 'Custom roles',
    file: '../../.local/staff.json',
  },
  {
    account: 'desk-observer',
    name: 'Case observer',
    section: 'Custom roles',
    file: fixtureFile,
  },
  {
    account: 'desk-invitee',
    name: 'Coordinator with pending invitation',
    section: 'Negative security testing accounts',
    file: fixtureFile,
  },
  {
    account: 'desk-suspended',
    name: 'Suspended coordinator',
    section: 'Negative security testing accounts',
    file: fixtureFile,
  },
  {
    account: 'desk-revoked',
    name: 'Revoked coordinator',
    section: 'Negative security testing accounts',
    file: fixtureFile,
  },
]
const include = {
  credential: true,
  patientCredential: true,
  memberships: {
    include: { tenant: { include: { branches: true } } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  },
} satisfies Prisma.UserInclude
type Account = Prisma.UserGetPayload<{ include: typeof include }>
type Member = Account['memberships'][number]
type Entry = (typeof inventory)[number]

function factorsFor(entry: Entry): Factors | null {
  if (!entry.file) return null
  const factors = JSON.parse(readPrivateFile(entry.file).toString())[entry.account] as
    Factors | undefined
  if (!factors?.password || !factors.secret)
    throw Error('Missing private fixture for ' + entry.account)
  return factors
}

function currentCode(factors: Factors) {
  return new TOTP({ secret: factors.secret }).generate()
}

function expect(condition: unknown, message: string): asserts condition {
  if (!condition) throw Error(message)
}

requireDemo()
const db = new Database()

async function provision() {
  const existing = await db.user.findMany({
    where: { account: { in: additions.map((a) => a.account) } },
  })
  if (!existsSync(fixtureFile)) {
    expect(!existing.length, 'Existing demo accounts need their original private factors')
    writeFileSync(
      fixtureFile,
      JSON.stringify(Object.fromEntries(additions.map((a) => [a.account, syntheticFactors()]))),
      {
        mode: 0o600,
        flag: 'wx',
      },
    )
  }
  const factors = JSON.parse(readPrivateFile(fixtureFile).toString()) as Record<string, Factors>
  await db.$transaction(
    async (tx) => {
      // Serialize repeated provisioning without overwriting earlier credentials or access decisions.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('medicompare.local.demo-accounts',0))`
      const organizations = await tx.organization.findMany({
        where: { name: { in: [delhi, lucknow] } },
      })
      const tenantId = (name: string) => {
        const tenant = organizations.find((o) => o.name === name)
        expect(tenant, 'Run the local base setup first')
        return tenant.id
      }
      const issuer = await tx.user.findUnique({
        where: { account: 'delhi-admin' },
        include: { memberships: true },
      })
      expect(
        issuer?.memberships.some((m) => m.tenantId === tenantId(delhi) && m.active && m.teamAdmin),
        'Delhi team administrator is unavailable',
      )
      for (const fixture of additions) {
        const current = await tx.user.findUnique({
          where: { account: fixture.account },
          include,
        })
        const factor = factors[fixture.account]
        expect(factor, 'Missing private fixture for ' + fixture.account)
        if (current) {
          expect(
            current.role === 'STAFF' && current.credential && current.name === fixture.name,
            'Existing account requires review: ' + fixture.account,
          )
          expect(
            (await verifyFactors(current.credential, factor.password, currentCode(factor))) !==
              null,
            'Local factors have changed: ' + fixture.account,
          )
          continue
        }
        const id = randomUUID()
        const org = tenantId(fixture.tenant)
        const stamp = fixture.revoked ? new Date() : null
        await tx.user.create({
          data: {
            id,
            account: fixture.account,
            name: fixture.name,
            role: 'STAFF',
            memberships: {
              create: {
                tenantId: org,
                active: fixture.active,
                caseReadOnly: fixture.caseReadOnly,
                revokedAt: stamp,
                reviewedAt: stamp,
              },
            },
          },
        })
        await tx.staffCredential.create({
          data: await prepareCredential(id, factor),
        })
        await tx.auditEvent.create({
          data: { tenantId: org, actorId: id, action: 'fixture.demo_account' },
        })
        if (fixture.account === 'desk-invitee') {
          expect(issuer, 'Delhi invitation issuer is unavailable')
          const target = tenantId(delhi)
          await tx.$queryRaw`SELECT set_config('mc.invite_tenant',${target},true), set_config('mc.invitee','',true)`
          const inviteId = randomUUID()
          await tx.$executeRaw`INSERT INTO "StaffInvitation"(id,"tenantId","issuerId","recipientId","expiresAt")
          VALUES (${inviteId}::uuid,${target}::uuid,${issuer.id}::uuid,${id}::uuid,
          (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') + interval '24 hours')`
          await tx.auditEvent.create({
            data: {
              tenantId: target,
              actorId: issuer.id,
              action: 'invitation.created.' + inviteId,
            },
          })
        }
      }
    },
    { timeout: 30000 },
  )
}

function grants(member: Member) {
  if (!member.active) return 'None (inactive membership)'
  if (member.teamAdmin) return 'Team invitation management and accepted coordinator access reviews'
  if (member.configAccess === 'review') return 'Brand read, approve and publish'
  return [
    'Tenant case read',
    ...(member.caseReadOnly ? [] : ['case review']),
    member.configAccess === 'draft' ? 'brand read, draft and restore' : 'brand read',
    'own invitation inbox',
  ].join(', ')
}

function membershipStatus(member: Member) {
  return member.revokedAt ? 'Revoked' : member.active ? 'Active' : 'Suspended'
}

async function invitationDescription(account: Account) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT set_config('mc.invite_tenant','',true), set_config('mc.invitee',${account.id},true)`
    const invitations = await tx.staffInvitation.findMany({
      where: { recipientId: account.id },
    })
    const organizations = await tx.organization.findMany()
    return invitations.map((invitation) => {
      const status = invitation.acceptedAt
        ? 'accepted'
        : invitation.revokedAt
          ? 'revoked'
          : invitation.expiresAt <= new Date()
            ? 'expired'
            : 'pending'
      const organization = organizations.find((o) => o.id === invitation.tenantId)
      return `${organization?.name} (${invitation.tenantId}), ${status}, expires ${invitation.expiresAt.toISOString()}`
    })
  })
}

async function fetchApi(method: string, path: string, token?: string, body?: unknown) {
  return fetch('http://127.0.0.1:4000/v1' + path, {
    method,
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
    headers: {
      ...(token ? { authorization: 'Bearer ' + token } : {}),
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  })
}

async function status(
  method: string,
  path: string,
  expected: number,
  token?: string,
  body?: unknown,
) {
  const response = await fetchApi(method, path, token, body)
  expect(
    response.status === expected,
    `${method} ${path.replace(/\/[0-9a-f-]{36}/g, '/{id}')} expected ${expected}, received ${response.status}`,
  )
  return response
}

async function freshCode(factors: Factors, credential: StaffCredential) {
  const step = Math.floor(Date.now() / 30000)
  if (credential.lastStep >= step) {
    expect(credential.lastStep === step, 'Fixture time step is ahead of the local clock')
    await delay((step + 1) * 30000 - Date.now() + 100)
  }
  return currentCode(factors)
}

async function allowedCaseIds(account: Account, member?: Member) {
  return db.$transaction(async (tx) => {
    await setCaseScope(tx, {
      userId: account.id,
      tenantId: member?.tenantId ?? null,
    })
    return tx.careCase.findMany({
      where: member ? { tenantId: member.tenantId, revokedAt: null } : { patientId: account.id },
      select: { id: true },
    })
  })
}

type SessionView = {
  user: { role: string; organization: string | null }
  membershipId: string | null
  memberships: {
    id: string
    organization: string
    teamAdmin: boolean
    configAccess: string
    caseReadOnly: boolean
  }[]
}

async function verify(account: Account, factors: Factors | null) {
  const active = account.memberships.filter((m) => m.active && !m.revokedAt)
  let membership = active[0]
  const credential = account.credential ?? account.patientCredential
  const denied = account.role === 'STAFF' && !active.length
  let token: string | undefined
  try {
    if (factors) {
      expect(credential, 'Account has no credential')
      const code = await freshCode(factors, credential)
      const response = await status(
        'POST',
        account.role === 'STAFF' ? '/auth/login' : '/auth/patient',
        denied ? 401 : 201,
        undefined,
        { account: account.account, password: factors.password, code },
      )
      if (denied) return 'Verified denied login (401, inactive membership)'
      token = ((await response.json()) as { token: string }).token
    } else {
      const response = await status('POST', '/auth/demo', 201, undefined, {
        account: account.account,
      })
      token = ((await response.json()) as { token: string }).token
    }
    expect(token, 'Sign-in issued no session')
    const foreign = await db.membership.findFirstOrThrow({
      where: { userId: { not: account.id }, active: true },
    })
    await status('POST', '/auth/switch', 403, token, {
      membershipId: foreign.id,
    })
    async function checkScope() {
      const session = (await (
        await status('GET', '/auth/session', 200, token)
      ).json()) as SessionView
      expect(
        session.user.role === account.role &&
          session.user.organization === (membership?.tenant.name ?? null) &&
          session.membershipId === (membership?.id ?? null),
        'Incorrect session identity or organization',
      )
      expect(session.memberships.length === active.length, 'Incorrect membership count')
      for (const member of active) {
        const view = session.memberships.find((m: { id: string }) => m.id === member.id)
        expect(
          view &&
            view.organization === member.tenant.name &&
            view.teamAdmin === member.teamAdmin &&
            view.configAccess === member.configAccess &&
            view.caseReadOnly === member.caseReadOnly,
          'Incorrect session membership permissions',
        )
      }
      const caseAllowed =
        account.role === 'PATIENT' ||
        (membership && !membership.teamAdmin && membership.configAccess !== 'review')
      const queue = await status('GET', '/cases', caseAllowed ? 200 : 403, token)
      if (caseAllowed) {
        const allowed = await allowedCaseIds(account, membership)
        const items = ((await queue.json()) as { items: { id: string }[] }).items
        expect(
          items.every((item) => allowed.some((row) => item.id === row.id)),
          'Case scope contains foreign records',
        )
        expect(!allowed.length || items.length > 0, 'Case queue unexpectedly empty')
        if (membership?.caseReadOnly || account.account === 'patient') {
          const row = items[0]
          expect(row, 'Observer requires a synthetic case in the queue')
          // Deliberately stale version prevents writes even if authorization regresses.
          await status('PATCH', '/cases/' + row.id, 403, token, {
            status: account.account === 'patient' ? 'WITHDRAWN' : 'REVIEWING',
            version: 2147483647,
          })
        }
      }
      const config = await status(
        'GET',
        '/config',
        membership && !membership.teamAdmin ? 200 : 403,
        token,
      )
      if (membership && !membership.teamAdmin) {
        expect(
          ((await config.json()) as { access: string }).access === membership.configAccess,
          'Incorrect configuration access',
        )
        if (membership.configAccess !== 'draft')
          await status('POST', '/config', 403, token, {
            expectedVersion: 2147483646,
            brand: 'Rejected fixture probe',
          })
      }
      const invitations = await status('GET', '/invitations', membership ? 200 : 403, token)
      if (membership) {
        const inbox = (await invitations.json()) as {
          admin: boolean
          items: { organization: string; status: string }[]
        }
        expect(inbox.admin === membership.teamAdmin, 'Incorrect invitation access')
        if (account.account === 'desk-invitee') {
          const invitations = await invitationDescription(account)
          if (invitations.some((description) => description.includes(', pending,'))) {
            expect(
              inbox.items.some(
                (item: { organization: string; status: string }) =>
                  item.organization === delhi && item.status === 'pending',
              ),
              'Missing pending invitation',
            )
            expect(
              !active.some((member) => member.tenant.name === delhi),
              'Pending invitation granted tenant access',
            )
          }
        }
      }
      await status('GET', '/access-reviews', membership?.teamAdmin ? 200 : 403, token)
      for (const inactive of account.memberships.filter((m) => !m.active))
        await status('POST', '/auth/switch', 403, token, {
          membershipId: inactive.id,
        })
    }
    await checkScope()
    for (const next of active.slice(1)) {
      const previous = token
      const switched = (await (
        await status('POST', '/auth/switch', 201, previous, {
          membershipId: next.id,
        })
      ).json()) as { token: string }
      token = switched.token
      membership = next
      await status('GET', '/auth/session', 401, previous)
      await checkScope()
    }
    await status('DELETE', '/auth/session', 204, token)
    await status('GET', '/auth/session', 401, token)
    token = undefined
    return 'Verified live login, membership and permission checks, tenant/patient case scope and session logout'
  } finally {
    if (token) await fetchApi('DELETE', '/auth/session', token)
  }
}

function writeDocumentation(value: string) {
  if (existsSync(documentation)) readPrivateFile(documentation)
  const temporary = documentation + '.' + randomUUID()
  try {
    writeFileSync(temporary, value, { mode: 0o600, flag: 'wx' })
    renameSync(temporary, documentation)
  } finally {
    rmSync(temporary, { force: true })
  }
}

async function main() {
  const verifyLive = process.argv.includes('--verify')
  expect(
    process.argv.slice(2).every((arg) => arg === '--verify'),
    'Use only the optional --verify argument',
  )
  await provision()
  const sections = new Map<string, string[]>()
  const fail: string[] = []
  for (const entry of inventory) {
    const account = await db.user.findUniqueOrThrow({
      where: { account: entry.account },
      include,
    })
    const factors = factorsFor(entry)
    if (factors) {
      expect(
        (await verifyFactors(
          account.credential ?? account.patientCredential,
          factors.password,
          currentCode(factors),
        )) !== null,
        'Private factors do not match the current credential: ' + entry.account,
      )
    }
    let result = 'Provisioned and factors checked against the database; live verification pending'
    if (verifyLive) {
      try {
        result = await verify(account, factors)
      } catch (error) {
        result = 'Live verification failed; see command summary'
        // Error details are deliberately excluded from output because request and
        // database errors could include private parameters.
        fail.push(entry.account)
        if (
          error instanceof Error &&
          /^(GET|POST|PATCH|DELETE) \/[a-z/-]+ expected \d+, received \d+$/.test(error.message)
        )
          console.error(entry.account + ' ' + error.message)
      }
      console.log(entry.account + ' — ' + result)
    }
    const patient = account.role === 'PATIENT'
    const invitationText = await invitationDescription(account)
    const details = [
      `### ${entry.account} · ${entry.name}`,
      '',
      `- Portal: ${patient ? 'Marketplace My care — http://127.0.0.1:3000' : 'Staff workspace — http://127.0.0.1:3001'}`,
      `- Username: \`${entry.account}\``,
      `- Development password: ${factors ? '\`' + factors.password + '\`' : 'None; use the shared demo button'}`,
      `- Mobile number and email: None configured`,
      `- Development OTP: ${factors ? '\`pnpm staff:code ' + entry.account + '\` in a private interactive terminal' : 'No factor for the shared demo button'}`,
      `- Authenticator setup: ${factors ? 'The existing fixture TOTP seed is stored privately in ' + entry.file!.replace('../../', '') + '. Use the command above for the current single-use code. Independent enrollment is tracked separately.' : 'Shared demo only'}`,
      ...(patient
        ? [
            '- Organization / tenant / branch: Independent patient identity',
            account.account === 'patient'
              ? '- Assigned permissions: Read-only shared demonstration history; public catalog'
              : '- Assigned permissions: Own case creation, history and consent withdrawal; public catalog',
            '- Account status: Active local demonstration',
          ]
        : account.memberships.flatMap((member) => [
            `- Organization: ${member.tenant.name} (tenant \`${member.tenantId}\`)`,
            `  - Branch/department: Tenant-wide grant; ${member.tenant.branches.map((branch) => branch.provider).join(', ')}; no department assignment`,
            `  - Membership: ${membershipStatus(member)}`,
            `  - Assigned permissions and functionality: ${grants(member)}`,
          ])),
      ...invitationText.map((invitation) => '- Invitation: ' + invitation),
      '- Login verification: ' + result,
      '',
    ]
    if (!sections.has(entry.section)) sections.set(entry.section, [])
    sections.get(entry.section)!.push(...details)
  }
  const lines = [
    '# Private local demo credentials',
    '',
    'Generated ' +
      new Date().toISOString() +
      '. Synthetic accounts for the loopback development database only. Keep this document and all fixture files private. Do not share screenshots containing passwords or codes.',
    '',
    'Web portal URLs refer to the host development stack. Mobile Metro servers are on 8081 (patient) and 8082 (partner). Mobile builds use the same local accounts, but not every web workflow has a native implementation.',
    '',
    'For one-time codes, use the indicated private command from the repository root. Each TOTP step is valid once. Wait for the next 30-second step if the code has already been used. Do not reuse demo credentials in real systems.',
    '',
  ]
  for (const [section, values] of sections) lines.push('## ' + section, '', ...values)
  for (const section of [
    'Platform administration',
    'Doctor portal',
    'Diagnostic centre portal',
    'Facilitator ERP',
    'Agent portal',
    'Travel partner portal',
    'Finance and support',
  ])
    lines.push('## ' + section, '', 'No dedicated login-enabled role or portal exists yet.', '')
  lines.push(
    '## Mobile applications',
    '',
    'The patient and partner development clients share the existing patient and staff identities. Authentication workflows and navigation need separate native verification.',
    '',
    'See DEMO_ACCOUNTS.md for the sanitized role coverage and setup procedure.',
    '',
  )
  writeDocumentation(lines.join('\n'))
  console.log('Private local credentials document generated; mode 0600.')
  if (fail.length) throw Error('Live verification failed for ' + fail.join(', '))
}

main()
  .catch(() => {
    console.error(
      'Demo account setup or verification failed. Inspect local configuration and private fixture consistency.',
    )
    process.exitCode = 1
  })
  .finally(() => db.$disconnect())
