const ADMIN = "bukola@asoherbs.com";
const COOKIE_NAME = "__Host-aso_admin";
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "Pragma": "no-cache" } });
function fromBase64Url(value) { const padded = value.replace(/-/g, "+").replace(/_/g, "/"); const raw = atob(padded + "=".repeat((4 - padded.length % 4) % 4)); return Uint8Array.from(raw, c => c.charCodeAt(0)); }
async function cookieAuthenticated(request, env) {
  if (!env.ADMIN_PASSWORD_HASH) return false;
  const cookie = (request.headers.get("Cookie") || "").split(";").map(x => x.trim()).find(x => x.startsWith(COOKIE_NAME + "="));
  if (!cookie) return false;
  try {
    const parts = cookie.slice(COOKIE_NAME.length + 1).split(".");
    if (parts.length !== 2) return false;
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.ADMIN_PASSWORD_HASH), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    if (!await crypto.subtle.verify("HMAC", key, fromBase64Url(parts[1]), new TextEncoder().encode(parts[0]))) return false;
    const payload = JSON.parse(new TextDecoder().decode(fromBase64Url(parts[0])));
    const now = Math.floor(Date.now() / 1000);
    return payload.sub === ADMIN && Number.isInteger(payload.iat) && Number.isInteger(payload.exp) && payload.iat <= now && payload.exp > now && payload.exp - payload.iat <= 8 * 60 * 60;
  } catch { return false; }
}
async function authorized(request, env, data) { return String(data?.adminEmail || "").toLowerCase() === ADMIN || cookieAuthenticated(request, env); }
async function setup(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS customer_reviews(id INTEGER PRIMARY KEY AUTOINCREMENT, customer_name TEXT NOT NULL, product_name TEXT NOT NULL, rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5), review_text TEXT NOT NULL, photo_url TEXT, status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, moderated_at TEXT, moderated_by TEXT, ip_hash TEXT, admin_reply TEXT, admin_reply_at TEXT)`).run();
  // Idempotent migration for databases created before admin replies existed.
  const cols = await db.prepare("PRAGMA table_info(customer_reviews)").all();
  const names = new Set((cols.results || []).map(c => c.name));
  if (!names.has("admin_reply")) await db.prepare("ALTER TABLE customer_reviews ADD COLUMN admin_reply TEXT").run();
  if (!names.has("admin_reply_at")) await db.prepare("ALTER TABLE customer_reviews ADD COLUMN admin_reply_at TEXT").run();
}
export async function onRequestGet({ request, env, data }) {
  if (!(await authorized(request, env, data))) return json({ error: "Administrator sign-in required." }, 401);
  if (!env.ORDERS_DB) return json({ error: "Database unavailable." }, 503);
  try { await setup(env.ORDERS_DB); const r = await env.ORDERS_DB.prepare("SELECT id,customer_name,product_name,rating,review_text,photo_url,status,created_at,moderated_at,moderated_by,admin_reply,admin_reply_at FROM customer_reviews ORDER BY created_at DESC LIMIT 200").all(); return json({ success: true, reviews: r.results || [] }); }
  catch { return json({ error: "Unable to retrieve reviews." }, 500); }
}
export async function onRequestPost({ request, env, data }) {
  if (!(await authorized(request, env, data))) return json({ error: "Administrator sign-in required." }, 401);
  if (!env.ORDERS_DB) return json({ error: "Database unavailable." }, 503);
  let body; try { body = await request.json(); } catch { return json({ error: "Invalid JSON." }, 400); }
  const id = Number(body.id), status = body.status;
  const hasStatus = status !== undefined;
  const hasReply = Object.prototype.hasOwnProperty.call(body, "admin_reply");
  if (!Number.isSafeInteger(id) || id < 1 || (!hasStatus && !hasReply) || (hasStatus && !["approved", "rejected", "pending"].includes(status))) return json({ error: "Invalid review update." }, 400);
  let reply = null;
  if (hasReply) {
    if (typeof body.admin_reply !== "string") return json({ error: "Invalid reply." }, 400);
    // Empty string clears a reply. Keep the owner's words, strip markup/control chars.
    reply = body.admin_reply.replace(/[<>\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 700) || null;
  }
  try {
    await setup(env.ORDERS_DB);
    let result;
    if (hasStatus && hasReply) {
      result = await env.ORDERS_DB.prepare("UPDATE customer_reviews SET status=?,moderated_at=CURRENT_TIMESTAMP,moderated_by=?,admin_reply=?,admin_reply_at=CASE WHEN ? IS NULL THEN NULL ELSE CURRENT_TIMESTAMP END WHERE id=?").bind(status, ADMIN, reply, reply, id).run();
    } else if (hasReply) {
      result = await env.ORDERS_DB.prepare("UPDATE customer_reviews SET admin_reply=?,admin_reply_at=CASE WHEN ? IS NULL THEN NULL ELSE CURRENT_TIMESTAMP END WHERE id=?").bind(reply, reply, id).run();
    } else {
      result = await env.ORDERS_DB.prepare("UPDATE customer_reviews SET status=?,moderated_at=CURRENT_TIMESTAMP,moderated_by=? WHERE id=?").bind(status, ADMIN, id).run();
    }
    if (!(result?.meta?.changes > 0)) return json({ error: "Review not found." }, 404);
    return json({ success: true, admin_reply: reply });
  }
  catch { return json({ error: "Unable to update review." }, 500); }
}
