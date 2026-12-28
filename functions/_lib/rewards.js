// Shared helpers for Asoherbs Rewards API. Storage: Cloudflare D1 binding REWARDS_DB
// (preview = asoherbs-rewards-staging, production = asoherbs-rewards).
export const json = (d, s = 200, extra = {}) => new Response(JSON.stringify(d), {
  status: s,
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...extra }
});
export const clean = (v, n) => String(v ?? "").replace(/[<>\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
export function normPhone(v) {
  let p = String(v ?? "").replace(/[^\d+]/g, "");
  if (p.startsWith("0")) p = "+234" + p.slice(1);
  if (p.startsWith("234")) p = "+" + p;
  return p;
}
export async function sha256(text) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map(x => x.toString(16).padStart(2, "0")).join("");
}
export function randomCode(len = 6) {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const buf = new Uint8Array(len); crypto.getRandomValues(buf);
  return [...buf].map(b => chars[b % chars.length]).join("");
}
export async function ensureSchema(db) {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS rewards_config(key TEXT PRIMARY KEY,value TEXT NOT NULL,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`),
    db.prepare(`INSERT OR IGNORE INTO rewards_config(key,value) VALUES('founding_window_ends','2027-01-27T23:59:59+01:00'),('qualifying_first_order_ngn','46999'),('point_value_ngn','100'),('min_payout_points','100')`),
    db.prepare(`CREATE TABLE IF NOT EXISTS members(id INTEGER PRIMARY KEY AUTOINCREMENT,full_name TEXT NOT NULL,phone TEXT NOT NULL UNIQUE,email TEXT NOT NULL UNIQUE,referral_code TEXT NOT NULL UNIQUE,parent_member_id INTEGER REFERENCES members(id),parent_referral_code TEXT,is_root INTEGER NOT NULL DEFAULT 0,status TEXT NOT NULL DEFAULT 'registered',registration_type TEXT NOT NULL DEFAULT 'founding_free',registration_fee_ngn INTEGER NOT NULL DEFAULT 0,founding_joined_at TEXT,founding_free_until TEXT,qualified_at TEXT,qualifying_order_ref TEXT,bank_name TEXT,bank_account_last4 TEXT,last_activity_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS points_ledger(id INTEGER PRIMARY KEY AUTOINCREMENT,member_id INTEGER NOT NULL REFERENCES members(id),source_member_id INTEGER,order_ref TEXT,kind TEXT NOT NULL,points REAL NOT NULL,status TEXT NOT NULL DEFAULT 'pending',note TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,available_at TEXT,expires_at TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS member_login_codes(id INTEGER PRIMARY KEY AUTOINCREMENT,member_id INTEGER NOT NULL,code_hash TEXT NOT NULL,expires_at TEXT NOT NULL,used_at TEXT,attempts INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS member_sessions(id INTEGER PRIMARY KEY AUTOINCREMENT,member_id INTEGER NOT NULL,token_hash TEXT NOT NULL UNIQUE,expires_at TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,last_seen_at TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS autoships(id INTEGER PRIMARY KEY AUTOINCREMENT,member_id INTEGER NOT NULL,product_name TEXT NOT NULL,packs INTEGER NOT NULL,amount_ngn INTEGER NOT NULL,status TEXT NOT NULL DEFAULT 'paused',day_of_month INTEGER,next_charge_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS payout_requests(id INTEGER PRIMARY KEY AUTOINCREMENT,member_id INTEGER NOT NULL,points REAL NOT NULL,amount_ngn INTEGER NOT NULL,status TEXT NOT NULL DEFAULT 'pending_admin',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,decided_at TEXT)`),
    db.prepare(`INSERT OR IGNORE INTO members(full_name,phone,email,referral_code,is_root,status,registration_type) VALUES('Asoherbs Nutraceuticals Ltd','+2349067894339','info@asoherbs.com','ASOHERBS',1,'active','root')`)
  ]);
}
export async function ensureAutoshipDayColumn(db) {
  try { await db.prepare("ALTER TABLE autoships ADD COLUMN day_of_month INTEGER").run(); } catch {}
}
export function ordinalDay(day) {
  const d = Number(day);
  const suffix = (d % 100 >= 11 && d % 100 <= 13) ? "th" : ({1:"st",2:"nd",3:"rd"}[d % 10] || "th");
  return d + suffix;
}
export function nextAutoshipDate(dayOfMonth, from = new Date()) {
  const day = Math.min(31, Math.max(1, Math.trunc(Number(dayOfMonth) || 1)));
  const lagos = new Date(from.toLocaleString("en-US", { timeZone: "Africa/Lagos" }));
  let year = lagos.getFullYear(), month = lagos.getMonth();
  const make = (y, m) => {
    const lastDay = new Date(y, m + 1, 0).getDate();
    const d = Math.min(day, lastDay);
    return { year: y, month: m, day: d, iso: `${y}-${String(m+1).padStart(2,"0")}-${String(d).padStart(2,"0")}T09:00:00+01:00` };
  };
  let next = make(year, month);
  const todayKey = year * 10000 + (month + 1) * 100 + lagos.getDate();
  const nextKey = next.year * 10000 + (next.month + 1) * 100 + next.day;
  if (nextKey < todayKey || (nextKey === todayKey && lagos.getHours() >= 9)) {
    month += 1; if (month > 11) { month = 0; year += 1; }
    next = make(year, month);
  }
  return next.iso;
}
export async function createSession(db, memberId) {
  const token = randomCode(24) + randomCode(24);
  const hash = await sha256(token);
  await db.prepare("INSERT INTO member_sessions(member_id,token_hash,expires_at) VALUES(?,?,datetime('now','+30 days'))").bind(memberId, hash).run();
  return `asoherbs_member=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${30 * 24 * 3600}`;
}
export async function memberFromRequest(db, request) {
  const cookie = request.headers.get("Cookie") || "";
  const m = cookie.match(/asoherbs_member=([A-Za-z0-9]+)/);
  if (!m) return null;
  const hash = await sha256(m[1]);
  const row = await db.prepare(`SELECT mb.* FROM member_sessions s JOIN members mb ON mb.id=s.member_id WHERE s.token_hash=? AND s.expires_at>datetime('now')`).bind(hash).first();
  return row || null;
}
export const AUTOSHIP_TEAS = {
  "fibrocare-tea": "Fibrocare Tea",
  "dang-shen-tea": "Dang Shen Tea",
  "cang-zhu-tea": "Cang Zhu Tea",
  "liver-comfort-tea": "Liver Comfort Tea",
  "dong-quai-tea": "Dong Quai Tea",
  "kidney-care-tea": "Kidney Care Tea",
  "an-ho-tea": "AN HO Tea",
  "brain-cleansing-tea": "Brain Cleansing Tea",
  "stress-relief-tea": "Stress Relief Tea"
};
export const AUTOSHIP_PRICES = { 2: 46999, 3: 66999 };
export async function dashboard(db, member) {
  await ensurePointsSchema(db);
  await db.prepare("UPDATE points_ledger SET status='expired' WHERE member_id=? AND status='available' AND expires_at IS NOT NULL AND expires_at<datetime('now') AND NOT EXISTS(SELECT 1 FROM members m WHERE m.id=? AND m.last_activity_at>datetime('now','-6 months'))").bind(member.id,member.id).run();
  const bal = await db.prepare(`SELECT COALESCE(SUM(CASE WHEN status='available' THEN points ELSE 0 END),0) AS available, COALESCE(SUM(CASE WHEN status='pending' THEN points ELSE 0 END),0) AS pending FROM points_ledger WHERE member_id=?`).bind(member.id).first();
  const refs = await db.prepare("SELECT COUNT(*) AS n FROM members WHERE parent_member_id=?").bind(member.id).first();
  await ensureAutoshipDayColumn(db);
  const autoshipRow = await db.prepare("SELECT id,product_name,packs,amount_ngn,status,day_of_month,next_charge_at,created_at FROM autoships WHERE member_id=? ORDER BY id DESC LIMIT 1").bind(member.id).first();
  const activity = await db.prepare("SELECT kind,points,status,note,created_at FROM points_ledger WHERE member_id=? ORDER BY id DESC LIMIT 20").bind(member.id).all();
  const reservedRow = await db.prepare("SELECT COALESCE(SUM(points),0) AS r FROM payout_requests WHERE member_id=? AND status IN ('pending_admin','approved_awaiting_transfer')").bind(member.id).first();
  const payoutRow = await db.prepare("SELECT id,points,amount_ngn,status,created_at FROM payout_requests WHERE member_id=? ORDER BY id DESC LIMIT 1").bind(member.id).first();
  const available = Math.round(((bal?.available || 0) - (reservedRow?.r || 0)) * 100) / 100;
  return {
    member: { id: member.id, full_name: member.full_name, phone: member.phone, email: member.email, referral_code: member.referral_code, parent_referral_code: member.parent_referral_code, status: member.status, registration_type: member.registration_type, founding_free_until: member.founding_free_until, created_at: member.created_at },
    referral_link: `https://www.asoherbs.com/rewards?ref=${member.referral_code}`,
    points: { available, pending: Math.round((bal?.pending || 0) * 100) / 100, value_ngn: Math.round(available * 100), to_payout: Math.max(0, Math.round((100 - available) * 100) / 100) },
    referrals: refs?.n || 0,
    autoship: autoshipRow ? { ...autoshipRow,
      day_of_month: autoshipRow.day_of_month || (autoshipRow.next_charge_at ? Number(String(autoshipRow.next_charge_at).slice(8,10)) : null),
      day_label: (autoshipRow.day_of_month || autoshipRow.next_charge_at) ? "every " + ordinalDay(autoshipRow.day_of_month || Number(String(autoshipRow.next_charge_at).slice(8,10))) + " of the month" : null,
      next_charge_at: (autoshipRow.day_of_month || autoshipRow.next_charge_at) ? nextAutoshipDate(autoshipRow.day_of_month || Number(String(autoshipRow.next_charge_at).slice(8,10))) : autoshipRow.next_charge_at
    } : null,
    bank: { bank_name: member.bank_name || null, bank_account_name: member.bank_account_name || null, bank_account_last4: member.bank_account_last4 || null, needed: available >= 80 },
    payout: payoutRow || null,
    activity: activity.results || []
  };
}
export function originOk(request) {
  const origin = request.headers.get("Origin") || "";
  if (!origin) return true;
  const allowed = ["https://asoherbs.com", "https://www.asoherbs.com"];
  return allowed.includes(origin) || origin.endsWith(".asoherbs-website.pages.dev");
}

// ---- Automatic points from paid orders ----
export const QUALIFY_NGN = 46999;
const r2 = n => Math.round(Number(n) * 100) / 100;
async function addColumn(db, sql) { try { await db.prepare(sql).run(); } catch {} }
export async function ensurePointsSchema(db) {
  await ensureSchema(db);
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS reward_order_links(order_number TEXT PRIMARY KEY,paystack_reference TEXT,member_id INTEGER,referral_code TEXT,source TEXT,autoship_id INTEGER,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS reward_orders(order_number TEXT PRIMARY KEY,paystack_reference TEXT,member_id INTEGER,amount_ngn REAL NOT NULL,status TEXT NOT NULL DEFAULT 'pending_delivery',is_first_qualifying INTEGER NOT NULL DEFAULT 0,is_autoship INTEGER NOT NULL DEFAULT 0,hold_reason TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,released_at TEXT)`)
  ]);
  await addColumn(db, "ALTER TABLE points_ledger ADD COLUMN dedupe_key TEXT");
  await addColumn(db, "ALTER TABLE payout_requests ADD COLUMN bank_name TEXT");
  await addColumn(db, "ALTER TABLE payout_requests ADD COLUMN bank_account_name TEXT");
  await addColumn(db, "ALTER TABLE payout_requests ADD COLUMN bank_account_number TEXT");
  await addColumn(db, "ALTER TABLE payout_requests ADD COLUMN admin_note TEXT");
  await addColumn(db, "ALTER TABLE payout_requests ADD COLUMN transfer_reference TEXT");
  await addColumn(db, "ALTER TABLE members ADD COLUMN bank_account_name TEXT");
  try { await db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS idx_points_dedupe ON points_ledger(dedupe_key) WHERE dedupe_key IS NOT NULL").run(); } catch {}
}
export async function linkOrderToMember(env, request, { orderNumber, reference, email, phone, referralCode, source }) {
  if (!env.REWARDS_DB) return null;
  const db = env.REWARDS_DB;
  await ensurePointsSchema(db);
  let member = await memberFromRequest(db, request);
  if (member && member.is_root) member = null;
  if (!member) {
    member = await db.prepare("SELECT * FROM members WHERE is_root=0 AND (lower(email)=lower(?) OR phone=?) LIMIT 1")
      .bind(String(email||""), normPhone(phone||"")).first();
  }
  let autoshipId = null;
  if (member && source === "autoship") {
    const a = await db.prepare("SELECT id FROM autoships WHERE member_id=? AND status='active' ORDER BY id DESC LIMIT 1").bind(member.id).first();
    autoshipId = a?.id || null;
  }
  const code = clean(referralCode || member?.parent_referral_code || "", 30).toUpperCase() || null;
  await db.prepare(`INSERT INTO reward_order_links(order_number,paystack_reference,member_id,referral_code,source,autoship_id)
    VALUES(?,?,?,?,?,?) ON CONFLICT(order_number) DO UPDATE SET member_id=excluded.member_id,referral_code=excluded.referral_code,source=excluded.source,autoship_id=excluded.autoship_id`)
    .bind(orderNumber, reference, member?.id || null, code, source || "checkout", autoshipId).run();
  return member;
}
async function chain(db, member) {
  const out = []; let cur = member; const seen = new Set([member.id]);
  for (let i = 0; i < 3; i++) {
    if (!cur.parent_member_id) break;
    const parent = await db.prepare("SELECT * FROM members WHERE id=?").bind(cur.parent_member_id).first();
    if (!parent || seen.has(parent.id)) break;
    seen.add(parent.id); out.push(parent); cur = parent;
  }
  return out;
}
export async function awardPointsForPaidOrder(env, order) {
  if (!env.REWARDS_DB) return { skipped: "no_rewards_db" };
  const db = env.REWARDS_DB;
  await ensurePointsSchema(db);
  const orderNumber = order.order_number;
  const existing = await db.prepare("SELECT * FROM reward_orders WHERE order_number=?").bind(orderNumber).first();
  if (existing) return { duplicate: true, status: existing.status };
  const link = await db.prepare("SELECT * FROM reward_order_links WHERE order_number=?").bind(orderNumber).first();
  let member = null;
  if (link?.member_id) member = await db.prepare("SELECT * FROM members WHERE id=? AND is_root=0").bind(link.member_id).first();
  if (!member) member = await db.prepare("SELECT * FROM members WHERE is_root=0 AND (lower(email)=lower(?) OR phone=?) LIMIT 1")
    .bind(String(order.customer_email||""), normPhone(order.customer_phone||"")).first();
  const amount = Number(order.amount_paid || order.amount_expected || 0) / 100;
  if (!member) {
    await db.prepare("INSERT OR IGNORE INTO reward_orders(order_number,paystack_reference,member_id,amount_ngn,status,hold_reason) VALUES(?,?,NULL,?,'no_member','Buyer is not a registered rewards member')")
      .bind(orderNumber, order.paystack_reference || null, amount).run();
    return { skipped: "no_member" };
  }
  // Fraud: checkout identity must match member, referral code must not be own
  let hold = null;
  const emailMatch = String(order.customer_email||"").toLowerCase() === String(member.email||"").toLowerCase();
  const phoneMatch = normPhone(order.customer_phone||"") === normPhone(member.phone||"");
  if (!emailMatch && !phoneMatch) hold = "Checkout email/phone do not match member account";
  if (link?.referral_code && link.referral_code === member.referral_code) hold = "Self-referral code used at checkout";
  const isAutoship = Boolean(link?.autoship_id) || link?.source === "autoship";
  const alreadyQualified = Boolean(member.qualified_at);
  const isFirstQualifying = !alreadyQualified && amount >= QUALIFY_NGN;
  const status = hold ? "held" : "pending_delivery";
  const ins = await db.prepare(`INSERT OR IGNORE INTO reward_orders(order_number,paystack_reference,member_id,amount_ngn,status,is_first_qualifying,is_autoship,hold_reason)
    VALUES(?,?,?,?,?,?,?,?)`).bind(orderNumber, order.paystack_reference || null, member.id, amount, status, isFirstQualifying ? 1 : 0, isAutoship ? 1 : 0, hold).run();
  if (!Number(ins.meta?.changes || 0)) return { duplicate: true };
  if (hold) return { held: true, reason: hold };
  if (!alreadyQualified && !isFirstQualifying) {
    await db.prepare("UPDATE reward_orders SET status='below_qualifying',hold_reason=? WHERE order_number=?")
      .bind("First qualifying order must be ₦46,999 or more", orderNumber).run();
    return { belowQualifying: true };
  }
  const entries = [];
  const selfBase = isFirstQualifying ? Math.max(0, amount - QUALIFY_NGN) : amount;
  const selfPoints = r2(selfBase * 0.02 / 100);
  if (selfPoints > 0) entries.push({ memberId: member.id, kind: "self_purchase", points: selfPoints,
    note: isFirstQualifying ? `Self points 2% on excess above ₦46,999, order ${orderNumber}` : `Self points 2%, order ${orderNumber}` });
  if (isFirstQualifying || isAutoship) {
    const rates = [0.025, 0.005, 0.0025];
    const parents = await chain(db, member);
    parents.forEach((p, i) => {
      if (p.is_root) return; // Asoherbs root: points recycle, never paid out
      if (normPhone(p.phone) === normPhone(member.phone) || String(p.email).toLowerCase() === String(member.email).toLowerCase()) return;
      const pts = r2(amount * rates[i] / 100);
      if (pts > 0) entries.push({ memberId: p.id, kind: `referral_gen${i+1}`, points: pts,
        note: `Referral generation ${i+1} ${(rates[i]*100)}% ${isAutoship && !isFirstQualifying ? "autoship" : "first qualifying order"} ${orderNumber}` });
    });
  }
  for (const e of entries) {
    await db.prepare(`INSERT OR IGNORE INTO points_ledger(member_id,source_member_id,order_ref,kind,points,status,note,dedupe_key)
      VALUES(?,?,?,?,?,'pending',?,?)`)
      .bind(e.memberId, member.id, orderNumber, e.kind, e.points, e.note, `${orderNumber}:${e.memberId}:${e.kind}`).run();
  }
  if (isFirstQualifying) {
    await db.prepare("UPDATE members SET qualified_at=CURRENT_TIMESTAMP,qualifying_order_ref=?,status='qualified',last_activity_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND qualified_at IS NULL")
      .bind(orderNumber, member.id).run();
  } else {
    await db.prepare("UPDATE members SET last_activity_at=CURRENT_TIMESTAMP WHERE id=?").bind(member.id).run();
  }
  return { awardedPending: entries, isFirstQualifying, isAutoship };
}
export async function releasePointsForDeliveredOrder(env, orderNumber) {
  if (!env.REWARDS_DB) return { skipped: true };
  const db = env.REWARDS_DB;
  await ensurePointsSchema(db);
  const ro = await db.prepare("SELECT * FROM reward_orders WHERE order_number=?").bind(orderNumber).first();
  if (!ro) return { skipped: "no_reward_order" };
  if (ro.status === "available") return { duplicate: true };
  if (ro.status !== "pending_delivery") return { skipped: ro.status };
  await db.batch([
    db.prepare("UPDATE points_ledger SET status='available',available_at=CURRENT_TIMESTAMP,expires_at=datetime('now','+6 months') WHERE order_ref=? AND status='pending'").bind(orderNumber),
    db.prepare("UPDATE reward_orders SET status='available',released_at=CURRENT_TIMESTAMP WHERE order_number=?").bind(orderNumber)
  ]);
  return { released: true };
}
export async function voidPointsForOrder(env, orderNumber, reason) {
  if (!env.REWARDS_DB) return { skipped: true };
  const db = env.REWARDS_DB; await ensurePointsSchema(db);
  await db.batch([
    db.prepare("UPDATE points_ledger SET status='void' WHERE order_ref=? AND status IN ('pending','available')").bind(orderNumber),
    db.prepare("UPDATE reward_orders SET status='void',hold_reason=? WHERE order_number=?").bind(clean(reason||"Voided by admin",200), orderNumber)
  ]);
  return { voided: true };
}
