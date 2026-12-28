# Asoherbs Rewards and Autoship Design (Preview, Not Live)

Status: preview design only. Do not enable real points, autoship charges or payouts without owner approval, Paystack transfer setup, funded balance, fraud checks and live journey testing.

## Approved rules
- 1 point = ₦100. Minimum withdrawal 100 points = ₦10,000 automatic payment design, with admin approval first before Paystack transfer.
- Founding registration free for 30 days. After that ₦2,000 registration + first order.
- Qualify with first paid order delivered, minimum ₦46,999 exactly (2 tea packs qualify). Referred member self purchase points on first order: 2% only on amount above ₦46,999. Later self purchase: 2% on full amount.
- Later self purchase and autoship: 2% points.
- Referral: direct 2.5%, generation 2: 0.5%, generation 3: 0.25%. Referrer earns on the referred member's first qualifying order, then recurring only while that member stays on autoship. After the first qualifying order, no autoship means no further referrer payment.
- Autoship teas only, minimum 2 packs for affordability. Fallosure Kit cannot be on autoship.
- Points pending until payment confirmed and delivery confirmed. No self-referral. Same phone, address or card abuse blocked for review.
- Points expire after 6 months inactive. Activity resets timer. Warn before expiry.

## Cloudflare D1 schema sketch
```sql
CREATE TABLE reward_members (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, phone TEXT UNIQUE NOT NULL, email TEXT,
  referral_code TEXT UNIQUE NOT NULL, referred_by TEXT REFERENCES reward_members(id),
  founding INTEGER NOT NULL DEFAULT 0, registration_fee_paid INTEGER NOT NULL DEFAULT 0,
  qualified_at TEXT, last_activity_at TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE reward_points_ledger (
  id TEXT PRIMARY KEY, member_id TEXT NOT NULL REFERENCES reward_members(id),
  order_id TEXT, kind TEXT NOT NULL, generation INTEGER, base_amount_kobo INTEGER NOT NULL,
  points REAL NOT NULL, status TEXT NOT NULL, -- pending, available, paid, expired, reversed
  available_at TEXT, expires_at TEXT, created_at TEXT NOT NULL,
  UNIQUE(order_id, member_id, kind)
);
CREATE TABLE autoships (
  id TEXT PRIMARY KEY, member_id TEXT NOT NULL REFERENCES reward_members(id),
  product_id TEXT NOT NULL, packs INTEGER NOT NULL CHECK(packs >= 2),
  interval_days INTEGER NOT NULL DEFAULT 30, status TEXT NOT NULL, -- active, paused, cancelled
  next_charge_at TEXT, paystack_authorization_ref TEXT, created_at TEXT NOT NULL
);
CREATE TABLE reward_payouts (
  id TEXT PRIMARY KEY, member_id TEXT NOT NULL REFERENCES reward_members(id),
  points REAL NOT NULL, amount_kobo INTEGER NOT NULL, bank_code TEXT, account_last4 TEXT,
  status TEXT NOT NULL, -- queued, admin_approved, sent, failed, held
  paystack_transfer_ref TEXT, admin_approved_by TEXT, created_at TEXT NOT NULL, paid_at TEXT
);
CREATE TABLE reward_events (
  id TEXT PRIMARY KEY, member_id TEXT, event TEXT NOT NULL, detail TEXT, created_at TEXT NOT NULL
);
```

## Payout flow
1. Ledger available points reach 100.
2. System queues ₦10,000 payout and reserves 100 points. It does not send money yet.
3. Fraud checks: delivered orders, no self-referral, phone/address/card overlap, bank account name match.
4. Admin approves in admin view.
5. Paystack Transfer API sends to saved bank account from funded Paystack balance. Store transfer reference. Notify customer.
6. Failed transfer returns points to available and alerts admin. Never deduct twice: payout id is idempotency key.

## Autoship flow
Tea only, minimum 2 packs. Reminder before charge, pause/cancel anytime, charge only with saved Paystack authorization and explicit customer consent. Failed charge pauses autoship and recurring referrer payments until resolved. First qualifying order referral points already earned are not affected.

## Customer dashboard
Phone/email OTP login design, points balance and pending points, progress to 100 points, referral link and WhatsApp share, referral generations, autoship pause/cancel, payout history and bank details update with verification.

## Admin view
Members, referral tree, pending/available points, payout approval queue, fraud holds, autoship status, expiry warnings, export.
