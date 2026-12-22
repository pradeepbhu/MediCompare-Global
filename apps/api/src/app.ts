import 'reflect-metadata'
import { StaffEnrollmentController } from "./staff-enrollment"
import { randomUUID } from 'node:crypto'
import {
  type ArgumentsHost,
  Catch,
  Controller,
  type ExceptionFilter,
  Get,
  HttpException,
  HttpStatus,
  Module,
  ValidationPipe,
} from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { ApiOkResponse, DocumentBuilder, SwaggerModule } from '@nestjs/swagger'
import type { NextFunction, Request, Response } from 'express'
import { AuthController, AuthService } from './auth'
import { CatalogController } from './catalog'
import { CaseController } from './cases'
import { ConfigController } from './config'
import { EnrollmentController } from './enrollment'
import { AccessReviewController } from './access-reviews'
import { InvitationController } from './invitations'
import { Database } from './database'

@Controller()
class HealthController {
  constructor(private db: Database) {}
  @ApiOkResponse({
    schema: { type: 'object', required: ['ok'], properties: { ok: { type: 'boolean' } } },
  })
  @Get('health')
  async health() {
    await this.db.$queryRaw`SELECT 1`
    return { ok: true }
  }
}

@Module({
  controllers: [
    HealthController,
    AuthController,
    CatalogController,
    CaseController,
    ConfigController,
    InvitationController,
    AccessReviewController,
    EnrollmentController,
    StaffEnrollmentController,
  ],
  providers: [Database, AuthService],
})
class ApiModule {}

@Catch()
class SafeErrors implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>()
    const status = error instanceof HttpException ? error.getStatus() : 500
    response.status(status).json({
      code: HttpStatus[status],
      requestId: response.getHeader('X-Request-ID'),
      message:
        error instanceof HttpException && status < 500 && status !== 404
          ? error.message
          : status === 404
            ? 'Not found'
            : 'Request failed',
    })
  }
}

export async function createApp() {
  const app = await NestFactory.create(ApiModule, { logger: false })
  app.setGlobalPrefix('v1')
  let start = Date.now(),
    count = 0
  app.use((req: Request, res: Response, next: NextFunction) => {
    const requestId = randomUUID()
    res.set({
      'X-Request-ID': requestId,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    })
    if (Date.now() - start > 60000) {
      start = Date.now()
      count = 0
    }
    if (++count > 600) {
      res.status(429).json({ code: 'TOO_MANY_REQUESTS', message: 'Retry later', requestId })
      return
    }
    next()
  })
  app.useGlobalFilters(new SafeErrors())
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      forbidUnknownValues: true,
      transform: true,
      disableErrorMessages: true,
    }),
  )
  return app
}

export function describeApi(app: Awaited<ReturnType<typeof createApp>>) {
  const options = new DocumentBuilder()
    .setTitle('MediCompare local demo')
    .setVersion('1')
    .addBearerAuth()
    .build()
  const spec = SwaggerModule.createDocument(app, options)
  spec.components!.schemas!.ApiError = {
    type: 'object',
    required: ['code', 'message', 'requestId'],
    properties: {
      code: { type: 'string' },
      message: { type: 'string' },
      requestId: { type: 'string', format: 'uuid' },
    },
  }
  for (const path of Object.values(spec.paths)) {
    for (const operation of [path.get, path.post, path.patch, path.delete]) {
      if (!operation) continue
      // Nest also infers a literal authorization parameter from @Headers.
      // OpenAPI represents this exclusively through the bearer scheme.
      operation.parameters = operation.parameters?.filter(
        (p) => !('name' in p && p.name === 'authorization'),
      )
      operation.responses.default = {
        description: 'Request failed',
        content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
      }
    }
  }
  return spec
}
