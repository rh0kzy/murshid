'use server';
import { revalidatePath } from 'next/cache';
import { api } from '@/lib/backend';
import { requireAuthCsrf } from '@/lib/csrf';

export async function closeHandoff(formData: FormData) {
  await requireAuthCsrf(formData);
  const tenantId = String(formData.get('tenantId'));
  const handoffId = String(formData.get('handoffId'));
  const locale = String(formData.get('locale') || 'en');
  await api.post(`/tenants/${tenantId}/handoffs/${handoffId}/close`);
  revalidatePath(`/${locale}/clients/${tenantId}/handoffs`);
}

export async function resumeConversation(formData: FormData) {
  await requireAuthCsrf(formData);
  const tenantId = String(formData.get('tenantId'));
  const conversationId = String(formData.get('conversationId'));
  const locale = String(formData.get('locale') || 'en');
  await api.post(`/tenants/${tenantId}/conversations/${conversationId}/resume`);
  revalidatePath(`/${locale}/clients/${tenantId}/handoffs`);
  revalidatePath(`/${locale}/clients/${tenantId}/conversations`);
}
