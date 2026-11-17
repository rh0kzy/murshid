/* eslint-disable no-console */
/**
 * Demo seed: one Dubai agency (Arabic + English) and 6 realistic but fake
 * listings. Idempotent — safe to run on every boot.
 *
 * Run: pnpm prisma db seed
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const TENANT_SLUG = 'horizon-realty-dubai';

async function main(): Promise<void> {
  const tenant = await prisma.tenant.upsert({
    where: { slug: TENANT_SLUG },
    update: {},
    create: {
      slug: TENANT_SLUG,
      name: 'Horizon Realty Dubai',
      languages: ['ar', 'en'],
      tone: 'friendly, professional, concise; replies in the customer’s language',
      timezone: 'Asia/Dubai',
      openingHours: {
        days: [1, 2, 3, 4, 5, 6], // Mon–Sat
        start: '09:00',
        end: '19:00',
      },
      escalation: {
        lowConfidenceThreshold: 0.6,
        hotLeadAlert: true,
        offHoursAlert: false,
      },
    },
  });

  await prisma.tenantChannel.upsert({
    where: {
      channel_externalAccountRef: {
        channel: 'whatsapp',
        externalAccountRef: 'wa-demo-15551234567',
      },
    },
    update: {},
    create: {
      tenantId: tenant.id,
      channel: 'whatsapp',
      // Fake demo number. Real credentials are stored encrypted via
      // scripts/set-channel-credentials.ts (never in plaintext).
      externalAccountRef: 'wa-demo-15551234567',
      displayName: 'Horizon Realty — WhatsApp',
      status: 'connected',
    },
  });

  const listings: Array<{
    reference: string;
    title: string;
    propertyType: string;
    purpose: 'sale' | 'rent';
    price: string;
    currency: string;
    area: string;
    bedrooms: number | null;
    sizeSqft: number;
    status: 'active' | 'draft' | 'reserved';
    viewingAvailability: string | null;
    paymentPlanNotes: string | null;
    portalUrl: string | null;
    photoUrl: string | null;
    description: string;
  }> = [
    {
      reference: 'HZN-1001',
      title: 'Marina Gate 2 — Sea View 2BR',
      propertyType: 'apartment',
      purpose: 'sale',
      price: '3200000.00',
      currency: 'AED',
      area: 'Dubai Marina',
      bedrooms: 2,
      sizeSqft: 1650,
      status: 'active',
      viewingAvailability: 'Daily 10:00–19:00',
      paymentPlanNotes: '10% down payment, 90% spread over 3 years, 0% interest',
      portalUrl: 'https://portal.example.com/hzn-1001',
      photoUrl: 'https://images.example.com/hzn-1001/cover.jpg',
      description:
        'Two-bedroom apartment in Marina Gate 2 with direct sea and marina views. ' +
        'High floor, furnished, access to pool, gym and concierge. Walking distance ' +
        'to Marina Walk and metro. Handover ready.',
    },
    {
      reference: 'HZN-1002',
      title: 'Downtown Boulevard — 1BR for Rent',
      propertyType: 'apartment',
      purpose: 'rent',
      price: '95000.00',
      currency: 'AED',
      area: 'Downtown Dubai',
      bedrooms: 1,
      sizeSqft: 820,
      status: 'active',
      viewingAvailability: 'Weekdays 09:00–17:00',
      paymentPlanNotes: '4 cheques, 5% security deposit',
      portalUrl: 'https://portal.example.com/hzn-1002',
      photoUrl: 'https://images.example.com/hzn-1002/cover.jpg',
      description:
        'One-bedroom apartment on Boulevard Point tower overlooking Burj Khalifa. ' +
        'Fully fitted kitchen, chiller included, parking for one car. Pet-friendly building.',
    },
    {
      reference: 'HZN-1003',
      title: 'JVC Family Villa — 4BR Corner Plot',
      propertyType: 'villa',
      purpose: 'sale',
      price: '2850000.00',
      currency: 'AED',
      area: 'Jumeirah Village Circle',
      bedrooms: 4,
      sizeSqft: 3200,
      status: 'active',
      viewingAvailability: 'Daily by appointment',
      paymentPlanNotes: '25% down payment, 75% on handover (Q1 2027)',
      portalUrl: 'https://portal.example.com/hzn-1003',
      photoUrl: 'https://images.example.com/hzn-1003/cover.jpg',
      description:
        'Four-bedroom corner-plot villa in JVC with private garden, maid room and ' +
        'two covered parking spaces. Community pool and park at 2 minutes walk. ' +
        'Good school access for families.',
    },
    {
      reference: 'HZN-1004',
      title: 'Business Bay — Fitted Office Studio',
      propertyType: 'office',
      purpose: 'sale',
      price: '1100000.00',
      currency: 'AED',
      area: 'Business Bay',
      bedrooms: null,
      sizeSqft: 750,
      status: 'active',
      viewingAvailability: 'Sun–Thu 10:00–18:00',
      paymentPlanNotes: null,
      portalUrl: 'https://portal.example.com/hzn-1004',
      photoUrl: 'https://images.example.com/hzn-1004/cover.jpg',
      description:
        'Fitted office unit in a Business Bay tower on the canal, ideal for a ' +
        '10–12 person team. One parking included, building has 24/7 security and ' +
        'metro link. Currently leased until June 2027 (6.5% net yield).',
    },
    {
      reference: 'HZN-1005',
      title: 'Palm Jumeirah — Signature Villa for Rent',
      propertyType: 'villa',
      purpose: 'rent',
      price: '550000.00',
      currency: 'AED',
      area: 'Palm Jumeirah',
      bedrooms: 5,
      sizeSqft: 6500,
      status: 'active',
      viewingAvailability: 'Daily 11:00–20:00',
      paymentPlanNotes: '2 cheques, 5% security deposit, garden maintenance included',
      portalUrl: 'https://portal.example.com/hzn-1005',
      photoUrl: 'https://images.example.com/hzn-1005/cover.jpg',
      description:
        'Five-bedroom signature villa on the Fronds with private beach, pool and ' +
        'burj-facing skyline view. Fully upgraded kitchen and staff quarters. ' +
        'Unfurnished; furnished option available at 610,000 AED.',
    },
    {
      reference: 'HZN-1006',
      title: 'Al Barsha South — Off-Plan 2BR',
      propertyType: 'apartment',
      purpose: 'sale',
      price: '1450000.00',
      currency: 'AED',
      area: 'Al Barsha South',
      bedrooms: 2,
      sizeSqft: 1180,
      status: 'active',
      viewingAvailability: 'Show apartment open daily',
      paymentPlanNotes: '20% down payment, 60% during construction, 20% on handover (Q4 2028)',
      portalUrl: 'https://portal.example.com/hzn-1006',
      photoUrl: 'https://images.example.com/hzn-1006/cover.jpg',
      description:
        'Off-plan two-bedroom apartment in a new Al Barsha South launch. Corner unit, ' +
        'pool and gym podium, 8 minutes from Global Village. Post-handover plan ' +
        'available for investors.',
    },
  ];

  for (const listing of listings) {
    await prisma.listing.upsert({
      where: { tenantId_reference: { tenantId: tenant.id, reference: listing.reference } },
      update: {},
      create: { tenantId: tenant.id, ...listing },
    });
  }

  console.log(`Seed OK: tenant "${TENANT_SLUG}" with ${listings.length} listings.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
