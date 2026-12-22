import { Injectable, OnModuleDestroy } from '@nestjs/common'
import { Prisma, PrismaClient } from '@prisma/client'

export function requireDemo(role: 'mc_app' | 'mc_api' = 'mc_app') {
  const db = new URL(process.env.DATABASE_URL ?? 'file:///missing')
  if (
    process.env.NODE_ENV === 'production' ||
    process.env.DEMO_MODE !== 'true' ||
    db.protocol !== 'postgresql:' ||
    db.hostname !== '127.0.0.1' ||
    db.port !== '55432' ||
    db.username !== role ||
    db.pathname !== '/medicompare_demo' ||
    db.search
  ) {
    throw new Error('Use the local demo database and DEMO_MODE=true outside production.')
  }
}

@Injectable()
export class Database extends PrismaClient implements OnModuleDestroy {
  async onModuleDestroy() {
    await this.$disconnect()
  }
}

export type Tx = Prisma.TransactionClient
export interface Scope {
  userId: string
  tenantId: string | null
  branchId?: string
}

export async function setCaseScope(tx: Tx, scope: Scope) {
  // Local to this transaction. Always set both attributes on pooled connections.
  const patient = scope.tenantId === null ? scope.userId : ''
  await tx.$queryRaw`SELECT set_config('mc.patient', ${patient}, true),
    set_config('mc.tenant', ${scope.tenantId ?? ''}, true) AS tenant, set_config('mc.case_branch', ${scope.branchId ?? ''}, true) AS branch`
}

export async function recordCase(tx: Tx, actorId: string, row: Prisma.CareCaseGetPayload<object>) {
  const { id: caseId, tenantId, version, status } = row
  await tx.auditEvent.createMany({ data: { caseId, tenantId, actorId, action: 'case.' + status } })
  await tx.outboxEvent.createMany({ data: { caseId, tenantId, version, status } })
}
