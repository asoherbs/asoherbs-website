import { json, clean, ensureSchema, memberFromRequest, dashboard, originOk, AUTOSHIP_TEAS, AUTOSHIP_PRICES, ensureAutoshipDayColumn, ordinalDay, nextAutoshipDate } from "../../_lib/rewards.js";

// Save / pause / resume / cancel a member's tea autoship choice.
// No charge is taken here: no payment method is collected and no Paystack
// charge is made. The saved choice only records product, packs and the
// day of the month (1 to 31) the member picked, so Asoherbs can remind them before any
// future charge is switched on. Fallosure Kit is deliberately not listed.
export async function onRequestPost({ request, env }) {
  if (!env.REWARDS_DB) return json({ error: "Rewards is not switched on yet." }, 503);
  if (!originOk(request)) return json({ error: "Request blocked." }, 403);
  await ensureSchema(env.REWARDS_DB);
  await ensureAutoshipDayColumn(env.REWARDS_DB);
  const member = await memberFromRequest(env.REWARDS_DB, request);
  if (!member) return json({ error: "Please register or login first, then pick your autoship." }, 401);
  if (member.is_root) return json({ error: "Asoherbs root account cannot hold an autoship." }, 400);

  let body = {};
  try { body = await request.json(); } catch { return json({ error: "Invalid request." }, 400); }
  const action = clean(body.action, 20).toLowerCase();
  const db = env.REWARDS_DB;
  const existing = await db.prepare(
    "SELECT id,product_name,packs,amount_ngn,status,day_of_month,next_charge_at FROM autoships WHERE member_id=? ORDER BY id DESC LIMIT 1"
  ).bind(member.id).first();

  if (action === "pause" || action === "cancel" || action === "resume") {
    if (!existing || existing.status === "cancelled") {
      return json({ error: "No autoship to " + action + " yet. Pick your autoship first." }, 400);
    }
    const status = action === "pause" ? "paused" : action === "cancel" ? "cancelled" : "active";
    await db.prepare("UPDATE autoships SET status=? WHERE id=? AND member_id=?").bind(status, existing.id, member.id).run();
    const message = action === "pause"
      ? "Your autoship is paused. No charge will be made while it is paused."
      : action === "cancel"
        ? "Your autoship is cancelled. You can pick a new one anytime."
        : "Your autoship is active again. We will remind you before any charge.";
    return json({ authenticated: true, message, ...(await dashboard(db, member)) });
  }

  if (action !== "save") return json({ error: "Unknown autoship action." }, 400);

  const slug = clean(body.product, 60).toLowerCase();
  const productName = AUTOSHIP_TEAS[slug];
  if (!productName) {
    return json({ error: "Please pick one of the Asoherbs teas. Fallosure Kit is not on autoship." }, 400);
  }
  const packs = Number(body.packs);
  if (packs !== 2 && packs !== 3) {
    return json({ error: "Autoship is 2 packs minimum. Please choose 2 or 3 packs monthly." }, 400);
  }
  const amount = AUTOSHIP_PRICES[packs];

  let dayOfMonth = Number(body.day_of_month);
  if (!Number.isInteger(dayOfMonth) && /^\d{4}-\d{2}-\d{2}$/.test(clean(body.start_date, 10))) {
    dayOfMonth = Number(clean(body.start_date, 10).slice(8, 10));
  }
  if (!Number.isInteger(dayOfMonth) || dayOfMonth < 1 || dayOfMonth > 31) {
    return json({ error: "Please choose your monthly autoship day, from 1 to 31. For example, pick 2 for every 2nd of the month." }, 400);
  }
  const nextChargeAt = nextAutoshipDate(dayOfMonth);

  if (existing) {
    await db.prepare(
      "UPDATE autoships SET product_name=?,packs=?,amount_ngn=?,status='active',day_of_month=?,next_charge_at=? WHERE id=? AND member_id=?"
    ).bind(productName, packs, amount, dayOfMonth, nextChargeAt, existing.id, member.id).run();
  } else {
    await db.prepare(
      "INSERT INTO autoships(member_id,product_name,packs,amount_ngn,status,day_of_month,next_charge_at) VALUES(?,?,?,?,'active',?,?)"
    ).bind(member.id, productName, packs, amount, dayOfMonth, nextChargeAt).run();
  }
  await db.prepare("UPDATE members SET last_activity_at=datetime('now'),updated_at=datetime('now') WHERE id=?").bind(member.id).run();

  return json({
    authenticated: true,
    message: "Saved: " + productName + ", " + packs + " packs monthly, ₦" + amount.toLocaleString("en-NG") + ", every " + ordinalDay(dayOfMonth) + " of the month" + (dayOfMonth > 28 ? " (last day in shorter months)" : "") +
      ". No charge has been taken. We will remind you before any charge, and you can pause or cancel anytime.",
    ...(await dashboard(db, member))
  });
}
