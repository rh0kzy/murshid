import { parseCsv, csvRowToListing } from './csv';

const CSV = `reference,title,property_type,purpose,price,currency,area,bedrooms,size_sqft,status,viewing_availability,payment_plan_notes,portal_url,description,description_ar,description_en
HZN-2001,"Marina Tower, 2BR",apartment,sale,2500000,AED,Dubai Marina,2,1400,active,Daily,20% DP,https://x.test/1,Sea view,شقة بمرسين,Sea view en`;

describe('CSV parsing', () => {
  it('parses quoted fields with commas', () => {
    const rows = parseCsv(CSV);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.['title']).toBe('Marina Tower, 2BR');
    expect(rows[0]?.['reference']).toBe('HZN-2001');
  });

  it('handles CRLF and BOM', () => {
    const rows = parseCsv(`\uFEFFa,b\r\n1,2\r\n`);
    expect(rows[0]).toEqual({ a: '1', b: '2' });
  });

  it('maps numeric columns and empties to the right types', () => {
    const rows = parseCsv(CSV);
    const listing = csvRowToListing(rows[0]!);
    expect(listing['price']).toBe(2500000);
    expect(listing['bedrooms']).toBe(2);
    expect(listing['descriptionAr']).toBe('شقة بمرسين');
    // empty optional column → null (key is camelized)
    const withEmpty = parseCsv(CSV.replace(',Daily,', ',,'))[0]!;
    expect(csvRowToListing(withEmpty)['viewingAvailability']).toBeNull();
  });
});
