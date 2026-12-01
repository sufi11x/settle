# Settle – IOU & Credit Ledger

A minimalist, wallet-style ledger for tracking who owes you and who you owe. Built for freelancers, small businesses and everyday IOUs.

- Net balance at a glance, with totals to receive and to pay
- "Gave" / "Received" with a custom number pad, notes and timestamps
- Activity feed grouped by day, filters (All / Owes you / You owe), search
- Payment reminders by text message, WhatsApp or Share, plus one-tap call
- Statements for 1, 3, 6, 9 or 12 months — opening/closing balance, totals, every transaction — saved or shared as PDF
- Invoices: line items, tax, due dates, notes, paid/unpaid/overdue tracking, linked to balances, exported as PDF
- Interest per contact: rate per day/week/month/year, simple or compound, start date if unpaid, optional limit; works both ways and payments settle interest first
- 13 currencies, set per contact (USD, GBP, EUR, CAD, AUD and more); totals grouped by currency
- Receipt photos on transactions (camera or gallery)
- Excel (.xlsx) export: statements by period, and all data (transactions, contacts, invoices)
- Invoices: business logo, partial payments with progress, recurring (weekly / monthly / quarterly), payment link
- Edit any transaction; record past dates (Today / Yesterday / pick a date)
- Import contacts from the phone's address book
- App lock with fingerprint, face or phone PIN
- Reminder notifications: invoices due tomorrow / today / overdue, interest starting
- Backup to a file (Drive, email, Files) and restore
- Optional account (email code sign-in) with cloud sync across devices
- Shared ledgers: invite someone with an 8-character code; both see one balance; each new entry needs the other person's confirmation (or dispute); confirmed entries are locked
- Works offline first: data lives on the device and syncs when online

## Backend (Supabase)
Project `settle` (us-east-1). Tables: `records` (personal sync), `ledgers`, `ledger_entries`; RPCs `join_ledger`, `leave_ledger`.
All tables use row-level security; shared-entry rules (only the other party can confirm, confirmed entries locked) are enforced by a database trigger.
Before launch: set the Magic Link and Confirm signup email templates to include `{{ .Token }}`, and configure custom SMTP.

## Get the APK
Every push to `main` builds an installable APK with GitHub Actions. Download it from the **Releases** page.
