import { json, clean, normPhone, randomCode, ensureSchema, createSession, dashboard, originOk } from "../../_lib/rewards.js";
import { verifyTurnstile } from "../../_lib/turnstile.js";
export async function onRequestPost({ request, env }) {
  if (!originOk(request)) return json({ error: "Not allowed." }, 403);
  if (!env.REWARDS_DB) return json({ error: "Rewards registration is not switched on yet." }, 503);
  let b; try { b = await request.json(); } catch { return json({ error: "Invalid submission." }, 400); }
  if (b && b.website) return json({ success: true }, 201); // honeypot
  const turnstile = await verifyTurnstile(env, request, b?.turnstile_token, "rewards_register");
  if (!turnstile.ok) return json({ error: turnstile.error }, 403);
  const name = clean(b.name, 80), email = clean(b.email, 120).toLowerCase(), phone = normPhone(b.phone);
  const ref = clean(b.referral_code, 30).toUpperCase();
  if (name.length < 3) return json({ error: "Please enter your full name." }, 400);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: "Please enter a valid email. Your login code will be sent there." }, 400);
  if (!/^\+\d{10,15}$/.test(phone)) return json({ error: "Please enter a valid WhatsApp phone number." }, 400);
  try {
    await ensureSchema(env.REWARDS_DB);
    const dup = await env.REWARDS_DB.prepare("SELECT id FROM members WHERE email=? OR phone=?").bind(email, phone).first();
    if (dup) return json({ error: "This email or phone is already registered. Use Login to get your code." }, 409);
    let parent = null;
    if (ref) parent = await env.REWARDS_DB.prepare("SELECT id,referral_code,phone,email FROM members WHERE referral_code=?").bind(ref).first();
    if (ref && !parent) return json({ error: "That referral code was not found. Check it or leave it empty to join under Asoherbs." }, 400);
    if (!parent) parent = await env.REWARDS_DB.prepare("SELECT id,referral_code FROM members WHERE referral_code='ASOHERBS'").first();
    if (parent && (parent.phone === phone || parent.email === email)) return json({ error: "You cannot refer yourself." }, 400);
    const cfg = await env.REWARDS_DB.prepare("SELECT value FROM rewards_config WHERE key='founding_window_ends'").first();
    const foundingEnds = cfg?.value || "2027-01-27T23:59:59+01:00";
    const founding = Date.now() <= Date.parse(foundingEnds);
    let code = "ASO-" + randomCode(6);
    for (let i = 0; i < 5; i++) {
      const exists = await env.REWARDS_DB.prepare("SELECT id FROM members WHERE referral_code=?").bind(code).first();
      if (!exists) break; code = "ASO-" + randomCode(6);
    }
    const now = new Date().toISOString();
    const r = await env.REWARDS_DB.prepare(`INSERT INTO members(full_name,phone,email,referral_code,parent_member_id,parent_referral_code,status,registration_type,registration_fee_ngn,founding_joined_at,founding_free_until,last_activity_at) VALUES(?,?,?,?,?,?,'registered',?,?,?,?,?)`)
      .bind(name, phone, email, code, parent.id, parent.referral_code, founding ? "founding_free" : "paid", founding ? 0 : 2000, founding ? now : null, founding ? foundingEnds : null, now).run();
    const member = await env.REWARDS_DB.prepare("SELECT * FROM members WHERE id=?").bind(r.meta.last_row_id).first();
    const cookie = await createSession(env.REWARDS_DB, member.id);
    const dash = await dashboard(env.REWARDS_DB, member);
    return json({ success: true, message: founding ? "Welcome founding member. Your account is saved." : "Account saved. Registration fee applies after the founding window.", ...dash }, 201, { "Set-Cookie": cookie });
  } catch (e) { console.error("register", e?.message); return json({ error: "Unable to save your registration. Please try again." }, 500); }
}
