import { json, clean, ensurePointsSchema, releasePointsForDeliveredOrder, voidPointsForOrder } from "../../_lib/rewards.js";
// Protected by functions/api/admin/_middleware.js (Cloudflare Access).
export async function onRequestGet({ env }) {
  if (!env.REWARDS_DB) return json({ error: "REWARDS_DB binding missing." }, 503);
  const db = env.REWARDS_DB; await ensurePointsSchema(db);
  const members = await db.prepare(`SELECT m.id,m.full_name,m.phone,m.email,m.referral_code,m.parent_referral_code,m.status,m.registration_type,m.qualified_at,m.created_at,
    COALESCE((SELECT SUM(points) FROM points_ledger WHERE member_id=m.id AND status='available'),0) AS available_points,
    COALESCE((SELECT SUM(points) FROM points_ledger WHERE member_id=m.id AND status='pending'),0) AS pending_points,
    (SELECT COUNT(*) FROM members c WHERE c.parent_member_id=m.id) AS direct_referrals
    FROM members m ORDER BY m.id ASC LIMIT 500`).all();
  const orders = await db.prepare(`SELECT ro.*,m.full_name,m.referral_code FROM reward_orders ro LEFT JOIN members m ON m.id=ro.member_id ORDER BY ro.created_at DESC LIMIT 100`).all();
  const payouts = await db.prepare(`SELECT p.id,p.member_id,p.points,p.amount_ngn,p.status,p.bank_name,p.bank_account_name,
    CASE WHEN p.bank_account_number IS NULL THEN NULL ELSE '******'||substr(p.bank_account_number,-4) END AS bank_account_masked,
    p.created_at,m.full_name,m.phone,m.email,m.referral_code
    FROM payout_requests p JOIN members m ON m.id=p.member_id ORDER BY p.id DESC LIMIT 100`).all();
  const totals = await db.prepare("SELECT COUNT(*) AS members FROM members WHERE is_root=0").first();
  return json({ success: true, storage: "Cloudflare D1 REWARDS_DB", total_members: totals?.members || 0,
    members: members.results || [], reward_orders: orders.results || [], payouts: payouts.results || [] });
}
export async function onRequestPost({ request, env }) {
  if (!env.REWARDS_DB) return json({ error: "REWARDS_DB binding missing." }, 503);
  const db = env.REWARDS_DB; await ensurePointsSchema(db);
  let body; try { body = await request.json(); } catch { return json({ error: "Invalid request." }, 400); }
  const action = String(body.action || "");
  if (action === "release_order") {
    const r = await releasePointsForDeliveredOrder(env, clean(body.order_number, 80));
    return json({ success: true, message: "Points released as available (delivery confirmed by admin).", result: r });
  }
  if (action === "void_order") {
    const r = await voidPointsForOrder(env, clean(body.order_number, 80), body.reason);
    return json({ success: true, message: "Order points voided.", result: r });
  }
  if (action === "approve_payout" || action === "reject_payout") {
    const id = Number(body.payout_id);
    if (!Number.isInteger(id)) return json({ error: "Valid payout_id required." }, 400);
    const p = await db.prepare("SELECT * FROM payout_requests WHERE id=?").bind(id).first();
    if (!p) return json({ error: "Payout not found." }, 404);
    if (p.status !== "pending_admin") return json({ error: "Payout already decided: " + p.status }, 409);
    if (action === "approve_payout") {
      await db.prepare("UPDATE payout_requests SET status='approved_awaiting_transfer',admin_note=?,decided_at=CURRENT_TIMESTAMP WHERE id=?")
        .bind(clean(body.note || "Approved by admin. Paystack transfer not yet sent.", 300), id).run();
      return json({ success: true, message: "Approved. Awaiting Paystack transfer step. No money sent by this button." });
    }
    await db.prepare("UPDATE payout_requests SET status='rejected',admin_note=?,decided_at=CURRENT_TIMESTAMP WHERE id=?")
      .bind(clean(body.note || "Rejected by admin", 300), id).run();
    return json({ success: true, message: "Payout rejected. Points are available again." });
  }
  return json({ error: "Unknown action." }, 400);
}
