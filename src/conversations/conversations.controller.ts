import { Controller, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { ConversationsService } from './conversations.service';

/**
 * Admin operations on conversations. Protected by the global
 * AdminApiKeyGuard (no @Public here): a human takes a thread back from the
 * bot after resolving a handoff.
 */
@Controller('tenants/:tenantId/conversations')
export class ConversationsController {
  constructor(private readonly conversations: ConversationsService) {}

  /** Resume a handed-off conversation so the bot answers again. */
  @Post(':conversationId/resume')
  @HttpCode(HttpStatus.OK)
  async resume(
    @Param('tenantId') tenantId: string,
    @Param('conversationId') conversationId: string,
  ): Promise<{ resumed: boolean }> {
    return { resumed: await this.conversations.resume(tenantId, conversationId) };
  }
}
