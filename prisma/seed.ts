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
    update: {
      languages: ['ar', 'en'],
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
      retrievalConfig: { high: 0.72, low: 0.52, gapMin: 0.04 },
    },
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
      // Retrieval confidence thresholds (see knowledge/retrieval.constants.ts).
      retrievalConfig: { high: 0.72, low: 0.52, gapMin: 0.04 },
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
    descriptionAr: string | null;
    descriptionEn: string | null;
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
      descriptionAr: 'شقة غرفتين في مارينا جيت 2 بإطلالة مباشرة على البحر والمرسى، طابق مرتفع مفروشة، مع مسبح وجيم وخدمة استقبال. على بعد خطوات من مارينا ووك والمترو. جاهزة للتسليم.',
      descriptionEn: 'Two-bedroom apartment in Marina Gate 2 with direct sea and marina views.',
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
      descriptionAr: 'شقة غرفة نوم في برج بوينت، إطلالة على برج خليفة، مطبخ مجهز بالكامل، تشيلر مشمول ومواقف لسيارة واحدة. عمارة تسمح بالحيوانات الأليفة.',
      descriptionEn: 'One-bedroom apartment on Boulevard Point tower overlooking Burj Khalifa.',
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
      descriptionAr: 'فيلا أربع غرف على قطعة زاوية في قرية جميرا الدائرية مع حديقة خاصة وغرفة خدمة ومواقف مغطاة لسيارتين. مسبح وحديقة مجتمعية على بعد دقيقتين مشياً. قريبة من المدارس.',
      descriptionEn: 'Four-bedroom corner-plot villa in JVC with private garden, maid room and two covered parking spaces.',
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
      descriptionAr: 'مكتب مفروش في برج على قناة الخليج التجاري، مناسب لفريق من ١٠ إلى ١٢ شخصاً، موقف واحد مشمول، أمن ٢٤ ساعة وممر للمترو. مؤجرة حتى يونيو ٢٠٢٧ بعائد ٦.٥٪.',
      descriptionEn: 'Fitted office unit in a Business Bay tower on the canal, ideal for a 10–12 person team.',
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
      descriptionAr: 'فيلا خمس غرف على الفرونز مع شاطئ خاص ومسبح وإطلالة على برج خليفة. مطبخ مطور بالكامل وغرف خدمة. غير مفروشة؛ خيار مفروش بسعر أعلى.',
      descriptionEn: 'Five-bedroom signature villa on the Fronds with private beach, pool and burj-facing skyline view.',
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
      descriptionAr: 'شقة غرفتين في إطلاق جديد جنوب البرشة، وحدة زاوية مع بوديوم مسبح وجيم، ٨ دقائق من القرية العالمية. خطة سداد بعد التسليم متاحة للمستثمرين.',
      descriptionEn: 'Off-plan two-bedroom apartment in a new Al Barsha South launch.',
    },
  ];

  for (const listing of listings) {
    await prisma.listing.upsert({
      where: { tenantId_reference: { tenantId: tenant.id, reference: listing.reference } },
      // Re-seed refreshes content (never contentHash: embeddings stay valid).
      update: { ...listing },
      create: { tenantId: tenant.id, ...listing },
    });
  }


  // ── Area aliases (Arabic / English / common spellings) ────────────────────
  const areaAliases: Array<{ canonical: string; alias: string; language: string | null }> = [
    { canonical: 'Dubai Marina', alias: 'دبي مارينا', language: 'ar' },
    { canonical: 'Dubai Marina', alias: 'مرسى دبي', language: 'ar' },
    { canonical: 'Dubai Marina', alias: 'المارينا', language: 'ar' },
    { canonical: 'Downtown Dubai', alias: 'وسط المدينة', language: 'ar' },
    { canonical: 'Downtown Dubai', alias: 'داون تاون', language: 'ar' },
    { canonical: 'Downtown Dubai', alias: 'برج خليفة', language: 'ar' },
    { canonical: 'Business Bay', alias: 'الخليج التجاري', language: 'ar' },
    { canonical: 'Business Bay', alias: 'بيزنس باي', language: 'ar' },
    { canonical: 'Jumeirah Village Circle', alias: 'قرية جميرا الدائرية', language: 'ar' },
    { canonical: 'Jumeirah Village Circle', alias: 'جي في سي', language: 'ar' },
    { canonical: 'Jumeirah Village Circle', alias: 'JVC', language: 'en' },
    { canonical: 'Palm Jumeirah', alias: 'نخلة جميرا', language: 'ar' },
    { canonical: 'Palm Jumeirah', alias: 'النخلة', language: 'ar' },
    { canonical: 'Al Barsha South', alias: 'البرشة الجنوبية', language: 'ar' },
    { canonical: 'Al Barsha South', alias: 'البرشاء الجنوبية', language: 'ar' },
  ];
  for (const entry of areaAliases) {
    await prisma.areaAlias.upsert({
      where: { tenantId_alias: { tenantId: tenant.id, alias: entry.alias } },
      update: {},
      create: {
        tenantId: tenant.id,
        canonicalName: entry.canonical,
        alias: entry.alias,
        language: entry.language,
      },
    });
  }

  // ── FAQ / policy knowledge chunks (mixed Arabic and English) ─────────────
  const faqs: Array<{ language: string; title: string; content: string }> = [
    {
      language: 'en',
      title: 'Agency commission',
      content:
        'Our commission is 2% of the sale price, payable at transfer. For rentals we charge 5% of the annual rent. Commission is due only on successful deals — viewings and advice are free.',
    },
    {
      language: 'ar',
      title: 'عمولة الوكالة',
      content:
        'عمولتنا ٢٪ من سعر البيع وتستحق عند التحويل. للإيجار نتقاضى ٥٪ من الإيجار السنوي. العمولة تُستحق فقط عند إتمام الصفقة — المعاينات والاستشارات مجانية.',
    },
    {
      language: 'en',
      title: 'Viewing policy',
      content:
        'Viewings are by appointment, daily from 10:00 to 19:00 including weekends. We usually confirm a slot within 2 hours. Please bring your ID; children are welcome.',
    },
    {
      language: 'ar',
      title: 'مواعيد المعاينة',
      content:
        'المعاينات بموعد مسبق يومياً من الساعة ١٠ صباحاً حتى ٧ مساءً بما في ذلك نهاية الأسبوع. نؤكد الموعد عادة خلال ساعتين. يرجى إحضار الهوية، والأطفال مرحب بهم.',
    },
    {
      language: 'en',
      title: 'Off-plan payment plans',
      content:
        'For off-plan properties the developer payment plan is paid in instalments during construction: typically 20% down payment, instalments during construction, and the balance on handover. We explain and manage the full schedule for you.',
    },
    {
      language: 'ar',
      title: 'الوثائق المطلوبة للايجار',
      content:
        'لاستئجار عقار نحتاج: جنسية الإمارات أو التصريح، جواز السفر، تأشيرة الإقامة، تصديق عقد الزواج إن وجد، وصك شيك الأمان. للشركات: الرخصة التجارية وتفويض المفوض.',
    },
    {
      language: 'en',
      title: 'Documents needed to rent',
      content:
        'To rent a property we need: Emirates ID, passport copy, residence visa, and a security deposit cheque. Companies additionally provide a trade licence and an authorised signatory letter.',
    },
    {
      language: 'ar',
      title: 'ساعات العمل',
      content:
        'مكتبنا مفتوح الاثنين إلى السبت من ٩ صباحاً حتى ٧ مساءً، الجمعة مفتوح من ٢ حتى ٧ مساءً، والأحد مغلق. الرد على واتساب متاح خارج الدوام وسنرد في أقرب وقت.',
    },
    {
      language: 'en',
      title: 'Opening hours',
      content:
        'Our office is open Monday to Saturday 09:00–19:00; Friday 14:00–19:00; closed Sunday. WhatsApp is monitored outside office hours and we reply as soon as possible.',
    },
    {
      language: 'en',
      title: 'Security deposit policy',
      content:
        'The security deposit for rentals is 5% of annual rent (10% for furnished units), fully refundable at move-out less any agreed deductions for damages. Refunds are processed within 14 days of checkout.',
    },
  ];
  for (const faq of faqs) {
    const existing = await prisma.faqChunk.findFirst({
      where: { tenantId: tenant.id, title: faq.title },
      select: { id: true },
    });
    if (existing) continue;
    await prisma.faqChunk.create({
      data: { tenantId: tenant.id, language: faq.language, title: faq.title, content: faq.content },
    });
  }

  console.log(`Seed OK: tenant "${TENANT_SLUG}" with ${listings.length} listings, ${faqs.length} FAQ chunks, ${areaAliases.length} area aliases.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
