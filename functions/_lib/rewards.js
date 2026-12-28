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
  const bal = await db.prepare(`SELECT COALESCE(SUM(CASE WHEN status='available' THEN points ELSE 0 END),0) AS available, COALESCE(SUM(CASE WHEN status='pending' THEN points ELSE 0 END),0) AS pending FROM points_ledger WHERE member_id=?`).bind(member.id).first();
  const refs = await db.prepare("SELECT COUNT(*) AS n FROM members WHERE parent_member_id=?").bind(member.id).first();
  await ensureAutoshipDayColumn(db);
  const autoshipRow = await db.prepare("SELECT id,product_name,packs,amount_ngn,status,day_of_month,next_charge_at,created_at FROM autoships WHERE member_id=? ORDER BY id DESC LIMIT 1").bind(member.id).first();
  const activity = await db.prepare("SELECT kind,points,status,note,created_at FROM points_ledger WHERE member_id=? ORDER BY id DESC LIMIT 20").bind(member.id).all();
  const available = Math.round((bal?.available || 0) * 100) / 100;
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
    activity: activity.results || []
  };
}
export function originOk(request) {
  const origin = request.headers.get("Origin") || "";
  if (!origin) return true;
  const allowed = ["https://asoherbs.com", "https://www.asoherbs.com"];
  return allowed.includes(origin) || origin.endsWith(".asoherbs-website.pages.dev");
}
