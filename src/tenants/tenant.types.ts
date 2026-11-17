/** A tenant (agency). One row per agency; everything else scopes to it. */
export interface TenantRecord {
  id: string;
  slug: string;
  name: string;
  languages: string[];
  timezone: string;
}
