export function maskPhone(phone: string | null | undefined): string {
  if (!phone) return '—';
  const p = String(phone).trim();
  if (p.length <= 4) return '••••';
  const keep = p.slice(-2);
  const prefix = p.startsWith('+') ? p.slice(0, 3) : p.slice(0, 1);
  return `${prefix}${'•'.repeat(Math.max(3, p.length - 5))}${keep}`;
}
