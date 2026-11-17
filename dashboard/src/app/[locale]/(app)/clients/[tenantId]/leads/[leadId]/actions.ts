'use server';
import { revalidatePath } from 'next/cache';
import { api } from '@/lib/backend';
import { requireAuthCsrf } from '@/lib/csrf';

export async function updateLeadStatus(formData: FormData) {
  await requireAuthCsrf(formData);
  const tenantId = String(formData.get('tenantId'));
  const leadId = String(formData.get('leadId'));
  const status = String(formData.get('status'));
  const locale = String(formData.get('locale') || 'en');
  await api.patch(`/tenants/${tenantId}/leads/${leadId}/status`, { status });
  revalidatePath(`/${locale}/clients/${tenantId}/leads/${leadId}`);
  revalidatePath(`/${locale}/clients/${tenantId}/leads`);
}

export async function addLeadNote(formData: FormData) {
  await requireAuthCsrf(formData);
  const tenantId = String(formData.get('tenantId'));
  const leadId = String(formData.get('leadId'));
  const body = String(formData.get('body') || '');
  const locale = String(formData.get('locale') || 'en');
  if (body.trim()) await api.post(`/tenants/${tenantId}/leads/${leadId}/notes`, { body });
  revalidatePath(`/${locale}/clients/${tenantId}/leads/${leadId}`);
}
