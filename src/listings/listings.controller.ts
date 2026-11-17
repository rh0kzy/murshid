import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
  Req,
  RawBodyRequest,
} from '@nestjs/common';
import type { Request } from 'express';
import { ListingsService } from './listings.service';
import { parseListingRow } from './listings.dto';
import type { ListingInput } from './listings.types';
import { parseCsv, csvRowToListing } from './csv';

/**
 * Tenant-scoped listing management. Tenant routing comes from the path
 * (TODO(listings/auth): replace with authenticated tenant context once an
 * admin API key layer exists — the path param is the tenancy seam).
 *
 * Import formats:
 * - application/json: { items: [ {...}, ... ] } or a bare array
 * - text/csv: CSV with a header row (reference,title,property_type,...)
 * Both are idempotent by (tenant, reference); re-embedding runs in the queue.
 */
@Controller('tenants/:tenantId/listings')
export class ListingsController {
  constructor(private readonly listings: ListingsService) {}

  @Post()
  async create(@Param('tenantId') tenantId: string, @Body() body: unknown): Promise<unknown> {
    const input = this.parseOne(body);
    return this.listings.create(tenantId, input);
  }

  @Put(':listingId')
  async update(
    @Param('tenantId') tenantId: string,
    @Param('listingId') listingId: string,
    @Body() body: unknown,
  ): Promise<unknown> {
    const input = this.parseOne(body);
    return this.listings.update(tenantId, listingId, input);
  }

  @Delete(':listingId')
  async delete(@Param('tenantId') tenantId: string, @Param('listingId') listingId: string): Promise<{ deleted: boolean }> {
    return { deleted: await this.listings.delete(tenantId, listingId) };
  }

  @Get()
  async list(
    @Param('tenantId') tenantId: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ): Promise<unknown[]> {
    return this.listings.list(tenantId, Number(limit ?? 50), Number(offset ?? 0));
  }

  /** Bulk import: JSON ({items: [...]}) or CSV (text/csv raw body). */
  @Post('import')
  @HttpCode(HttpStatus.OK)
  async import(
    @Req() req: RawBodyRequest<Request>,
    @Param('tenantId') tenantId: string,
    @Body() body: unknown,
  ): Promise<unknown> {
    const contentType = String(req.headers['content-type'] ?? '');
    const rows = contentType.includes('text/csv')
      ? this.parseCsvRows(req.rawBody?.toString('utf8') ?? '')
      : this.parseJsonRows(body);
    const report = await this.listings.import(tenantId, rows);
    return report;
  }

  private parseOne(body: unknown): ListingInput {
    const parsed = parseListingRow(body);
    if (!parsed.ok) throw new BadRequestException(parsed.reason);
    return parsed.value;
  }

  private parseJsonRows(body: unknown): Array<Record<string, unknown>> {
    if (Array.isArray(body)) return body as Array<Record<string, unknown>>;
    const items = (body as { items?: unknown } | null)?.['items'];
    if (!Array.isArray(items)) {
      throw new BadRequestException('Body must be an array or { items: [...] }');
    }
    return items as Array<Record<string, unknown>>;
  }

  private parseCsvRows(csv: string): Array<Record<string, unknown>> {
    if (!csv.trim()) throw new BadRequestException('Empty CSV body');
    return parseCsv(csv).map(csvRowToListing);
  }
}
