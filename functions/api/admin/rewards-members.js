import { json, ensureSchema } from "../../_lib/rewards.js";
// Protected by functions/api/admin/_middleware.js (Cloudflare Access, bukola@asoherbs.com).
export async function onRequestGet({ env }) {
  if (!env.REWARDS_DB) return json({ error: "REWARDS_DB binding missing." }, 503);
  await ensureSchema(env.REWARDS_DB);
  const members = await env.REWARDS_DB.prepare(`SELECT m.id,m.full_name,m.phone,m.email,m.referral_code,m.parent_referral_code,m.status,m.registration_type,m.founding_free_until,m.created_at,
    COALESCE((SELECT SUM(points) FROM points_ledger WHERE member_id=m.id AND status='available'),0) AS available_points,
    COALESCE((SELECT SUM(points) FROM points_ledger WHERE member_id=m.id AND status='pending'),0) AS pending_points,
    (SELECT COUNT(*) FROM members c WHERE c.parent_member_id=m.id) AS direct_referrals
    FROM members m ORDER BY m.id ASC LIMIT 500`).all();
  const totals = await env.REWARDS_DB.prepare("SELECT COUNT(*) AS members FROM members WHERE is_root=0").first();
  return json({ success: true, storage: "Cloudflare D1 REWARDS_DB, members table", total_members: totals?.members || 0, members: members.results || [] });
}
