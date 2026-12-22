import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  Inject,
  Post,
  Query,
} from '@nestjs/common';
import { Public } from '../auth/auth-decorators.js';
import { ReceiveWebhookService } from './receive-webhook.service.js';

/** Rota que a Meta chama. Sem sessão: quem entra é conferido pela assinatura, no serviço. */
@Public()
@Controller('webhook/whatsapp')
export class WhatsappController {
  constructor(
    @Inject(ReceiveWebhookService)
    private readonly webhook: ReceiveWebhookService,
  ) {}

  @Get()
  @Header('Content-Type', 'text/plain')
  verify(
    @Query('hub.verify_token') token: unknown,
    @Query('hub.challenge') challenge: unknown,
  ): string {
    return this.webhook.verify(token, challenge);
  }

  @Post()
  @HttpCode(200)
  receive(
    @Body() rawBody: unknown,
    @Headers('x-hub-signature-256') signature: string | undefined,
  ): Promise<void> {
    return this.webhook.receive(rawBody, signature);
  }
}
