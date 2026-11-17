import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';
import type { AreaAliasEntry } from './text-analysis';
import { resolveArea } from './text-analysis';

/**
 * Tenant-scoped community name resolution. Aliases are agency data
 * (`area_aliases`); canonical listing areas are included so an agency that
 * never seeded aliases still matches exact community names.
 */
@Injectable()
export class AreaResolverService {
  constructor(private readonly prisma: PrismaService) {}

  async load(tenantId: string): Promise<{ aliases: AreaAliasEntry[]; knownAreas: string[] }> {
    const [aliases, areas] = await Promise.all([
      this.prisma.areaAlias.findMany({
        where: { tenantId },
        select: { alias: true, canonicalName: true },
      }),
      this.prisma.listing.findMany({
        where: { tenantId },
        distinct: ['area'],
        select: { area: true },
      }),
    ]);
    return {
      aliases: aliases.map((row) => ({ alias: row.alias, canonicalName: row.canonicalName })),
      knownAreas: areas.map((row) => row.area),
    };
  }

  async resolve(tenantId: string, text: string): Promise<string | null> {
    const { aliases, knownAreas } = await this.load(tenantId);
    return resolveArea(text, aliases, knownAreas);
  }
}
