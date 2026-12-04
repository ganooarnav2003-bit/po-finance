// GST, TDS and VAT helpers for Indian tax compliance.

const GST_RATES = [0, 0.1, 0.25, 1, 3, 5, 12, 18, 28];

// Common TDS sections under the Income Tax Act (not exhaustive, but covers typical procurement/services spend)
const TDS_SECTIONS = [
  { code: '194C', label: '194C - Payments to Contractors', typicalRate: 1 },
  { code: '194J', label: '194J - Professional/Technical Fees', typicalRate: 10 },
  { code: '194H', label: '194H - Commission/Brokerage', typicalRate: 5 },
  { code: '194I', label: '194I - Rent', typicalRate: 10 },
  { code: '194Q', label: '194Q - Purchase of Goods', typicalRate: 0.1 },
  { code: '194A', label: '194A - Interest (other than securities)', typicalRate: 10 },
  { code: 'OTHER', label: 'Other / Not Applicable', typicalRate: 0 },
];

const INDIAN_STATES = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat',
  'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh',
  'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab',
  'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh',
  'Uttarakhand', 'West Bengal', 'Andaman and Nicobar Islands', 'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Jammu and Kashmir', 'Ladakh',
  'Lakshadweep', 'Puducherry',
];

/**
 * Computes the tax breakup for one line item.
 * @param {number} taxableAmount - qty * unit price (before tax)
 * @param {string} taxType - 'GST' | 'VAT' | 'Exempt'
 * @param {number} ratePercent - GST% (e.g. 18) or VAT%
 * @param {boolean} isInterstate - only relevant for GST
 */
function computeLineTax(taxableAmount, taxType, ratePercent, isInterstate) {
  const result = { taxableAmount, cgst: 0, sgst: 0, igst: 0, vat: 0, lineTotal: taxableAmount };
  if (taxType === 'GST' && ratePercent > 0) {
    if (isInterstate) {
      result.igst = round2(taxableAmount * (ratePercent / 100));
    } else {
      const half = ratePercent / 2;
      result.cgst = round2(taxableAmount * (half / 100));
      result.sgst = round2(taxableAmount * (half / 100));
    }
  } else if (taxType === 'VAT' && ratePercent > 0) {
    result.vat = round2(taxableAmount * (ratePercent / 100));
  }
  result.lineTotal = round2(result.taxableAmount + result.cgst + result.sgst + result.igst + result.vat);
  return result;
}

function computeTds(taxableAmount, tdsRate) {
  const tdsAmount = round2(taxableAmount * ((tdsRate || 0) / 100));
  return tdsAmount;
}

function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

module.exports = { GST_RATES, TDS_SECTIONS, INDIAN_STATES, computeLineTax, computeTds, round2 };
