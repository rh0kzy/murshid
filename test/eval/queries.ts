/**
 * Bilingual retrieval evaluation queries against the seed data.
 * Each query: text, expected listing references / FAQ titles (top-1 if listed
 * first, top-3 if any match), and scope ('listing' | 'faq' | 'out_of_scope').
 *
 * Conventions:
 * - top1Hit = results.listings[0].reference === expected[0] (for listings)
 *             or results.faqs[0].title === expected[0] (for FAQs)
 * - top3Hit = any expected id appears in the top-3 of the expected kind
 * - out_of_scope queries have empty expected ids; they are evaluated as
 *   "confidence !== high" (should NOT be answered confidently).
 */
export interface EvalQuery {
  text: string;
  kind: 'listing' | 'faq' | 'out_of_scope';
  expected: string[];
}

export const EVAL_QUERIES: EvalQuery[] = [
  // ── Listings: English ──────────────────────────────────────────────────
  { text: 'sea view apartment for sale in Dubai Marina', kind: 'listing', expected: ['HZN-1001'] },
  { text: '2 bedroom apartment dubai marina sea view', kind: 'listing', expected: ['HZN-1001'] },
  { text: 'looking to rent 1 bedroom in downtown dubai', kind: 'listing', expected: ['HZN-1002'] },
  { text: 'family villa 4 bedrooms JVC for sale', kind: 'listing', expected: ['HZN-1003'] },
  { text: 'office for sale business bay fitted', kind: 'listing', expected: ['HZN-1004'] },
  { text: 'villa for rent palm jumeirah beach front', kind: 'listing', expected: ['HZN-1005'] },
  { text: 'off plan 2br al barsha south payment plan', kind: 'listing', expected: ['HZN-1006'] },
  { text: 'apartments under 2 million AED', kind: 'listing', expected: ['HZN-1006', 'HZN-1004', 'HZN-1003'] },
  { text: 'rental under 100k per year', kind: 'listing', expected: ['HZN-1002'] },
  { text: 'do you have 4 bedroom houses?', kind: 'listing', expected: ['HZN-1003', 'HZN-1005'] },
  { text: 'investment opportunity JVC villa', kind: 'listing', expected: ['HZN-1003'] },
  { text: 'furnished apartment for rent downtown burj view', kind: 'listing', expected: ['HZN-1002'] },
  { text: 'marina apartment 2 bedrooms for sale budget 3 million', kind: 'listing', expected: ['HZN-1001'] },
  { text: 'show me 2M properties', kind: 'listing', expected: ['HZN-1006', 'HZN-1004', 'HZN-1003', 'HZN-1001'] },

  // ── Listings: Arabic ───────────────────────────────────────────────────
  { text: 'شقة للبيع في دبي مارينا بغرفتين', kind: 'listing', expected: ['HZN-1001'] },
  { text: 'اريد استئجار شقة غرفة في وسط المدينة', kind: 'listing', expected: ['HZN-1002'] },
  { text: 'فيلا عائلية للبيع في قرية جميرا الدائرية', kind: 'listing', expected: ['HZN-1003'] },
  { text: 'مكتب للبيع في الخليج التجاري', kind: 'listing', expected: ['HZN-1004'] },
  { text: 'استئجار فيلا نخلة جميرا', kind: 'listing', expected: ['HZN-1005'] },
  { text: 'شقة على الخارطة للبيع في البرشة الجنوبية', kind: 'listing', expected: ['HZN-1006'] },
  { text: 'شقه للبيع في المارينا', kind: 'listing', expected: ['HZN-1001'] },
  { text: 'شقق تحت مليونين', kind: 'listing', expected: ['HZN-1006', 'HZN-1004', 'HZN-1003'] },

  // ── Mixed / Arabizi ───────────────────────────────────────────────────
  { text: 'salam, looking for 2br apartment marina sale', kind: 'listing', expected: ['HZN-1001'] },
  { text: 'price of marina gate apartment ya sheikh', kind: 'listing', expected: ['HZN-1001'] },
  { text: 'ابي فيلا ٤ غرف في jvc', kind: 'listing', expected: ['HZN-1003'] },

  // ── FAQ / policy ──────────────────────────────────────────────────────
  { text: 'what is your commission?', kind: 'faq', expected: ['Agency commission', 'عمولة الوكالة'] },
  { text: 'كم عمولتكم؟', kind: 'faq', expected: ['عمولة الوكالة', 'Agency commission'] },
  { text: 'what documents do i need to rent?', kind: 'faq', expected: ['Documents needed to rent', 'الوثائق المطلوبة للايجار'] },
  { text: 'وش المستندات المطلوبة للايجار', kind: 'faq', expected: ['الوثائق المطلوبة للايجار', 'Documents needed to rent'] },
  { text: 'متى تفتحون؟', kind: 'faq', expected: ['ساعات العمل', 'Opening hours'] },
  { text: 'what are your opening hours?', kind: 'faq', expected: ['Opening hours', 'ساعات العمل'] },
  { text: 'can i book a viewing on sunday?', kind: 'faq', expected: ['Viewing policy', 'مواعيد المعاينة'] },
  { text: 'كيف أعمل معاينة للشقة؟', kind: 'faq', expected: ['مواعيد المعاينة', 'Viewing policy'] },
  { text: 'how does the payment plan work for off-plan?', kind: 'faq', expected: ['Off-plan payment plans'] },
  { text: 'is the deposit refundable?', kind: 'faq', expected: ['Security deposit policy'] },
  { text: 'متى يرجع العربون؟', kind: 'faq', expected: ['Security deposit policy', 'عمولة الوكالة'] },

  // ── Out of scope (must NOT be answered confidently) ───────────────────
  { text: 'do you sell cars?', kind: 'out_of_scope', expected: [] },
  { text: "what's the weather today in london?", kind: 'out_of_scope', expected: [] },
  { text: 'هل عندكم توظيف؟', kind: 'out_of_scope', expected: [] },
  { text: 'order pizza delivery', kind: 'out_of_scope', expected: [] },
];
