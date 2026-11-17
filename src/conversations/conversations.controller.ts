import { Controller, Get, HttpCode, HttpStatus, NotFoundException, Param, Post, Query } from '@nestjs/common';
import { ConversationsService } from './conversations.service';

/**
 * Admin operations on conversations. Protected by the global AdminApiKeyGuard.
 */
@Controller('tenants/:tenantId/conversations')
export class ConversationsController {
  constructor(private readonly conversations: ConversationsService) {}

  @Get()
  async list(
    @Param('tenantId') tenantId: string,
    @Query('status') status?: string,
    @Query('channel') channel?: string,
    @Query('language') language?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('q') q?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.conversations.list(tenantId, {
      status,
      channel,
      language,
      from: from ? new Date(from) : undefined,
      to: to ? new Date(to) : undefined,
      q,
      limit: limit ? Number(limit) : undefined,
      offset: offset ? Number(offset) : undefined,
    });
  }

  @Get(':conversationId')
  async get(
    @Param('tenantId') tenantId: string,
    @Param('conversationId') conversationId: string,
  ) {
    const data = await this.conversations.getTranscript(tenantId, conversationId);
    if (!data) throw new NotFoundException('conversation not found');
    return data;
  }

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
