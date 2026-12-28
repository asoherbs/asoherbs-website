import { json, ensurePointsSchema, awardPointsForPaidOrder, releasePointsForDeliveredOrder, dashboard } from "../../_lib/rewards.js";
// Preview only: requires REWARDS_DEV_SIMULATE=1 (never set in production).
export async function onRequestPost({ request, env }) {
  if (String(env.REWARDS_DEV_SIMULATE || "") !== "1") return json({ error: "Simulation disabled." }, 403);
  if (!env.REWARDS_DB) return json({ error: "No rewards DB." }, 503);
  const db = env.REWARDS_DB; await ensurePointsSchema(db);
  const stamp = Date.now();
  // Chain root -> A -> B -> C -> D(buyer)
  const mk = async (name, parent) => {
    const code = "TEST-" + name + "-" + stamp;
    const r = await db.prepare(`INSERT INTO members(full_name,phone,email,referral_code,parent_member_id,parent_referral_code,status,registration_type)
      VALUES(?,?,?,?,?,?, 'registered','founding_free')`)
      .bind("TEST " + name, "+234800" + String(stamp).slice(-7) + name.charCodeAt(0),
        "test-" + name.toLowerCase() + "-" + stamp + "@example.com", code,
        parent?.id || null, parent?.referral_code || null).run();
    return db.prepare("SELECT * FROM members WHERE id=?").bind(r.meta.last_row_id).first();
  };
  const root = await db.prepare("SELECT * FROM members WHERE referral_code='ASOHERBS'").first();
  const a = await mk("A", root), b = await mk("B", a), c = await mk("C", b), d = await mk("D", c);
  const orderNumber = "TEST-ORDER-" + stamp;
  await db.prepare("INSERT INTO reward_order_links(order_number,member_id,referral_code,source) VALUES(?,?,?,'checkout')")
    .bind(orderNumber, d.id, c.referral_code).run();
  const order = { order_number: orderNumber, paystack_reference: "TEST-" + stamp,
    customer_email: d.email, customer_phone: d.phone, amount_paid: 6699900, amount_expected: 6699900 };
  const first = await awardPointsForPaidOrder(env, order);
  const dup = await awardPointsForPaidOrder(env, order);
  const pendingDash = await dashboard(db, d);
  const released = await releasePointsForDeliveredOrder(env, orderNumber);
  const availDash = await dashboard(db, d);
  const ledger = await db.prepare("SELECT member_id,kind,points,status FROM points_ledger WHERE order_ref=? ORDER BY id").bind(orderNumber).all();
  // cleanup test members/ledger/order
  const ids = [a.id,b.id,c.id,d.id];
  await db.prepare(`DELETE FROM points_ledger WHERE order_ref=?`).bind(orderNumber).run();
  await db.prepare("DELETE FROM reward_orders WHERE order_number=?").bind(orderNumber).run();
  await db.prepare("DELETE FROM reward_order_links WHERE order_number=?").bind(orderNumber).run();
  for (const id of ids.reverse()) await db.prepare("DELETE FROM members WHERE id=?").bind(id).run();
  return json({ success: true, simulated: true, order: "3 tea packs ₦66,999 first qualifying",
    first, duplicate_blocked: Boolean(dup.duplicate),
    buyer_pending_points: pendingDash.points.pending, buyer_available_after_delivery: availDash.points.available,
    released, ledger: ledger.results, cleaned_up: true });
}
