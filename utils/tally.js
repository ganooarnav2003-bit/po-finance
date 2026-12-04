// Tally Prime integration via its local XML/HTTP gateway.
// Tally must have the ODBC/XML server enabled: F1 (Help) > Settings > Connectivity
// > Client/Server configuration > TCP/IP Server, with a port (default 9000).
const axios = require('axios');
const xml2js = require('xml2js');
const dayjs = require('dayjs');
const db = require('../db/db');

function getSettings() {
  return db.prepare('SELECT * FROM tally_settings ORDER BY id DESC LIMIT 1').get();
}

function getBaseUrl() {
  const s = getSettings();
  return `http://${s.host}:${s.port}`;
}

function escapeXml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// --- Test connectivity ---
async function testConnection() {
  try {
    const res = await axios.post(getBaseUrl(), '<ENVELOPE></ENVELOPE>', {
      headers: { 'Content-Type': 'text/xml' },
      timeout: 5000,
    });
    return { ok: true, message: 'Connected to Tally', raw: res.data };
  } catch (err) {
    return { ok: false, message: err.code === 'ECONNREFUSED'
      ? 'Could not reach Tally. Make sure Tally Prime is open, the company is loaded, and the XML server is enabled on this port.'
      : err.message };
  }
}

// --- Build Purchase Order voucher XML and push to Tally ---
async function exportPOToTally(po, items, vendor) {
  const settings = getSettings();
  const company = settings.company_name || '';
  const voucherDate = dayjs(po.order_date).format('YYYYMMDD');
  const partyLedger = vendor.tally_ledger_name || vendor.name;

  // Inventory lines carry the taxable (pre-tax) value; GST/VAT are posted as separate tax ledger lines below.
  const inventoryEntries = items
    .map((it) => {
      const stockItem = it.tally_stock_item_name || it.item_name;
      const taxableAmount = it.taxable_amount != null ? it.taxable_amount : it.line_total;
      return `
        <ALLINVENTORYENTRIES.LIST>
          <STOCKITEMNAME>${escapeXml(stockItem)}</STOCKITEMNAME>
          <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
          <RATE>${it.unit_price}/${escapeXml(it.unit || 'Nos')}</RATE>
          <AMOUNT>${taxableAmount}</AMOUNT>
          <ACTUALQTY>${it.quantity} ${escapeXml(it.unit || 'Nos')}</ACTUALQTY>
          <BILLEDQTY>${it.quantity} ${escapeXml(it.unit || 'Nos')}</BILLEDQTY>
        </ALLINVENTORYENTRIES.LIST>`;
    })
    .join('');

  // Tax ledger lines - only emitted when the PO actually carries that tax, using ledger names from Business Settings.
  const taxLedgerLines = [];
  const business = require('../db/db').prepare('SELECT * FROM business_settings ORDER BY id DESC LIMIT 1').get();
  const addTaxLine = (ledgerName, amount) => {
    if (amount && amount > 0) {
      taxLedgerLines.push(`
        <LEDGERENTRIES.LIST>
          <LEDGERNAME>${escapeXml(ledgerName)}</LEDGERNAME>
          <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
          <AMOUNT>${amount}</AMOUNT>
        </LEDGERENTRIES.LIST>`);
    }
  };
  addTaxLine(business?.cgst_ledger_name || 'CGST', po.cgst_total);
  addTaxLine(business?.sgst_ledger_name || 'SGST', po.sgst_total);
  addTaxLine(business?.igst_ledger_name || 'IGST', po.igst_total);
  addTaxLine(business?.vat_ledger_name || 'VAT', po.vat_total);

  const xml = `<ENVELOPE>
  <HEADER>
    <TALLYREQUEST>Import Data</TALLYREQUEST>
  </HEADER>
  <BODY>
    <IMPORTDATA>
      <REQUESTDESC>
        <REPORTNAME>Vouchers</REPORTNAME>
        <STATICVARIABLES>
          <SVCURRENTCOMPANY>${escapeXml(company)}</SVCURRENTCOMPANY>
        </STATICVARIABLES>
      </REQUESTDESC>
      <REQUESTDATA>
        <TALLYMESSAGE xmlns:UDF="TallyUDF">
          <VOUCHER VCHTYPE="Purchase Order" ACTION="Create">
            <DATE>${voucherDate}</DATE>
            <EFFECTIVEDATE>${voucherDate}</EFFECTIVEDATE>
            <VOUCHERTYPENAME>Purchase Order</VOUCHERTYPENAME>
            <PARTYLEDGERNAME>${escapeXml(partyLedger)}</PARTYLEDGERNAME>
            <REFERENCE>${escapeXml(po.po_number)}</REFERENCE>
            <NARRATION>${escapeXml(po.notes || 'Created from PO & Bill Storage app')}</NARRATION>
            ${inventoryEntries}
            ${taxLedgerLines.join('')}
            <LEDGERENTRIES.LIST>
              <LEDGERNAME>${escapeXml(partyLedger)}</LEDGERNAME>
              <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
              <AMOUNT>-${po.grand_total}</AMOUNT>
            </LEDGERENTRIES.LIST>
          </VOUCHER>
        </TALLYMESSAGE>
      </REQUESTDATA>
    </IMPORTDATA>
  </BODY>
</ENVELOPE>`;

  const res = await axios.post(getBaseUrl(), xml, {
    headers: { 'Content-Type': 'text/xml' },
    timeout: 10000,
  });

  const parsed = await xml2js.parseStringPromise(res.data, { explicitArray: false });
  const body = parsed?.RESPONSE || parsed?.ENVELOPE || {};
  const created = body.CREATED || body.LINEERROR ? body : null;
  const lineError = extractText(res.data, 'LINEERROR');

  if (lineError) {
    throw new Error(`Tally rejected the voucher: ${lineError}`);
  }

  return { ok: true, raw: res.data };
}

function extractText(xmlStr, tag) {
  const match = xmlStr.match(new RegExp(`<${tag}>(.*?)</${tag}>`, 's'));
  return match ? match[1] : null;
}

// --- Fetch vendor ledgers from Tally ---
async function fetchLedgers() {
  const settings = getSettings();
  const xml = `<ENVELOPE>
    <HEADER>
      <VERSION>1</VERSION>
      <TALLYREQUEST>Export</TALLYREQUEST>
      <TYPE>Collection</TYPE>
      <ID>List of Ledgers</ID>
    </HEADER>
    <BODY>
      <DESC>
        <STATICVARIABLES>
          <SVCURRENTCOMPANY>${escapeXml(settings.company_name || '')}</SVCURRENTCOMPANY>
        </STATICVARIABLES>
        <TDL>
          <TDLMESSAGE>
            <COLLECTION NAME="List of Ledgers" ISMODIFY="No">
              <TYPE>Ledger</TYPE>
              <NATIVEMETHOD>NAME</NATIVEMETHOD>
            </COLLECTION>
          </TDLMESSAGE>
        </TDL>
      </DESC>
    </BODY>
  </ENVELOPE>`;

  const res = await axios.post(getBaseUrl(), xml, {
    headers: { 'Content-Type': 'text/xml' },
    timeout: 10000,
  });
  const parsed = await xml2js.parseStringPromise(res.data, { explicitArray: false });
  let ledgers = parsed?.ENVELOPE?.LEDGER || [];
  if (!Array.isArray(ledgers)) ledgers = [ledgers];
  return ledgers.map((l) => (l && l.$ ? l.$.NAME : l)).filter(Boolean);
}

// --- Fetch stock items from Tally ---
async function fetchStockItems() {
  const settings = getSettings();
  const xml = `<ENVELOPE>
    <HEADER>
      <VERSION>1</VERSION>
      <TALLYREQUEST>Export</TALLYREQUEST>
      <TYPE>Collection</TYPE>
      <ID>List of Stock Items</ID>
    </HEADER>
    <BODY>
      <DESC>
        <STATICVARIABLES>
          <SVCURRENTCOMPANY>${escapeXml(settings.company_name || '')}</SVCURRENTCOMPANY>
        </STATICVARIABLES>
        <TDL>
          <TDLMESSAGE>
            <COLLECTION NAME="List of Stock Items" ISMODIFY="No">
              <TYPE>Stock Item</TYPE>
              <NATIVEMETHOD>NAME</NATIVEMETHOD>
            </COLLECTION>
          </TDLMESSAGE>
        </TDL>
      </DESC>
    </BODY>
  </ENVELOPE>`;

  const res = await axios.post(getBaseUrl(), xml, {
    headers: { 'Content-Type': 'text/xml' },
    timeout: 10000,
  });
  const parsed = await xml2js.parseStringPromise(res.data, { explicitArray: false });
  let items = parsed?.ENVELOPE?.STOCKITEM || [];
  if (!Array.isArray(items)) items = [items];
  return items.map((i) => (i && i.$ ? i.$.NAME : i)).filter(Boolean);
}

module.exports = {
  getSettings,
  testConnection,
  exportPOToTally,
  fetchLedgers,
  fetchStockItems,
};
