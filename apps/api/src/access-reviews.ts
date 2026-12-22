import {
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common'
import { ApiBearerAuth, ApiNoContentResponse, ApiOkResponse, ApiProperty } from '@nestjs/swagger'
import { IsIn, IsISO8601, Matches, ValidateIf } from 'class-validator'
import { AuthService } from './auth'
import { Database, type Tx } from './database'

class AccessEvent {
  @ApiProperty({ enum: ['invited', 'accepted', 'activated', 'retained', 'revoked'] })
  kind!: string
  @ApiProperty() occurred!: Date
}
class AccessReview {
  @ApiProperty({ type: [AccessEvent] }) history!: AccessEvent[]
  @ApiProperty() scope!: string
  @ApiProperty({ format: 'uuid' }) id!: string
  @ApiProperty() account!: string
  @ApiProperty() acceptedAt!: Date
  @ApiProperty() active!: boolean
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) reviewedAt!: Date | null
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) revokedAt!: Date | null
}

class AccessReviews {
  @ApiProperty({ type: [AccessReview] }) items!: AccessReview[]
}

class ReviewDecision {
  @ApiProperty({ enum: ['retain', 'revoke'] })
  @IsIn(['retain', 'revoke'])
  decision!: 'retain' | 'revoke'

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Last reviewedAt from the list, including null for the first review',
  })
  @ValidateIf((_, value) => value !== null)
  @IsISO8601({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)
  reviewedAt!: string | null
}

@ApiBearerAuth()
@Controller('access-reviews')
export class AccessReviewController {
  constructor(
    private db: Database,
    private auth: AuthService,
  ) {}

  private async scoped<T>(
    header: string,
    run: (tx: Tx, tenantId: string, digest: string) => Promise<T>,
  ) {
    return this.db.$transaction(async (tx) => {
      const { actor } = await this.auth.session(header, tx)
      if (!actor.tenantId || actor.user.role !== 'STAFF' || !actor.teamAdmin)
        throw new ForbiddenException()
      await tx.$queryRaw`SELECT set_config('mc.invite_tenant',${actor.tenantId},true),
        set_config('mc.invitee','',true) AS recipient`
      return run(tx, actor.tenantId, actor.digest)
    })
  }

  @Get()
  @ApiOkResponse({ type: AccessReviews })
  list(@Headers('authorization') header: string) {
    return this.scoped(header, async (tx, tenantId, digest) => {
      const items = await tx.$queryRaw<AccessReview[]>`
        SELECT m.id, u.account,
          COALESCE((SELECT json_agg(json_build_object('kind',h.kind,'occurred',h.occurred AT TIME ZONE 'UTC')
            ORDER BY h.occurred DESC) FROM public.access_history(${digest},m.id) h), '[]'::json) AS history,
          CASE WHEN m."caseRoleId" IS NULL THEN 'All branches'
          ELSE r.name || ' · ' || b.provider || CASE WHEN r."canReview" THEN ' · Review' ELSE ' · Read only' END END AS scope, i."acceptedAt", m.active, m."reviewedAt", m."revokedAt"
        FROM "Membership" m
        JOIN "StaffInvitation" i ON i.id=m."invitationId" AND i."tenantId"=m."tenantId"
          AND i."recipientId"=m."userId"
        JOIN "User" u ON u.id=m."userId"
        LEFT JOIN "CaseRole" r ON r.id=m."caseRoleId" AND r."tenantId"=m."tenantId"
        LEFT JOIN "Branch" b ON b.id=r."branchId" AND b."tenantId"=m."tenantId"
        WHERE m."tenantId"=${tenantId}::uuid AND i."acceptedAt" IS NOT NULL
          AND u.role='STAFF' AND NOT m."teamAdmin" AND m."configAccess"='read'
        ORDER BY m.active DESC, i."acceptedAt" DESC, m.id`
      return { items }
    })
  }

  @Post(':id')
  @HttpCode(204)
  @ApiNoContentResponse({
    description: 'Decision recorded for the accepted coordinator membership',
  })
  async decide(
    @Headers('authorization') header: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: ReviewDecision,
  ) {
    await this.scoped(header, async (tx, _tenantId, digest) => {
      const [result] = await tx.$queryRaw<{ outcome: string }[]>`
        SELECT public.review_coordinator(${digest}, ${id}::uuid,
          ${input.reviewedAt === null ? null : input.reviewedAt.slice(0, -1)}::timestamp,
          ${input.decision === 'revoke'}) AS outcome`
      if (result?.outcome === 'stale')
        throw new ConflictException('Access has changed. Refresh and review again.')
      if (result?.outcome !== 'ok') throw new NotFoundException()
    })
  }
}
