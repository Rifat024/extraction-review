import type { RawExtraction } from '../../src';

const found = (value: string, evidence: string) => ({ value, evidence, gap_reason: null });

export const INVOICE_V1_RAW: RawExtraction = {
  invoice_number: found('INV-2025-0847', 'Invoice Number: INV-2025-0847'),
  issue_date: found('2025-09-14', 'Issue Date: 2025-09-14'),
  due_date: found('2025-10-14', 'Due Date: 2025-10-14'),
  vendor_name: found('MERIDIAN OFFICE SUPPLIES LLC', 'MERIDIAN OFFICE SUPPLIES LLC'),
  total_amount: found('5230.29', 'Total Due: $5,230.29'),
};

export const INVOICE_V2_RAW: RawExtraction = {
  invoice_number: found('INV-2025-0847', 'INV-2025-0847'),
  issue_date: found('2025-09-14', 'Issue Date: 2025-09-14'),
  due_date: found('2025-11-13', 'Due Date: 2025-11-13'),
  vendor_name: found('Meridian Office Supplies LLC', 'MERIDIAN OFFICE SUPPLIES LLC'),
  total_amount: found('6126.45', 'Total Due: $6,126.45'),
};

export const MARKET_REPORT_RAW: RawExtraction = {
  report_quarter: found('Q3 2025', 'Reporting Period: Q3 2025'),
  market_area: found('Eastport-Harborview Submarket', 'Market Area: Eastport-Harborview Submarket'),
  vacancy_rate: found('4.2', 'The overall vacancy rate declined to 4.2%'),
  average_rent_1br: found('1985', 'Average asking rent for a one-bedroom unit reached $1,985 per month'),
  year_over_year_rent_growth: found('3.8', 'a year-over-year increase of 3.8%'),
  median_household_income: { value: null, evidence: null, gap_reason: 'Not stated in the report excerpt.' },
};
