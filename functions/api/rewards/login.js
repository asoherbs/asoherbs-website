import { json, clean, sha256, randomCode, ensureSchema, createSession, dashboard, originOk } from "../../_lib/rewards.js";
import { verifyTurnstile } from "../../_lib/turnstile.js";
// POST {email} -> sends 6-digit code by email (Resend). POST {email, code} -> session.
export async function onRequestPost({ request, env }) {
  if (!originOk(request)) return json({ error: "Not allowed." }, 403);
  if (!env.REWARDS_DB) return json({ error: "Rewards login is not switched on yet." }, 503);
  let b; try { b = await request.json(); } catch { return json({ error: "Invalid submission." }, 400); }
  const turnstile = await verifyTurnstile(env, request, b?.turnstile_token, "rewards_login");
  if (!turnstile.ok) return json({ error: turnstile.error }, 403);
  const email = clean(b.email, 120).toLowerCase();
  try {
    await ensureSchema(env.REWARDS_DB);
    const member = await env.REWARDS_DB.prepare("SELECT * FROM members WHERE email=? AND is_root=0").bind(email).first();
    if (!b.code) {
      if (!member) return json({ success: true, message: "If that email is registered, a login code is on its way." });
      const recent = await env.REWARDS_DB.prepare("SELECT COUNT(*) AS n FROM member_login_codes WHERE member_id=? AND created_at>datetime('now','-1 hour')").bind(member.id).first();
      if ((recent?.n || 0) >= 5) return json({ error: "Too many codes requested. Try again in an hour." }, 429);
      const code = String(Math.floor(100000 + Math.random() * 900000));
      await env.REWARDS_DB.prepare("INSERT INTO member_login_codes(member_id,code_hash,expires_at) VALUES(?,?,datetime('now','+10 minutes'))").bind(member.id, await sha256(member.id + ":" + code)).run();
      if (env.REWARDS_DEV_OTP === "1") {
        return json({ success: true, message: "Preview only: no email is sent. Use the code shown on this page.", dev_code: code });
      } else if (env.RESEND_API_KEY) {
        const res = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ from: env.ADMIN_ALERT_FROM || "alerts@asoherbs.com", to: [email], subject: "Your Asoherbs Rewards login code", text: `Hello ${member.full_name},\n\nYour Asoherbs Rewards login code is ${code}. It expires in 10 minutes.\n\nIf you did not ask for this, ignore this email.` }) });
        if (!res.ok) return json({ error: "Could not send the code. Please try again." }, 502);
      } else {
        return json({ error: "Email login is not configured yet." }, 503);
      }
      return json({ success: true, message: "Login code sent to your email from alerts@asoherbs.com. Check inbox and spam. It expires in 10 minutes." });
    }
    if (!member) return json({ error: "Code not accepted." }, 401);
    const row = await env.REWARDS_DB.prepare("SELECT * FROM member_login_codes WHERE member_id=? AND used_at IS NULL AND expires_at>datetime('now') ORDER BY id DESC LIMIT 1").bind(member.id).first();
    if (!row || row.attempts >= 5) return json({ error: "Code expired. Ask for a new code." }, 401);
    if (row.code_hash !== await sha256(member.id + ":" + clean(b.code, 10))) {
      await env.REWARDS_DB.prepare("UPDATE member_login_codes SET attempts=attempts+1 WHERE id=?").bind(row.id).run();
      return json({ error: "Wrong code. Please check and try again." }, 401);
    }
    await env.REWARDS_DB.prepare("UPDATE member_login_codes SET used_at=CURRENT_TIMESTAMP WHERE id=?").bind(row.id).run();
    const cookie = await createSession(env.REWARDS_DB, member.id);
    return json({ success: true, ...(await dashboard(env.REWARDS_DB, member)) }, 200, { "Set-Cookie": cookie });
  } catch (e) { console.error("login", e?.message); return json({ error: "Login failed. Please try again." }, 500); }
}
