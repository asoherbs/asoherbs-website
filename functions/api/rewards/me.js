import { json, ensureSchema, memberFromRequest, dashboard } from "../../_lib/rewards.js";
export async function onRequestGet({ request, env }) {
  if (!env.REWARDS_DB) return json({ error: "Rewards is not switched on yet." }, 503);
  await ensureSchema(env.REWARDS_DB);
  const member = await memberFromRequest(env.REWARDS_DB, request);
  if (!member) return json({ authenticated: false }, 401);
  return json({ authenticated: true, ...(await dashboard(env.REWARDS_DB, member)) });
}
