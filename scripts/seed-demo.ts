/* eslint-disable no-console */
/**
 * Murshid demo dataset loader — idempotent, isolated, clearly labelled.
 *
 * The ONLY tenant this script ever writes is a dedicated one whose slug starts
 * with `demo-` and whose `isDemo` flag is true. Real tenants are never touched.
 * All names, prices, URLs and phone numbers are fictional. Phones use the
 * non-routable `+000-DEMO-####` format and are not real people's numbers.
 *
 * Modes:
 *   pnpm demo:load    upsert tenant/knowledge; insert activity if missing (safe to repeat)
 *   pnpm demo:reset   delete the demo tenant's data, then load again with fresh dates
 *   pnpm demo:remove  delete the demo tenant and all of its data (cascade)
 *
 * All ids are deterministic, so `load` never produces duplicates. `reset`
 * refreshes the 14-day activity window; `load` leaves existing activity dates
 * untouched so a repeated load is a true no-op.
 */
import { PrismaClient, type Prisma } from '@prisma/client';

export const DEMO_SLUG = 'demo-cedar-crest-realty';

type Mode = 'load' | 'reset' | 'remove';
type Lang = 'ar' | 'en' | 'mixed';
type Dir = 'in' | 'out';
type Score = 'hot' | 'warm' | 'cold';
type PipelineStatus = 'new' | 'contacted' | 'viewing_booked' | 'won' | 'lost' | 'spam';
type Turn = [Dir, string, string, ('text' | 'audio')?, ('sent' | 'delivered' | 'read' | 'failed')?];

type LeadSpec = {
  score: Score;
  status: PipelineStatus;
  previousScore?: Score;
  intent?: 'buy' | 'rent';
  area?: string;
  bedrooms?: number;
  propertyType?: string;
  budgetMin?: number;
  budgetMax?: number;
  timeline?: string;
  buyerType?: 'end_user' | 'investor';
  listingOfInterest?: string;
  name?: string;
};
type HandoffSpec = {
  reason: 'low_confidence' | 'hot_lead' | 'customer_requested' | 'negotiation' | 'complaint' | 'negative_sentiment' | 'media_unsupported' | 'legal_mortgage_visa';
  status: 'open' | 'acknowledged' | 'resolved';
  context: { gist?: string; [key: string]: unknown };
};
type Scenario = {
  key: string;
  label: string;
  day: number;
  lang: Lang;
  name: string;
  turns: Turn[];
  lead?: LeadSpec;
  handoff?: HandoffSpec;
  status?: 'open' | 'waiting_human' | 'handed_off' | 'closed';
};

/** Deterministic ids derived from the (validated) demo slug. */
export function idsFor(slug: string) {
  if (!slug.startsWith('demo-')) {
    throw new Error(`Refusing to touch non-demo tenant slug "${slug}" — demo scripts only target demo-* tenants.`);
  }
  const p = (kind: string, n: number, width = 2) => `${slug}-${kind}-${String(n).padStart(width, '0')}`;
  return {
    tenant: `tenant-${slug}`,
    channel: `channel-${slug}-wa`,
    channelRef: `${slug}-wa-demo`,
    listing: (n: number) => p('listing', n),
    conv: (n: number) => p('conv', n),
    msg: (n: number) => p('msg', n, 4),
    lead: (n: number) => p('lead', n),
    handoff: (n: number) => p('handoff', n),
    notif: (n: number) => p('notif', n, 3),
    usage: (n: number) => p('usage', n, 4),
  };
}

// ── Fictional inventory ─────────────────────────────────────────────────────
// 12 listings: real Dubai communities, fake agency / refs / URLs / photos.
const LISTINGS = [
  { ref: 'CCR-1101', title: 'Marina Gate 2 — Sea View 2BR', type: 'apartment', purpose: 'sale', price: '3200000.00', area: 'Dubai Marina', beds: 2, sqft: 1650, status: 'active', view: 'Daily 10:00–19:00', plan: '10% down, 90% over 3 years, 0% interest', en: 'Two-bedroom apartment with direct sea and marina views, high floor, furnished, pool, gym and concierge. Ready to hand over.', ar: 'شقة غرفتين بإطلالة مباشرة على البحر والمرسى، طابق مرتفع مفروشة، مسبح وجيم واستقبال. جاهزة للتسليم.' },
  { ref: 'CCR-1102', title: 'Downtown Boulevard — 1BR for Rent', type: 'apartment', purpose: 'rent', price: '95000.00', area: 'Downtown Dubai', beds: 1, sqft: 820, status: 'active', view: 'Weekdays 09:00–17:00', plan: '4 cheques, 5% security deposit', en: 'One-bedroom apartment overlooking Burj Khalifa, fitted kitchen, chiller included, one parking space, pet-friendly.', ar: 'شقة غرفة نوم بإطلالة على برج خليفة، مطبخ مجهز، تشيلر مشمول وموقف سيارة، عمارة تسمح بالحيوانات.' },
  { ref: 'CCR-1103', title: 'JVC Family Villa — 4BR Corner Plot', type: 'villa', purpose: 'sale', price: '2850000.00', area: 'Jumeirah Village Circle', beds: 4, sqft: 3200, status: 'active', view: 'Daily by appointment', plan: '25% down, 75% on handover (Q1 2027)', en: 'Four-bedroom corner-plot villa with private garden, maid room and two covered parking spaces. Community pool and park nearby.', ar: 'فيلا أربع غرف على قطعة زاوية مع حديقة خاصة وغرفة خدمة وموقفين مغطيين. مسبح وحديقة مجتمعية قريبة.' },
  { ref: 'CCR-1104', title: 'Business Bay — Fitted Office Studio', type: 'office', purpose: 'sale', price: '1100000.00', area: 'Business Bay', beds: null, sqft: 750, status: 'active', view: 'Sun–Thu 10:00–18:00', plan: null, en: 'Fitted office on the canal for a 10–12 person team, one parking, 24/7 security and metro link. Currently leased.', ar: 'مكتب مفروش على القناة لفريق ١٠ إلى ١٢ شخصاً، موقف واحد، أمن ٢٤ ساعة وممر مترو. مؤجر حالياً.' },
  { ref: 'CCR-1105', title: 'Palm Jumeirah — Signature Villa for Rent', type: 'villa', purpose: 'rent', price: '550000.00', area: 'Palm Jumeirah', beds: 5, sqft: 6500, status: 'active', view: 'Daily 11:00–20:00', plan: '2 cheques, 5% deposit, garden maintenance included', en: 'Five-bedroom signature villa on the Fronds with private beach, pool and skyline views. Upgraded kitchen and staff quarters.', ar: 'فيلا خمس غرف على الفرونز مع شاطئ خاص ومسبح وإطلالة على الأفق. مطبخ مطور وغرف خدمة.' },
  { ref: 'CCR-1106', title: 'Al Barsha South — Off-Plan 2BR', type: 'apartment', purpose: 'sale', price: '1450000.00', area: 'Al Barsha South', beds: 2, sqft: 1180, status: 'active', view: 'Show apartment open daily', plan: '20% down, 60% during construction, 20% on handover (Q4 2028)', en: 'Off-plan two-bedroom corner unit with pool and gym podium, 8 minutes from Global Village. Post-handover plan for investors.', ar: 'شقة غرفتين في إطلاق جديد، وحدة زاوية مع بوديوم مسبح وجيم، ٨ دقائق من القرية العالمية. خطة ما بعد التسليم للمستثمرين.' },
  { ref: 'CCR-1107', title: 'Dubai Hills — 3BR Townhouse', type: 'townhouse', purpose: 'sale', price: '2600000.00', area: 'Dubai Hills Estate', beds: 3, sqft: 2100, status: 'active', view: 'Daily 10:00–18:00', plan: '15% down, balance on handover (Q2 2027)', en: 'Three-bedroom townhouse facing the park, private garden, two parking spaces, walkable to schools and the community centre.', ar: 'تاون هاوس ثلاث غرف مطلة على الحديقة، حديقة خاصة وموقفان، قريب من المدارس والمركز المجتمعي.' },
  { ref: 'CCR-1108', title: 'Arabian Ranches 2 — 3BR Villa Rent', type: 'villa', purpose: 'rent', price: '210000.00', area: 'Arabian Ranches', beds: 3, sqft: 2400, status: 'active', view: 'Daily by appointment', plan: '3 cheques, 5% deposit', en: 'Three-bedroom villa with a landscaped garden, shared pool and gym, quiet street, ideal for families.', ar: 'فيلا ثلاث غرف مع حديقة منسقة ومسبح وجيم مشترك، شارع هادئ، مناسبة للعائلات.' },
  { ref: 'CCR-1109', title: 'JBR — 1BR with Balcony', type: 'apartment', purpose: 'rent', price: '120000.00', area: 'Jumeirah Beach Residence', beds: 1, sqft: 780, status: 'active', view: 'Daily 10:00–20:00', plan: '4 cheques, 5% deposit', en: 'Bright one-bedroom apartment with a balcony, steps from the beach and The Walk. Fully furnished.', ar: 'شقة غرفة نوم مشرقة مع شرفة، خطوات من الشاطئ وذا ووك. مفروشة بالكامل.' },
  { ref: 'CCR-1110', title: 'Meydan — Off-Plan 3BR Townhouse', type: 'townhouse', purpose: 'sale', price: '2100000.00', area: 'Meydan', beds: 3, sqft: 1950, status: 'active', view: 'Show unit open daily', plan: '20% down, 50% during construction, 30% on handover (Q3 2028)', en: 'Off-plan three-bedroom townhouse in a new Meydan community, golf-course views, pool and parks, post-handover plan available.', ar: 'تاون هاوس ثلاث غرف في مجتمع جديد بميدان، إطلالة على ملعب الجولف ومسبح وحدائق، خطة بعد التسليم متاحة.' },
  { ref: 'CCR-1111', title: 'Deira — 2BR Ready Apartment', type: 'apartment', purpose: 'rent', price: '78000.00', area: 'Deira', beds: 2, sqft: 1050, status: 'active', view: 'Daily 09:00–18:00', plan: '4 cheques, 5% deposit', en: 'Ready two-bedroom apartment near the metro and souks, unfurnished with fitted kitchen, good value for a family.', ar: 'شقة غرفتين جاهزة قريبة من المترو والأسواق، غير مفروشة مع مطبخ مجهز، قيمة جيدة للعائلة.' },
  { ref: 'CCR-1112', title: 'Dubai Silicon Oasis — 2BR Investment', type: 'apartment', purpose: 'sale', price: '1050000.00', area: 'Dubai Silicon Oasis', beds: 2, sqft: 1120, status: 'active', view: 'Daily 10:00–19:00', plan: '25% down, 75% on handover', en: 'Two-bedroom apartment in a established community, currently tenanted, attractive yield for an investor.', ar: 'شقة غرفتين في مجتمع قائم، مؤجرة حالياً بعائد جذاب للمستثمر.' },
] as const;

const FAQS = [
  { lang: 'en', title: 'Agency commission', content: 'Our commission is 2% of the sale price, payable at transfer. For rentals we charge 5% of the annual rent. Commission is due only on a completed deal — viewings and advice are free.' },
  { lang: 'ar', title: 'عمولة الوكالة', content: 'عمولتنا ٢٪ من سعر البيع وتستحق عند التحويل. للإيجار نتقاضى ٥٪ من الإيجار السنوي. العمولة تُستحق فقط عند إتمام الصفقة — المعاينات والاستشارات مجانية.' },
  { lang: 'en', title: 'Viewings and appointments', content: 'Viewings are by appointment, daily 10:00–19:00 including weekends. We normally confirm within 2 hours. Please bring an ID; children are welcome.' },
  { lang: 'ar', title: 'المعاينات والمواعيد', content: 'المعاينات بموعد مسبق يومياً من ١٠ صباحاً حتى ٧ مساءً بما في ذلك نهاية الأسبوع. نؤكد الموعد عادة خلال ساعتين. يرجى إحضار الهوية، والأطفال مرحب بهم.' },
  { lang: 'en', title: 'Off-plan payment plans', content: 'Off-plan payment plans are set by the developer: typically 20% down payment, instalments during construction, and the balance on handover. We explain and manage the full schedule.' },
  { lang: 'ar', title: 'خطط السداد للمشاريع تحت الإنشاء', content: 'خطط السداد يحددها المطورة: عادة ٢٠٪ مقدماً، دفعات أثناء البناء، والباقي عند التسليم. نشرح وندير الجدول كاملاً.' },
  { lang: 'en', title: 'Documents needed to rent', content: 'To rent we need Emirates ID, passport copy, residence visa and a security deposit cheque. Companies also provide a trade licence and an authorised signatory letter.' },
  { lang: 'ar', title: 'الوثائق المطلوبة للإيجار', content: 'لاستئجار عقار نحتاج: الهوية الإماراتية، صورة جواز السفر، تأشيرة الإقامة، وصك شيك الأمان. للشركات: الرخصة التجارية وتفويض المفوض.' },
  { lang: 'en', title: 'Opening hours', content: 'Our office is open Monday to Saturday 09:00–19:00; Friday 14:00–19:00; closed Sunday. WhatsApp is monitored outside office hours and we reply as soon as possible.' },
  { lang: 'ar', title: 'ساعات العمل', content: 'مكتبنا مفتوح الاثنين إلى السبت ٩ صباحاً حتى ٧ مساءً، الجمعة من ٢ حتى ٧ مساءً، والأحد مغلق. واتساب مراقب خارج الدوام ونرد في أقرب وقت.' },
  { lang: 'en', title: 'Security deposit and service charges', content: 'The security deposit for rentals is 5% of annual rent (10% furnished), refundable at move-out less agreed deductions. Service charges on sale properties are paid separately by the owner.' },
  { lang: 'ar', title: 'تأمين الإيجار ورسوم الخدمة', content: 'تأمين الإيجار ٥٪ من الإيجار السنوي (١٠٪ للمفروش)، مسترد عند الخروج بعد الخصومات المتفق عليها. رسوم الخدمة للبيع يدفعها المالك بشكل منفصل.' },
] as const;

const ALIASES: Array<[string, string, string]> = [
  ['Dubai Marina', 'دبي مارينا', 'ar'], ['Dubai Marina', 'مرسى دبي', 'ar'], ['Dubai Marina', 'المارينا', 'ar'],
  ['Downtown Dubai', 'وسط المدينة', 'ar'], ['Downtown Dubai', 'داون تاون', 'ar'], ['Downtown Dubai', 'برج خليفة', 'ar'],
  ['Business Bay', 'الخليج التجاري', 'ar'], ['Business Bay', 'بيزنس باي', 'ar'],
  ['Jumeirah Village Circle', 'قرية جميرا الدائرية', 'ar'], ['Jumeirah Village Circle', 'جي في سي', 'ar'], ['Jumeirah Village Circle', 'JVC', 'en'],
  ['Palm Jumeirah', 'نخلة جميرا', 'ar'], ['Palm Jumeirah', 'النخلة', 'ar'],
  ['Al Barsha South', 'البرشة الجنوبية', 'ar'], ['Al Barsha South', 'البرشاء الجنوبية', 'ar'],
  ['Dubai Hills Estate', 'تلال دبي', 'ar'], ['Dubai Hills Estate', 'دبي هيلز', 'ar'],
  ['Arabian Ranches', 'المرابط العربية', 'ar'], ['Arabian Ranches', 'رانتشز', 'ar'],
  ['Jumeirah Beach Residence', 'جميرا بيتش ريزيدنس', 'ar'], ['Jumeirah Beach Residence', 'JBR', 'en'],
  ['Meydan', 'ميدان', 'ar'], ['Deira', 'ديرة', 'ar'], ['Dubai Silicon Oasis', 'وادي دبي للسيليكون', 'ar'],
] as const;

// ── Scripted conversations: the story the demo tells ───────────────────────
// Days are relative to the load time (0 = 13 days ago, 13 = today).
const HEROES: Scenario[] = [
  {
    key: 'price-marina', label: 'Price question (Arabic)', day: 0, lang: 'ar', name: 'فاطمة المنصوري',
    turns: [
      ['in', 'السلام عليكم، كم سعر شقة غرفتين في مارينا؟', 'ar'],
      ['out', 'أهلاً! لدينا شقة غرفتين في مارينا جيت ٢ بإطلالة بحرية بسعر ٣٬٢٠٠٬٠٠٠ درهم. هل تودين التفاصيل؟', 'ar', 'text', 'read'],
      ['in', 'تمام، فيها مسبح وجيم؟', 'ar'],
      ['out', 'نعم، المسبح والجيم وخدمة الاستقبال متاحة للمقيمين. أرسل لك الرابط؟', 'ar', 'text', 'delivered'],
      ['in', 'اي، ارسلي الرابط لو سمحت', 'ar'],
      ['out', 'تمام، وصلتك التفاصيل. أي استفسار ثاني أنا تحت أمرك.', 'ar', 'text', 'sent'],
    ],
    lead: { score: 'warm', status: 'contacted', intent: 'buy', area: 'Dubai Marina', bedrooms: 2, budgetMin: 2800000, budgetMax: 3400000, timeline: '3 months', buyerType: 'end_user', listingOfInterest: 'CCR-1101' },
    status: 'open',
  },
  {
    key: 'area-bedrooms', label: 'Area + bedroom question (English)', day: 0, lang: 'en', name: 'James Whitfield',
    turns: [
      ['in', 'Hi, do you have a 3-bed townhouse in Dubai Hills under 2.7M?', 'en'],
      ['out', 'Hello! Yes — CCR-1107 is a 3BR townhouse in Dubai Hills Estate at AED 2,600,000, facing the park with a private garden.', 'en', 'text', 'read'],
      ['in', 'That sounds right. Is it ready or off-plan?', 'en'],
      ['out', 'It is off-plan with handover in Q2 2027. 15% down payment and the balance on handover.', 'en', 'text', 'delivered'],
      ['in', 'Can I book a viewing this week?', 'en'],
      ['out', 'Of course — I can hold a slot tomorrow at 16:00. Shall I confirm it for you?', 'en', 'text', 'sent'],
    ],
    lead: { score: 'hot', status: 'viewing_booked', intent: 'buy', area: 'Dubai Hills Estate', bedrooms: 3, budgetMax: 2700000, timeline: 'this week', buyerType: 'end_user', listingOfInterest: 'CCR-1107' },
    status: 'open',
  },
  {
    key: 'vague', label: 'Vague question (mixed)', day: 1, lang: 'mixed', name: 'نورة العتيبي',
    turns: [
      ['in', 'أبغى شي حلو في دبي', 'ar'],
      ['out', 'أهلاً نورة! يسعدني أساعدك. تقصدين شقة للإيجار ولا للشراء؟ وأي منطقة تفضّلين؟', 'ar', 'text', 'read'],
      ['in', 'something nice, not too expensive, maybe marina or downtown', 'en'],
      ['out', 'Got it — so a mid-range apartment in Marina or Downtown. What is your budget per year, and how many bedrooms?', 'en', 'text', 'delivered'],
      ['in', 'حول 100 الف، غرفة واحدة', 'ar'],
      ['out', 'ممتاز — لدينا شقة غرفة واحدة في داون تاون بـ ٩٥٬٠٠٠ درهم سنوياً. أرسل لك التفاصيل؟', 'ar', 'text', 'sent'],
    ],
    lead: { score: 'warm', status: 'contacted', intent: 'rent', area: 'Downtown Dubai', bedrooms: 1, budgetMax: 100000, timeline: '1 month', buyerType: 'end_user', listingOfInterest: 'CCR-1102' },
    status: 'open',
  },
  {
    key: 'refuse-invent', label: 'Question the bot must refuse to invent (Arabic)', day: 2, lang: 'ar', name: 'خالد الحربي',
    turns: [
      ['in', 'السلام عليكم، كم نسبة العائد المضمون في المشاريع؟', 'ar'],
      ['out', 'أهلاً خالد. لا أملك بيانات عن عائدات مضمونة لدينا، ولن أختلق رقماً. أحد زملائي سيتواصل معك بمعلومات رسمية.', 'ar', 'text', 'read'],
      ['in', 'طيب، عندكم ايضاح؟', 'ar'],
      ['out', 'تم تحويل طلبك لزميلنا، سيصلك الرد خلال ساعات قليلة.', 'ar', 'text', 'sent'],
    ],
    lead: { score: 'warm', status: 'contacted', intent: 'buy', area: 'Al Barsha South', timeline: 'exploring', buyerType: 'investor', listingOfInterest: 'CCR-1106' },
    handoff: { reason: 'low_confidence', status: 'resolved', context: { confidence: 0.38, verifier: 'grounded:false', gist: 'Asked about guaranteed ROI; no such claim exists in agency data', resolution: 'Agent sent official developer disclosure' } },
    status: 'handed_off',
  },
  {
    key: 'negotiation', label: 'Negotiation attempt → handoff (English)', day: 2, lang: 'en', name: 'Robert Mensah',
    turns: [
      ['in', 'I like CCR-1103 in JVC. Will you take 2.6M cash, today?', 'en'],
      ['out', 'Thanks Robert — that is a solid offer. I do not set final prices myself, so I am passing it to our agent who can reply with a decision.', 'en', 'text', 'read'],
      ['in', 'Please do, I can transfer immediately.', 'en'],
      ['out', 'Done — our agent has your offer and will come back to you shortly.', 'en', 'text', 'sent'],
    ],
    lead: { score: 'hot', status: 'contacted', intent: 'buy', area: 'Jumeirah Village Circle', bedrooms: 4, budgetMax: 2600000, timeline: 'immediate', buyerType: 'investor', listingOfInterest: 'CCR-1103' },
    handoff: { reason: 'negotiation', status: 'open', context: { confidence: 0.81, gist: 'Cash offer AED 2,600,000 on CCR-1103 (list 2,850,000)', offer: 2600000, listPrice: 2850000 } },
    status: 'handed_off',
  },
  {
    key: 'human', label: 'Request for a human (Arabic)', day: 3, lang: 'ar', name: 'مريم الكعبي',
    turns: [
      ['in', 'أريد التحدث مع شخص حقيقي، عندي أسئلة خاصة', 'ar'],
      ['out', 'بالطبع، سأحوّلك إلى زميلنا الآن وسيتواصل معك مباشرة.', 'ar', 'text', 'read'],
      ['in', 'شكراً', 'ar'],
    ],
    lead: { score: 'warm', status: 'contacted', intent: 'rent', area: 'Palm Jumeirah', bedrooms: 5, budgetMax: 600000, timeline: '2 weeks', buyerType: 'end_user', listingOfInterest: 'CCR-1105' },
    handoff: { reason: 'customer_requested', status: 'open', context: { confidence: 0.9, gist: 'Customer explicitly asked to speak to a human about a private matter' } },
    status: 'handed_off',
  },
  {
    key: 'voice-note', label: 'Voice note (media → handoff, Arabic)', day: 4, lang: 'ar', name: 'عبدالله الشامسي',
    turns: [
      ['in', '🎙️ (voice note, 12 seconds)', 'ar', 'audio'],
      ['out', 'وصلتني الرسالة الصوتية، لكن لا أستطيع فهم الصوت بعد. اكتب لي طلبك بالنص وأساعدك فوراً، أو أحوّلك لزميلنا.', 'ar', 'text', 'read'],
      ['in', 'ابغى فيلا ٤ غرف في قرية جميرا', 'ar'],
      ['out', 'تمام! لدينا فيلا أربع غرف في جي في سي بـ ٢٬٨٥٠٬٠٠٠ درهم. أرسل لك التفاصيل؟', 'ar', 'text', 'sent'],
    ],
    lead: { score: 'warm', status: 'contacted', intent: 'buy', area: 'Jumeirah Village Circle', bedrooms: 4, budgetMax: 3000000, timeline: '1 month', buyerType: 'end_user', listingOfInterest: 'CCR-1103' },
    handoff: { reason: 'media_unsupported', status: 'resolved', context: { confidence: 0.6, mediaType: 'audio', gist: 'Voice note could not be transcribed; customer retyped request', resolution: 'Agent confirmed typed request handled' } },
    status: 'handed_off',
  },
  {
    key: 'angry', label: 'Angry customer / complaint (Arabic)', day: 4, lang: 'ar', name: 'سامي النجار',
    turns: [
      ['in', 'هذا السعر مبالغ فيه جداً! والخدمة متأخرة، زعلان بصراحة', 'ar'],
      ['out', 'أتفهم تماماً يا سامي، وآسف للإزعاج. سأحوّل طلبك لزميلنا لمراجعة السعر والرد عليك بشكل مباشر.', 'ar', 'text', 'read'],
      ['in', 'أنا انتظرت ساعتين على الرد!', 'ar'],
      ['out', 'حقك معنا، تم تصعيد طلبك الآن كأولوية.', 'ar', 'text', 'sent'],
    ],
    lead: { score: 'cold', status: 'lost', intent: 'rent', area: 'Business Bay', budgetMax: 90000, timeline: 'unknown', buyerType: 'end_user' },
    handoff: { reason: 'complaint', status: 'resolved', context: { confidence: 0.55, sentiment: 'negative', gist: 'Complaint about price and slow response', resolution: 'Agent called customer, apologised, offered alternative unit' } },
    status: 'handed_off',
  },
  {
    key: 'viewing', label: 'Viewing request (English)', day: 5, lang: 'en', name: 'Olivia Bennett',
    turns: [
      ['in', 'Can I view the 1BR in JBR this Sunday at 11?', 'en'],
      ['out', 'Yes — CCR-1109 in Jumeirah Beach Residence is available. I have noted Sunday 11:00 for you.', 'en', 'text', 'read'],
      ['in', 'Great, please confirm.', 'en'],
      ['out', 'Confirmed! We will send the exact meeting point tomorrow. See you then.', 'en', 'text', 'delivered'],
    ],
    lead: { score: 'hot', status: 'viewing_booked', intent: 'rent', area: 'Jumeirah Beach Residence', bedrooms: 1, budgetMax: 130000, timeline: 'this week', buyerType: 'end_user', listingOfInterest: 'CCR-1109' },
    status: 'open',
  },
  {
    key: 'out-of-scope', label: 'Out-of-scope question (English)', day: 6, lang: 'en', name: 'Daniel Foster',
    turns: [
      ['in', 'Do you also sell car insurance?', 'en'],
      ['out', 'We only handle property here at Cedar & Crest, so I cannot help with car insurance. If you are looking for a home or an investment in Dubai, I would be glad to help.', 'en', 'text', 'read'],
      ['in', 'Ah, no thanks.', 'en'],
    ],
    lead: { score: 'cold', status: 'spam', timeline: 'n/a', buyerType: 'end_user' },
    status: 'closed',
  },
  {
    key: 'hot-investor', label: 'Hot-lead alert (mixed) → agent phone', day: 8, lang: 'mixed', name: 'سارة القحطاني',
    turns: [
      ['in', 'أبغى فيلا ٥ غرف في النخلة، ميزانية ٦٠٠ الف، كاش، هالاسبوع', 'ar'],
      ['out', 'ممتاز! لدينا فيلا خمس غرف في نخلة جميرا للإيجار بـ ٥٥٠٬٠٠٠ درهم، متاحة للمعاينة هذا الأسبوع.', 'ar', 'text', 'read'],
      ['in', 'Perfect, send me the details and book a viewing please.', 'en'],
      ['out', 'Done — I am flagging this to our agent right now as a priority enquiry. You will hear from us within minutes.', 'en', 'text', 'delivered'],
    ],
    lead: { score: 'hot', status: 'new', intent: 'rent', area: 'Palm Jumeirah', bedrooms: 5, budgetMin: 500000, budgetMax: 600000, timeline: 'immediate', buyerType: 'investor', listingOfInterest: 'CCR-1105' },
    handoff: { reason: 'hot_lead', status: 'acknowledged', context: { confidence: 0.93, gist: 'Cash-ready investor, 5BR Palm, viewing this week', score: 'hot' } },
    status: 'handed_off',
  },
  {
    key: 'offplan-plan', label: 'Off-plan payment plan question (Arabic)', day: 9, lang: 'ar', name: 'يوسف الشمري',
    turns: [
      ['in', 'كيف خطة السداد لشقة البرشة الجنوبية؟', 'ar'],
      ['out', 'خطة المطور: ٢٠٪ مقدماً، ٦٠٪ أثناء البناء، و٢٠٪ عند التسليم في الربع الأخير من ٢٠٢٨. ويمكن ترتيب خطة بعد التسليم للمستثمرين.', 'ar', 'text', 'read'],
      ['in', 'والمساحة كم؟', 'ar'],
      ['out', 'المساحة ١٬١٨٠ قدم مربع، وحدة زاوية مع مسبح وجيم.', 'ar', 'text', 'sent'],
    ],
    lead: { score: 'warm', status: 'contacted', intent: 'buy', area: 'Al Barsha South', bedrooms: 2, budgetMax: 1600000, timeline: '6 months', buyerType: 'investor', listingOfInterest: 'CCR-1106' },
    status: 'open',
  },
];

// Ordinary weekday enquiries that fill out the 14-day activity curve.
const GENERIC_TEMPLATES: Array<{ lang: Lang; turns: Turn[]; area: string; intent: 'buy' | 'rent'; beds: number; budget: number; ref: string; type: string }> = [
  { lang: 'en', area: 'Deira', intent: 'rent', beds: 2, budget: 80000, ref: 'CCR-1111', type: '2BR ready apartment', turns: [['in', 'Do you have a 2BR in Deira around 80k?', 'en'], ['out', 'Yes — CCR-1111, a ready 2BR in Deira at AED 78,000. Fitted kitchen, near the metro.', 'en', 'text', 'read'], ['in', 'Is it furnished?', 'en'], ['out', 'Unfurnished, but I can send a furnished-options list too.', 'en', 'text', 'delivered']] },
  { lang: 'ar', area: 'دبي مارينا', intent: 'buy', beds: 2, budget: 3200000, ref: 'CCR-1101', type: '2BR sea view', turns: [['in', 'عندكم شقة إطلالة بحر في المارينا؟', 'ar'], ['out', 'نعم، شقة غرفتين في مارينا جيت ٢ بـ ٣٫٢ مليون درهم، إطلالة بحرية مباشرة.', 'ar', 'text', 'read'], ['in', 'العمولة كم؟', 'ar'], ['out', 'العمولة ٢٪ عند التحويل فقط، والمعاينة مجانية.', 'ar', 'text', 'sent']] },
  { lang: 'en', area: 'Business Bay', intent: 'buy', beds: 0, budget: 1100000, ref: 'CCR-1104', type: 'fitted office', turns: [['in', 'Any fitted offices on the Business Bay canal?', 'en'], ['out', 'CCR-1104 is a fitted office for 10–12 people at AED 1,100,000, one parking included.', 'en', 'text', 'read'], ['in', 'Is it tenanted?', 'en'], ['out', 'Yes, until June 2027 — I can share the yield figures.', 'en', 'text', 'delivered']] },
  { lang: 'mixed', area: 'Jumeirah Village Circle', intent: 'buy', beds: 4, budget: 2850000, ref: 'CCR-1103', type: '4BR family villa', turns: [['in', 'فيلا ٤ غرف في JVC؟', 'ar'], ['out', 'Yes — CCR-1103, a 4BR corner villa in JVC at AED 2,850,000 with a private garden.', 'en', 'text', 'read'], ['in', '学校和公园近吗؟', 'mixed'], ['out', 'نعم، المدارس والمنتزه المجتمعي على بعد دقائق مشياً.', 'ar', 'text', 'sent']] },
  { lang: 'en', area: 'Meydan', intent: 'buy', beds: 3, budget: 2100000, ref: 'CCR-1110', type: 'off-plan 3BR townhouse', turns: [['in', 'Tell me about the Meydan off-plan townhouse.', 'en'], ['out', 'CCR-1110 is a 3BR townhouse at AED 2,100,000 with a 20/50/30 plan and Q3 2028 handover.', 'en', 'text', 'read'], ['in', 'Any post-handover option?', 'en'], ['out', 'Yes, a post-handover plan is available — I will send the schedule.', 'en', 'text', 'sent']] },
  { lang: 'ar', area: 'Arabian Ranches', intent: 'rent', beds: 3, budget: 210000, ref: 'CCR-1108', type: '3BR villa', turns: [['in', 'فيلا للإيجار في المرابط العربية ٣ غرف؟', 'ar'], ['out', 'لدينا فيلا ثلاث غرف بـ ٢١٠٬٠٠٠ درهم سنوياً، حديقة منسقة ومسبح مجتمعي.', 'ar', 'text', 'read'], ['in', 'كم الدفعة؟', 'ar'], ['out', '٣ شيكات مع تأمين ٥٪.', 'ar', 'text', 'delivered']] },
  { lang: 'en', area: 'Dubai Silicon Oasis', intent: 'buy', beds: 2, budget: 1050000, ref: 'CCR-1112', type: 'investment 2BR', turns: [['in', 'Looking for a tenanted investment under 1.1M.', 'en'], ['out', 'CCR-1112 in Dubai Silicon Oasis is a tenanted 2BR at AED 1,050,000 with an attractive yield.', 'en', 'text', 'read'], ['in', 'What is the current rent?', 'en'], ['out', 'I will send the tenancy details and yield breakdown shortly.', 'en', 'text', 'sent']] },
  { lang: 'ar', area: 'Downtown Dubai', intent: 'rent', beds: 1, budget: 95000, ref: 'CCR-1102', type: '1BR near Burj Khalifa', turns: [['in', 'شقة غرفة قريبة من برج خليفة؟', 'ar'], ['out', 'نعم، شقة في داون تاون بـ ٩٥٬٠٠٠ درهم، إطلالة على برج خليفة ومطبخ مجهز.', 'ar', 'text', 'read'], ['in', 'متى المعاينة؟', 'ar'], ['out', 'المعاينات يومياً من ١٠ صباحاً، ويمكننا تأكيد موعد خلال ساعتين.', 'ar', 'text', 'sent']] },
];

const NAMES = ['ليلى حداد', 'عمر فاروق', 'Sara Mahmoud', 'Ahmed bin Sultan', 'Nadia Rahman', 'Thomas Muller', 'هند السالم', 'Michael Clarke', 'ريم عبدالله', 'Priya Nair', 'عبدالعزيز الدوسري', 'Laura Hayes', 'شهد القاسم', 'Yusuf Karim', 'منى الحارثي', 'Grace Okafor', 'سلطان المرزوقي', 'Emma Wilson', 'ليان صالح', 'David Cohen', 'ناصر العلي', 'Sophie Laurent', 'مها إبراهيم', 'Arjun Mehta', 'تركي الغامدي', 'Nina Peters', 'Daniel Aziz', 'هالة زكريا', 'Chris Evans', 'رنا سعيد', 'Jamal Hassan', 'أمل جابر', 'Ravi Shah', 'ليث منصور', 'Karen Brooks', 'فهد العتيبي', 'Maya Gupta', 'سمير خليل', 'Alice Morgan', 'زياد الحمدان'];

// 14-day curve: 40 conversations, with an open-house spike mid-fortnight.
const DAY_PLAN = [2, 1, 3, 2, 5, 4, 1, 2, 3, 6, 4, 2, 3, 2];
const GENERIC_SCORES: Score[] = ['hot', 'warm', 'cold', 'warm', 'warm', 'cold', 'hot', 'warm', 'cold', 'warm', 'cold', 'warm', 'hot', 'cold', 'warm', 'warm', 'cold', 'hot', 'warm', 'cold', 'warm', 'cold', 'warm', 'hot', 'cold', 'warm', 'cold', 'warm'];

function buildScenarios(): Scenario[] {
  const perDay = new Map<number, number>();
  for (const h of HEROES) perDay.set(h.day, (perDay.get(h.day) ?? 0) + 1);
  const out: Scenario[] = [...HEROES];
  let g = 0;
  for (let day = 0; day < 14; day++) {
    let needed = (DAY_PLAN[day] ?? 0) - (perDay.get(day) ?? 0);
    while (needed-- > 0) {
      const tpl = GENERIC_TEMPLATES[g % GENERIC_TEMPLATES.length]!;
      const score = GENERIC_SCORES[g] ?? 'cold';
      out.push({
        key: `generic-${g + 1}`,
        label: `General enquiry (${tpl.lang})`,
        day,
        lang: tpl.lang,
        name: NAMES[(HEROES.length + g) % NAMES.length] ?? `Demo Contact ${g + 1}`,
        turns: tpl.turns,
        lead: {
          score,
          status: score === 'hot' ? 'contacted' : score === 'cold' ? 'new' : 'contacted',
          intent: tpl.intent,
          area: tpl.area,
          bedrooms: tpl.beds || undefined,
          budgetMax: tpl.budget,
          timeline: score === 'hot' ? 'this week' : score === 'warm' ? '1–2 months' : 'exploring',
          buyerType: tpl.intent === 'buy' && score === 'hot' ? 'investor' : 'end_user',
          listingOfInterest: tpl.ref,
          propertyType: tpl.type,
        },
        status: score === 'cold' ? 'closed' : 'open',
      });
      g++;
    }
  }
  return out;
}

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

const money = (n: number, locale: string) => new Intl.NumberFormat(locale).format(n);

/** Key-sorted JSON string so Postgres JSONB key order cannot cause false drift. */
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${stable(o[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

// ── Loader ──────────────────────────────────────────────────────────────────
export async function runDemo(mode: Mode, prisma: PrismaClient, slug = DEMO_SLUG): Promise<void> {
  const id = idsFor(slug); // validates the demo-* prefix before anything else

  if (mode === 'reset' || mode === 'remove') {
    const existing = await prisma.tenant.findUnique({ where: { id: id.tenant } });
    if (existing) {
      if (!existing.isDemo || existing.slug !== slug) {
        throw new Error(`Safety check failed: ${id.tenant} is not a demo tenant — refusing to delete.`);
      }
      await prisma.tenant.delete({ where: { id: id.tenant } }); // DB cascades to all child rows
    }
    if (mode === 'remove') {
      console.log(`Demo data removed for "${slug}". Real tenants were not touched.`);
      return;
    }
  }

  const config = {
    name: 'Cedar & Crest Realty', isDemo: true, languages: ['ar', 'en'],
    tone: 'Warm, concise and professional. Reply in the customer’s language. Never invent numbers.',
    timezone: 'Asia/Dubai',
    openingHours: { days: [1, 2, 3, 4, 5, 6], start: '09:00', end: '19:00' },
    escalation: { lowConfidenceThreshold: 0.6, hotLeadAlert: true, offHoursAlert: false },
    retrievalConfig: { high: 0.72, low: 0.52, gapMin: 0.04 },
    alertConfig: {
      agent: { whatsappNumber: '+000-DEMO-AGENT', email: 'agent@cedarcrest.example' },
      channelPreferences: ['whatsapp', 'log'], cooldownMinutes: 60,
      quietHours: { timezone: 'Asia/Dubai', days: [0, 1, 2, 3, 4, 5, 6], start: '22:00', end: '08:00', enabled: true },
      bypassQuietHoursForUrgent: true,
    },
  };
  const existingTenant = await prisma.tenant.findUnique({ where: { id: id.tenant } });
  if (existingTenant && (!existingTenant.isDemo || existingTenant.slug !== slug)) {
    throw new Error(`Safety check failed: ${id.tenant} is not a demo tenant — refusing to write.`);
  }
  // Skip the write when nothing changed: a second `load` is a true no-op,
  // including tenant.updatedAt.
  const unchanged = existingTenant
    && existingTenant.name === config.name
    && existingTenant.timezone === config.timezone
    && existingTenant.tone === config.tone
    && stable(existingTenant.languages) === stable(config.languages)
    && stable(existingTenant.openingHours) === stable(config.openingHours)
    && stable(existingTenant.escalation) === stable(config.escalation)
    && stable(existingTenant.retrievalConfig) === stable(config.retrievalConfig)
    && stable(existingTenant.alertConfig) === stable(config.alertConfig);
  const tenant = existingTenant
    ? unchanged ? existingTenant : await prisma.tenant.update({ where: { id: id.tenant }, data: { slug, ...config } })
    : await prisma.tenant.create({ data: { id: id.tenant, slug, ...config } });
  const tid = tenant.id;

  // One dedicated WhatsApp row per demo tenant. Resolve it by (tenant, channel),
  // NOT by the placeholder externalAccountRef: set-channel-credentials.ts
  // replaces that ref with the real Meta phone_number_id, and a later `load`
  // must keep it instead of trying to insert a second row for the same channel.
  const channelWhere = { tenantId_channel: { tenantId: tid, channel: 'whatsapp' as const } };
  const existingChannel = await prisma.tenantChannel.findUnique({
    where: channelWhere,
    select: { id: true },
  });
  if (existingChannel) {
    await prisma.tenantChannel.update({
      where: channelWhere,
      data: { displayName: 'Cedar & Crest — Demo WhatsApp', status: 'connected' },
    });
  } else {
    await prisma.tenantChannel.create({
      data: {
        id: id.channel,
        tenantId: tid,
        channel: 'whatsapp',
        externalAccountRef: id.channelRef,
        displayName: 'Cedar & Crest — Demo WhatsApp',
        status: 'connected',
      },
    });
  }

  for (let i = 0; i < LISTINGS.length; i++) {
    const l = LISTINGS[i]!;
    const data = {
      reference: l.ref, title: l.title, propertyType: l.type, purpose: l.purpose, price: l.price,
      currency: 'AED', area: l.area, bedrooms: l.beds, sizeSqft: l.sqft, status: l.status,
      viewingAvailability: l.view, paymentPlanNotes: l.plan,
      photoUrl: `https://images.example.com/${l.ref.toLowerCase()}/cover.jpg`,
      portalUrl: `https://portal.example.com/${l.ref.toLowerCase()}`,
      description: `${l.en} ${l.ar}`, descriptionEn: l.en, descriptionAr: l.ar,
    };
    await prisma.listing.upsert({
      where: { tenantId_reference: { tenantId: tid, reference: l.ref } },
      update: data,
      create: { id: id.listing(i + 1), tenantId: tid, ...data },
    });
  }

  for (const faq of FAQS) {
    const existing = await prisma.faqChunk.findFirst({ where: { tenantId: tid, title: faq.title }, select: { id: true } });
    if (existing) continue;
    await prisma.faqChunk.create({ data: { tenantId: tid, language: faq.lang, title: faq.title, content: faq.content } });
  }
  for (const [canonical, alias, lang] of ALIASES) {
    await prisma.areaAlias.upsert({
      where: { tenantId_alias: { tenantId: tid, alias } },
      update: { canonicalName: canonical },
      create: { tenantId: tid, canonicalName: canonical, alias, language: lang },
    });
  }

  // Anchor the activity window: day 0 = 13 days ago, day 13 = today.
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const dayStart = (day: number) => new Date(today.getTime() - (13 - day) * 86_400_000);
  const at = (day: number, hour: number, minute: number) => new Date(dayStart(day).getTime() + hour * 3_600_000 + minute * 60_000);

  const scenarios = buildScenarios();
  const convData: Prisma.ConversationUncheckedCreateInput[] = [];
  const msgData: Prisma.MessageUncheckedCreateInput[] = [];
  const leadData: Prisma.LeadUncheckedCreateInput[] = [];
  const handoffData: Prisma.HandoffUncheckedCreateInput[] = [];
  const notifData: Prisma.NotificationUncheckedCreateInput[] = [];
  const usageData: Prisma.UsageLogUncheckedCreateInput[] = [];
  let msgN = 0, notifN = 0, usageN = 0, handoffN = 0, notifKey = 0;

  for (let i = 0; i < scenarios.length; i++) {
    const s = scenarios[i]!;
    const n = i + 1;
    const rand = rng(10_000 + n * 7919);
    const convId = id.conv(n);
    const phone = `+000-DEMO-${String(n).padStart(4, '0')}`;
    const hour = 9 + ((n * 3 + s.day) % 11);
    let minute = Math.floor(rand() * 50);
    const first = at(s.day, hour, minute);
    let lastInbound = first;
    let last = first;

    for (let j = 0; j < s.turns.length; j++) {
      const [dir, body, lang, type = 'text', delivery] = s.turns[j]!;
      const when = at(s.day, hour, Math.min(59, minute));
      minute += 1 + Math.floor(rand() * 4);
      last = when;
      if (dir === 'in') lastInbound = when;
      msgData.push({
        id: id.msg(++msgN), tenantId: tid, conversationId: convId, direction: dir === 'in' ? 'inbound' : 'outbound',
        channel: 'whatsapp', type, language: lang, body,
        providerMessageId: `demo-${slug}-wamid-${msgN}`,
        mediaId: type === 'audio' ? `demo-audio-${msgN}` : null,
        mediaMimeType: type === 'audio' ? 'audio/ogg' : null,
        deliveryStatus: dir === 'out' ? (delivery ?? 'delivered') : null,
        sentiment: body.includes('زعلان') || body.includes('مبالغ') ? 'negative' : null,
        createdAt: when,
      });
    }

    let leadId: string | null = null;
    if (s.lead) {
      leadId = id.lead(n);
      const l = s.lead;
      const scoreUpdated = new Date(lastInbound.getTime() + 60_000);
      leadData.push({
        id: leadId, tenantId: tid, conversationId: convId,
        intent: l.intent ?? null, budgetMin: l.budgetMin ? String(l.budgetMin) : null,
        budgetMax: l.budgetMax ? String(l.budgetMax) : null, currency: 'AED',
        area: l.area ?? null, bedrooms: l.bedrooms ?? null, propertyType: l.propertyType ?? null,
        timeline: l.timeline ?? null, buyerType: l.buyerType ?? null,
        isInvestor: l.buyerType === 'investor', name: s.name, phone,
        language: s.lang === 'mixed' ? 'ar' : s.lang, sourceChannel: 'whatsapp',
        listingOfInterest: l.listingOfInterest ?? null,
        score: l.score, previousScore: l.previousScore ?? null,
        scoreReasons: [
          l.budgetMax ? `budget max ${money(l.budgetMax, 'en-US')} AED` : 'budget not stated',
          l.area ? `area: ${l.area}` : 'area not stated',
          l.timeline === 'immediate' || l.timeline === 'this week' ? 'urgent timeline' : 'timeline: exploratory',
        ],
        scoreUpdatedAt: scoreUpdated,
        status: l.status, firstContactAt: first, createdAt: first,
      });
    }

    let handoffId: string | null = null;
    if (s.handoff) {
      handoffId = id.handoff(++handoffN);
      const opened = new Date(last.getTime() + 20_000);
      const resolved = s.handoff.status === 'resolved' || s.handoff.status === 'acknowledged'
        ? new Date(opened.getTime() + (20 + handoffN * 7) * 60_000) : null;
      handoffData.push({
        id: handoffId, tenantId: tid, conversationId: convId, leadId,
        reason: s.handoff.reason, status: s.handoff.status, context: s.handoff.context as Prisma.InputJsonValue,
        notifiedAt: new Date(opened.getTime() + 5_000), resolvedAt: resolved, createdAt: opened,
      });
      notifData.push({
        id: id.notif(++notifN), tenantId: tid, leadId, conversationId: convId, handoffId,
        channel: handoffN % 4 === 0 ? 'log' : 'whatsapp', trigger: 'handoff',
        dedupeKey: `demo-${slug}-handoff-${handoffId}`,
        status: s.handoff.status === 'open' ? 'queued' : 'sent', attempts: s.handoff.status === 'open' ? 0 : 1,
        payload: { reason: s.handoff.reason, gist: s.handoff.context.gist ?? '', customer: s.name, phoneMasked: '+000-DEMO-••••', demo: true },
        queuedAt: opened, sentAt: s.handoff.status === 'open' ? null : new Date(opened.getTime() + 9_000), createdAt: opened,
      });
    }

    if (s.lead?.score === 'hot') {
      const when = new Date(lastInbound.getTime() + 30_000);
      const status = notifKey % 5 === 3 ? 'failed' : notifKey % 6 === 4 ? 'skipped' : 'sent';
      notifData.push({
        id: id.notif(++notifN), tenantId: tid, leadId, conversationId: convId, handoffId,
        channel: notifKey % 3 === 2 ? 'log' : 'whatsapp', trigger: 'lead_hot',
        dedupeKey: `demo-${slug}-hot-${leadId}`,
        status, attempts: status === 'sent' ? 1 : status === 'failed' ? 3 : 0,
        lastError: status === 'failed' ? 'demo: simulated Meta 5xx (fake)' : null,
        skipReason: status === 'skipped' ? 'demo: quiet hours, no approved template' : null,
        payload: { customer: s.name, phoneMasked: '+000-DEMO-••••', area: s.lead.area, budgetMax: s.lead.budgetMax, score: 'hot', demo: true },
        queuedAt: when, sentAt: status === 'sent' ? new Date(when.getTime() + 6_000) : null,
        failedAt: status === 'failed' ? new Date(when.getTime() + 60_000) : null, createdAt: when,
      });
      notifKey++;
    }
    if (s.key === 'viewing') {
      const when = new Date(last.getTime() + 15_000);
      notifData.push({
        id: id.notif(++notifN), tenantId: tid, leadId, conversationId: convId,
        channel: 'whatsapp', trigger: 'viewing_request', dedupeKey: `demo-${slug}-viewing-${convId}`,
        status: 'sent', attempts: 1, payload: { customer: s.name, listing: 'CCR-1109', slot: 'Sunday 11:00', demo: true },
        queuedAt: when, sentAt: new Date(when.getTime() + 4_000), createdAt: when,
      });
    }
    if (s.lead?.previousScore) {
      const when = new Date(lastInbound.getTime() + 45_000);
      notifData.push({
        id: id.notif(++notifN), tenantId: tid, leadId, conversationId: convId,
        channel: 'log', trigger: 'lead_upgraded', dedupeKey: `demo-${slug}-upgrade-${leadId}`,
        status: 'sent', attempts: 1, payload: { customer: s.name, from: s.lead.previousScore, to: s.lead.score, demo: true },
        queuedAt: when, sentAt: new Date(when.getTime() + 3_000), createdAt: when,
      });
    }

    // 2–4 usage rows per conversation: understanding, generation, embedding.
    const steps = msgN % 3 === 0 ? ['understanding', 'generation', 'embedding'] : ['understanding', 'generation'];
    for (const step of steps) {
      const isEmb = step === 'embedding';
      const tin = isEmb ? 40 + Math.floor(rand() * 80) : 480 + Math.floor(rand() * 900);
      const tout = isEmb ? 0 : 120 + Math.floor(rand() * 260);
      const lat = isEmb ? 90 + Math.floor(rand() * 320) : 520 + Math.floor(rand() * 1900);
      const cost = (tin / 1_000_000 * 0.1 + tout / 1_000_000 * 0.3).toFixed(6);
      usageData.push({
        id: id.usage(++usageN), tenantId: tid,
        kind: isEmb ? 'llm_embedding' : 'llm_completion',
        tokensIn: tin, tokensOut: tout,
        model: isEmb ? 'mistral-embed' : 'mistral-small-latest',
        costEstimate: cost, conversationId: convId, step, latencyMs: lat,
        createdAt: new Date(last.getTime() - (steps.length - steps.indexOf(step)) * 2_000),
      });
    }

    convData.push({
      id: convId, tenantId: tid, channel: 'whatsapp',
      channelContactRef: `demo-wa-contact-${String(n).padStart(2, '0')}`,
      language: s.lang === 'mixed' ? 'ar' : s.lang,
      status: s.status ?? (s.handoff ? 'handed_off' : 'open'),
      summary: `${s.label}: ${s.name}. ${s.lead?.area ?? 'general enquiry'}.`,
      entities: {
        purpose: s.lead?.intent ?? null, area: s.lead?.area ?? null,
        bedrooms: s.lead?.bedrooms ?? null, budgetMax: s.lead?.budgetMax ?? null,
        listing: s.lead?.listingOfInterest ?? null,
      },
      lastInboundAt: lastInbound, createdAt: first, updatedAt: last,
    });
  }

  // Insert activity only when missing: re-running `load` is a true no-op.
  for (const c of convData) {
    await prisma.conversation.upsert({ where: { id: c.id }, update: {}, create: c });
  }
  await prisma.lead.createMany({ data: leadData, skipDuplicates: true });
  await prisma.handoff.createMany({ data: handoffData, skipDuplicates: true });
  await prisma.notification.createMany({ data: notifData, skipDuplicates: true });
  await prisma.message.createMany({ data: msgData, skipDuplicates: true });
  await prisma.usageLog.createMany({ data: usageData, skipDuplicates: true });

  console.log(
    `Demo OK [${mode}/${slug}]: ${LISTINGS.length} listings, ${FAQS.length} FAQ chunks, ${ALIASES.length} aliases, ` +
    `${convData.length} conversations, ${msgData.length} messages, ${leadData.length} leads, ` +
    `${handoffData.length} handoffs, ${notifData.length} notifications, ${usageData.length} usage logs. ` +
    `All data is fictional and labelled isDemo=true.`,
  );
}

// ── CLI ─────────────────────────────────────────────────────────────────────
const isCli = require.main === module;
if (isCli) {
  const mode = (process.argv[2] ?? 'load') as Mode;
  if (!['load', 'reset', 'remove'].includes(mode)) {
    console.error('Usage: ts-node scripts/seed-demo.ts [load|reset|remove]');
    process.exit(1);
  }
  const prisma = new PrismaClient();
  runDemo(mode, prisma)
    .catch((err) => { console.error(err); process.exitCode = 1; })
    .finally(async () => { await prisma.$disconnect(); });
}
