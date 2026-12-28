import { json, clean, ensurePointsSchema, memberFromRequest, dashboard, originOk } from "../../_lib/rewards.js";
export async function onRequestPost({ request, env }) {
  if (!originOk(request)) return json({ error: "Origin not allowed." }, 403);
  if (!env.REWARDS_DB) return json({ error: "Rewards is not switched on yet." }, 503);
  const db = env.REWARDS_DB; await ensurePointsSchema(db);
  const member = await memberFromRequest(db, request);
  if (!member || member.is_root) return json({ error: "Please register or login first." }, 401);
  let body; try { body = await request.json(); } catch { return json({ error: "Invalid request." }, 400); }
  const bankName = clean(body.bank_name, 80);
  const accountName = clean(body.bank_account_name, 100);
  const accountNumber = String(body.bank_account_number || "").replace(/\D/g, "");
  const dash = await dashboard(db, member);
  if (dash.points.available < 80) return json({ error: "Bank details are needed from 80 points. You have " + dash.points.available + " available points." }, 400);
  if (!bankName || !accountName || accountNumber.length < 10 || accountNumber.length > 10)
    return json({ error: "Enter bank name, account name and 10-digit account number." }, 400);
  await db.prepare("UPDATE members SET bank_name=?,bank_account_name=?,bank_account_last4=?,updated_at=CURRENT_TIMESTAMP WHERE id=?")
    .bind(bankName, accountName, accountNumber.slice(-4), member.id).run();
  if (body.action === "save_bank") {
    const fresh = await db.prepare("SELECT * FROM members WHERE id=?").bind(member.id).first();
    return json({ success: true, message: "Bank details saved. Payout opens at 100 points.", ...(await dashboard(db, fresh)) });
  }
  if (dash.points.available < 100) return json({ error: "Bank saved. You need 100 available points for ₦10,000 payout. You have " + dash.points.available + "." }, 400);
  const existing = await db.prepare("SELECT id FROM payout_requests WHERE member_id=? AND status IN ('pending_admin','approved_awaiting_transfer') LIMIT 1").bind(member.id).first();
  if (existing) return json({ error: "You already have a payout waiting for admin approval." }, 409);
  await db.prepare(`INSERT INTO payout_requests(member_id,points,amount_ngn,status,bank_name,bank_account_name,bank_account_number)
    VALUES(?,100,10000,'pending_admin',?,?,?)`).bind(member.id, bankName, accountName, accountNumber).run();
  const fresh = await db.prepare("SELECT * FROM members WHERE id=?").bind(member.id).first();
  return json({ success: true, message: "Payout request sent. Admin will approve before Paystack transfer. No money has been sent yet.", ...(await dashboard(db, fresh)) });
}
