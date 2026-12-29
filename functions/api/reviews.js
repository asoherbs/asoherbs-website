import { notifyAdminReviewSubmitted } from "../_lib/admin-email.js";
import { verifyTurnstile } from "../_lib/turnstile.js";
// Public reviews API: GET approved reviews, POST a new review (stored as pending).
const ALLOWED_ORIGINS = ["https://asoherbs.com", "https://www.asoherbs.com"];
const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers });
const MAX_PER_VISITOR_PER_DAY = 3;
const MAX_PENDING = 100;

async function setup(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS customer_reviews(id INTEGER PRIMARY KEY AUTOINCREMENT, customer_name TEXT NOT NULL, product_name TEXT NOT NULL, rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5), review_text TEXT NOT NULL, photo_url TEXT, status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, moderated_at TEXT, moderated_by TEXT, ip_hash TEXT, admin_reply TEXT, admin_reply_at TEXT)`).run();
  // Idempotent migration for databases created before admin replies existed.
  const cols = await db.prepare("PRAGMA table_info(customer_reviews)").all();
  const names = new Set((cols.results || []).map(c => c.name));
  if (!names.has("admin_reply")) await db.prepare("ALTER TABLE customer_reviews ADD COLUMN admin_reply TEXT").run();
  if (!names.has("admin_reply_at")) await db.prepare("ALTER TABLE customer_reviews ADD COLUMN admin_reply_at TEXT").run();
}
function clean(v, n) { return String(v ?? "").replace(/[<>\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, n); }
async function visitorHash(request, env) {
  // One-way hash so repeat spam can be limited without storing the visitor's IP address.
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const salt = env.WHATSAPP_APP_SECRET || env.PAYSTACK_SECRET_KEY || "asoherbs-reviews";
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(salt + "|review|" + ip));
  return [...new Uint8Array(d)].slice(0, 12).map(x => x.toString(16).padStart(2, "0")).join("");
}

export async function onRequestGet({ env }) {
  if (!env.ORDERS_DB) return json({ error: "Reviews unavailable." }, 503);
  try {
    await setup(env.ORDERS_DB);
    const r = await env.ORDERS_DB.prepare("SELECT id,customer_name,product_name,rating,review_text,created_at,admin_reply,admin_reply_at FROM customer_reviews WHERE status='approved' ORDER BY created_at DESC LIMIT 50").all();
    return json({ success: true, reviews: r.results || [] });
  } catch { return json({ error: "Unable to load reviews." }, 500); }
}

export async function onRequestPost({ request, env, waitUntil }) {
  const origin = request.headers.get("Origin") || "";
  if (origin && !ALLOWED_ORIGINS.includes(origin) && new URL(request.url).origin !== origin) return json({ error: "Not allowed." }, 403);
  if (!env.ORDERS_DB) return json({ error: "Reviews unavailable." }, 503);
  let b; try { b = await request.json(); } catch { return json({ error: "Invalid submission." }, 400); }

  // Hidden trap field: people leave it empty, simple bots fill it in.
  if (b && b.website) return json({ success: true, message: "Thank you. Your review has been received and will appear after moderation." }, 201);
  const turnstile = await verifyTurnstile(env, request, b?.turnstile_token, "reviews");
  if (!turnstile.ok) return json({ error: turnstile.error }, 403);

  const name = clean(b.name, 60), product = clean(b.product, 100), review = clean(b.review, 700), rating = Number(b.rating);
  if (name.length < 2 || !product || review.length < 10 || !Number.isInteger(rating) || rating < 1 || rating > 5)
    return json({ error: "Please provide your name, product, a 1–5 star rating and a review of at least 10 characters." }, 400);

  try {
    await setup(env.ORDERS_DB);
    const visitor = await visitorHash(request, env);
    const recent = await env.ORDERS_DB.prepare("SELECT COUNT(*) AS n FROM customer_reviews WHERE ip_hash = ? AND created_at > datetime('now','-1 day')").bind(visitor).first();
    if (Number(recent?.n || 0) >= MAX_PER_VISITOR_PER_DAY) return json({ error: "You have submitted several reviews today. Please try again tomorrow." }, 429);
    const pending = await env.ORDERS_DB.prepare("SELECT COUNT(*) AS n FROM customer_reviews WHERE status='pending'").first();
    if (Number(pending?.n || 0) >= MAX_PENDING) return json({ error: "We are reviewing a large number of submissions. Please try again later." }, 503);
    const inserted = await env.ORDERS_DB.prepare("INSERT INTO customer_reviews(customer_name,product_name,rating,review_text,status,ip_hash) VALUES(?,?,?,?,'pending',?)").bind(name, product, rating, review, visitor).run();
    // Alert the admin that a review is waiting for approval.
    // Fire-and-forget: email problems must never fail the submission.
    // (Honeypot and rate-limited submissions return earlier, no alert.)
    const alert = notifyAdminReviewSubmitted(env, {
      id: inserted?.meta?.last_row_id || null,
      customer_name: name,
      product_name: product,
      rating,
      review_text: review
    }).catch(e => console.error("Admin review email failed:", e?.message || "unknown"));
    if (typeof waitUntil === "function") waitUntil(alert);
    return json({ success: true, message: "Thank you. Your review has been received and will appear after moderation." }, 201);
  } catch (e) { console.error("Review save failed:", e?.message || "unknown"); return json({ error: "Unable to save your review." }, 500); }
}
