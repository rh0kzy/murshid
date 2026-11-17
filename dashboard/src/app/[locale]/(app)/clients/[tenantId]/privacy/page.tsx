import { getTranslations } from 'next-intl/server';
import { PageHeader, EmptyState } from '@/components/ui-helpers';
export default async function PrivacyP1({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params; const t = await getTranslations({ locale });
  return <div><PageHeader title={t('privacy.title')} description="P1 — available after P0 verification" /><EmptyState message={t('privacy.empty')} /></div>;
}
