# PO & Bill Storage App (with Tally Prime Integration)

A self-contained Node.js web app for managing Purchase Orders and storing/tracking vendor bills, with a direct sync to Tally Prime.

## Features

1. PO creation & auto-numbering (PO-2026-0001, etc.)
2. Multi-step approval workflow with history log
3. PO status tracking (Draft → Pending → Approved → Ordered → Received → Closed)
4. Bill/invoice upload (PDF or image) linked to a PO, with support for **multiple scanned pages/copies per bill**, added any time (not just at creation)
5. Payment status tracking (Unpaid / Partially Paid / Paid) with due dates
6. Vendor directory with contact info, GSTIN, payment terms
7. Advanced search & filters (vendor, status, date range, keyword)
8. Tagging/categorization by department and tag
9. Dashboard with spend analytics, top vendors, status breakdown
10. Full audit trail (who did what, when)
11. CSV export of POs and Bills
12. Per-record detail pages and history
13. **Tally Prime integration** — push approved POs into Tally as Purchase Order vouchers, and import vendor ledgers / stock items from Tally
14. **GST** — per-line HSN/SAC code, GST rate slabs, and automatic CGST+SGST (same state) vs IGST (different state) split based on your business state vs. the vendor's state
15. **TDS** — section-wise deduction (194C, 194J, 194H, 194I, 194Q, 194A) on bills, with vendor-level defaults and a computed net payable
16. **VAT** — alternate per-line tax type for non-GST categories (e.g. petroleum, alcohol) or legacy records
17. **Excel bulk import** — download a template, fill in many POs or Bills at once, and upload to create them all in one go
18. **Data processing consent** — email a vendor a consent request for collecting/processing their personal data, with a public accept/decline page and a tracked status per vendor
19. **Downloadable PO document** — generate a formatted, multi-page-safe PDF of any Purchase Order (letterhead, vendor details, line items, tax breakup, signature block) straight from the PO page
20. **Login & authentication** — the whole app (except the vendor-facing consent page) is gated behind a login screen, with a one-time first-run setup wizard to create the admin account, a change-password screen, and a company-branded sidebar/favicon

## Login & Authentication

- **First run**: since there's no default account, the first time you open the app you're taken to a one-time **setup wizard** to create your admin username and password. There's nothing to look up or reset beforehand — just pick a username and password on that first screen.
- **Every visit after that** requires signing in at **/login**. Sessions last 7 days (via a secure, httpOnly cookie) before you need to sign in again, and restarting the app does **not** log everyone out (the session secret is stored in the database, not regenerated on boot).
- **Change your password** any time from **Account** (bottom of the sidebar) — you'll need your current password to set a new one.
- **Logout** is also in the sidebar, right under your username.
- Everything that could expose business or vendor data — dashboard, POs, bills, vendors, Tally settings, uploaded scans under `/uploads` — now requires being signed in. The one deliberate exception is the vendor-facing **consent accept/decline page** (`/consent/:token`), which stays public since a vendor clicking the link in their email should never be asked to log in to your system.
- There's only a single shared admin account in this version — no per-user roles or multiple accounts yet. If you want multi-user support (e.g. separate logins per staff member, or read-only roles), let me know and I can add it.
- **Light / Dark / Auto theme** — a ☀️ / 🌙 / 🖥️ toggle sits at the top of the sidebar (and in the same spot on the setup/login screens) to switch between light mode, dark mode, or following your system setting. Your choice is remembered per browser.

## Downloading a Purchase Order as a PDF

- Open any PO and click **"Download PO (PDF)"** (also available as a quick "PDF" button on the PO list).
- The PDF uses your **Business Settings** (company name, address, phone, email, GSTIN) as the letterhead, and the vendor's own address/GSTIN/state from the vendor record — fill those in first for a complete document.
- Line items, HSN/SAC codes, the GST/VAT breakup, and the grand total are all included, with CGST+SGST or IGST labelled correctly based on whether the PO is intra-state or inter-state.
- POs with many line items automatically flow onto additional pages, with the item table header repeated and page numbers ("Page X of Y") on every page.
- Amounts are shown as "Rs." rather than the ₹ symbol — the PDF's standard font doesn't include that glyph, so "Rs." is used for reliable rendering in every PDF viewer and printer.

## Storing scanned bills/invoices

- When creating a bill you can attach a scanned PDF or image (JPG/PNG/WEBP), up to 15MB.
- From a bill's detail page you can add more scanned copies at any time (e.g. a multi-page invoice scanned as separate images, or a copy you didn't have when the bill was first entered) and remove any individual copy.
- Files are stored in the `uploads/` folder and served at `/uploads/...`; the bills list shows a 📎 count so you can see at a glance which bills still need a scan attached.
- Deleting a bill also deletes its scanned files from disk.
- Bills created via the Excel bulk-import have no scan attached automatically — open the created bill afterward and add its scan(s) there.

## Setting up vendor data-consent requests

1. Go to **Email Settings** and enter your SMTP details (host, port, username/password, from name/email), an **App Base URL** (the address vendors will use to open the consent link — e.g. your machine's LAN IP like `http://192.168.1.50:3000`, or a public domain if you've deployed this somewhere reachable from outside), and the **Consent Request Text** shown to vendors (edit this to reflect what you actually collect and why — it isn't legal advice).
2. Use **Send a Test Email** on that page to confirm your SMTP settings work before emailing real vendors.
3. On a vendor's detail page, click **Send Consent Request** (requires the vendor to have an email on file). This emails them a link to a standalone page where they can click "I Consent" or "I Decline" — no login needed.
4. The vendor's consent status (Not Requested / Sent / Consented / Declined) shows on the vendor list and detail page, along with a history of every request sent and how it was answered.
5. Note: the consent link only works if the vendor's browser can actually reach your **App Base URL** — if this app runs only on `localhost`, a vendor on another computer or network won't be able to open it. Run it on a reachable machine/IP, or deploy it somewhere with a real address, for this to work outside your own computer.

## Bulk-creating POs or Bills from Excel

1. From the **Purchase Orders** or **Bills** page, click **Import from Excel** and then **Download Template**.
2. Fill in one row per line item (POs) or one row per bill (Bills). The template's first few rows are worked examples — replace them with your own data.
3. For POs: rows that share the same **PO Group**, **Vendor Name** and **Order Date** are combined into a single PO with multiple line items. Leave PO Group blank for a one-item PO.
4. For Bills: each row is one bill. Set **PO Number** to link it to an existing PO, or leave it blank.
5. The **Vendor Name** in each row must match an existing vendor (case-insensitive) — add vendors first if needed.
6. Upload the filled-in file. The import screen reports how many records were created and lists anything skipped (e.g. an unrecognized vendor name) so nothing fails silently.

## Setting up GST / TDS / VAT

1. Go to **Business Settings** and set your company's state and GSTIN, plus the exact Tally ledger names you use for CGST/SGST/IGST/VAT (these must match ledgers already created in Tally under Duties & Taxes).
2. On each **Vendor**, set their state (this is compared to your business state to decide CGST+SGST vs IGST) and, optionally, a default TDS section/rate so new bills from them pre-fill.
3. When creating a **PO**, each line item gets a Tax Type (GST/VAT/Exempt), a rate, and an HSN/SAC code — the app computes the CGST/SGST/IGST/VAT split automatically and shows it on the PO detail page.
4. When recording a **Bill**, linking it to a PO auto-fills the amount and GST breakup; the TDS section/rate fields compute the TDS amount and net payable to the vendor live as you type.
5. Pushing a PO to Tally now also posts CGST/SGST/IGST/VAT as separate ledger lines (using the ledger names from Business Settings), not just the line-item totals.

## Setup

```bash
npm install
npm start
```

The app runs at **http://localhost:3000**. Data is stored locally in `db/app.db` (SQLite) — no external database needed. Uploaded bills are stored in `/uploads`.

The first time you open it, you'll land on a one-time setup screen to create your admin login (see **Login & Authentication** above) — there's no default username/password to look up.

## Connecting to Tally Prime

Tally's integration works over its local XML/HTTP server, not a cloud API — so this app and Tally need to be reachable on the same network.

1. **Open Tally Prime** and load the company you want to sync with.
2. Enable Tally's server: **F1 (Help) → Settings → Connectivity → Client/Server configuration → TCP/IP Server** (or in older versions, Gateway of Tally → F12 Configure → Advanced Configuration → enable ODBC Server). Note the port — default is **9000**.
3. In this app, go to **Tally Integration** in the sidebar and enter:
   - **Host**: `localhost` if this app runs on the same PC as Tally, otherwise Tally's LAN IP address
   - **Port**: whatever Tally is listening on (default 9000)
   - **Company Name**: the exact company name as it appears in Tally
4. Click **Test Connection** to confirm Tally responds.
5. Use **Import Vendor Ledgers** / **Import Stock Items** to see the exact names Tally expects — copy these into a vendor's "Tally Ledger Name" field or a PO line item's "Tally Stock Item" field so the sync matches the right account/item.
6. On any PO's detail page, click **Push to Tally** to create a Purchase Order voucher in Tally against that vendor, with the PO's line items as inventory entries.

If Tally isn't reachable, the sync fails gracefully with a clear error message (e.g. connection refused) — it won't crash the app or corrupt data.

## Deployment

This app is a long-running Node/Express server with a local SQLite database file and local file storage for uploaded bill/invoice scans — it wants a host with **persistent disk and a persistent process**, not a serverless one.

- **Recommended: Railway, Render, Fly.io, or any VPS.** Point it at this repo, set a start command of `node server.js`, and it runs exactly as built — no code changes needed. Data and uploads persist normally.
- **Vercel (or other serverless hosts):** supported as a demo/preview only. A `vercel.json` is included, and the database/upload paths automatically redirect to `/tmp` when the `VERCEL` environment variable is set, so the app won't crash trying to write to a read-only filesystem. However, **`/tmp` is wiped on every cold start and isn't shared across instances** — so purchase orders, bills, vendors, settings, and the login account you create can all disappear without warning, sometimes between two requests seconds apart. Don't use this for anything you need to keep. If you want this working properly on Vercel, the database needs to move to a hosted service (e.g. Vercel Postgres or Neon) and uploads to object storage (e.g. Vercel Blob) — ask and this can be built out.

## Notes

- Running this on a server away from Tally (e.g. a cloud VM) won't work for the Tally features, since Tally's server is LAN-only — keep this app on the same machine or local network as Tally for that piece. The PO/bill management features work regardless.
- Default port for this app is 3000 (set `PORT` env var to change it).
- To reset all data, stop the app and delete `db/app.db` (and `.db-shm`/`.db-wal` if present).
