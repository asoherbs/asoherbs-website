import { ADMIN_EMAIL, cleanBody, setupCommunity, adminAuthorized, json } from "../../_lib/community.js";

// Admin moderation for the community mini forum. Guarded by /api/admin/_middleware.js
// (Cloudflare Access) plus the same signed admin cookie check as review moderation.
export async function onRequestGet({ request, env, data }) {
  if (!(await adminAuthorized(request, env, data))) return json({ error: "Administrator sign-in required." }, 401);
  if (!env.ORDERS_DB) return json({ error: "Database unavailable." }, 503);
  try {
    await setupCommunity(env.ORDERS_DB);
    const [topics, comments, reports, counts] = await Promise.all([
      env.ORDERS_DB.prepare("SELECT id,section,author_name,is_anonymous,is_owner,is_sample,title,body,status,flagged,created_at FROM community_topics ORDER BY CASE status WHEN 'pending' THEN 0 ELSE 1 END, created_at DESC LIMIT 100").all(),
      env.ORDERS_DB.prepare("SELECT c.id,c.topic_id,t.title AS topic_title,c.author_name,c.is_anonymous,c.is_owner,c.is_sample,c.body,c.status,c.flagged,c.created_at FROM community_comments c LEFT JOIN community_topics t ON t.id=c.topic_id ORDER BY CASE c.status WHEN 'pending' THEN 0 ELSE 1 END, c.created_at DESC LIMIT 100").all(),
      env.ORDERS_DB.prepare("SELECT id,target_type,target_id,reason,status,created_at FROM community_reports ORDER BY CASE status WHEN 'open' THEN 0 ELSE 1 END, created_at DESC LIMIT 50").all(),
      env.ORDERS_DB.prepare("SELECT (SELECT COUNT(*) FROM community_topics WHERE status='pending') AS pending_topics,(SELECT COUNT(*) FROM community_comments WHERE status='pending') AS pending_comments,(SELECT COUNT(*) FROM community_reports WHERE status='open') AS open_reports,(SELECT COUNT(*) FROM community_topics WHERE is_sample=1)+(SELECT COUNT(*) FROM community_comments WHERE is_sample=1) AS samples").first()
    ]);
    return json({ success: true, topics: topics.results || [], comments: comments.results || [], reports: reports.results || [], counts });
  } catch (e) {
    console.error("Admin community load failed:", e?.message || "unknown");
    return json({ error: "Unable to retrieve community posts." }, 500);
  }
}

export async function onRequestPost({ request, env, data }) {
  if (!(await adminAuthorized(request, env, data))) return json({ error: "Administrator sign-in required." }, 401);
  if (!env.ORDERS_DB) return json({ error: "Database unavailable." }, 503);
  let b;
  try { b = await request.json(); } catch { return json({ error: "Invalid JSON." }, 400); }
  try {
    await setupCommunity(env.ORDERS_DB);

    if (b.action === "delete_samples") {
      await env.ORDERS_DB.batch([
        env.ORDERS_DB.prepare("DELETE FROM community_comments WHERE is_sample=1"),
        env.ORDERS_DB.prepare("DELETE FROM community_topics WHERE is_sample=1")
      ]);
      return json({ success: true, message: "All sample posts deleted." });
    }

    if (b.action === "owner_reply") {
      const topicId = Number(b.topic_id);
      const body = cleanBody(b.body, 2000);
      if (!Number.isSafeInteger(topicId) || topicId < 1 || body.length < 2) return json({ error: "Write your reply first." }, 400);
      const topic = await env.ORDERS_DB.prepare("SELECT id FROM community_topics WHERE id=?").bind(topicId).first();
      if (!topic) return json({ error: "Topic not found." }, 404);
      // Owner replies publish immediately with the founder badge.
      await env.ORDERS_DB.prepare(
        "INSERT INTO community_comments(topic_id,author_name,is_owner,body,status,moderated_at,moderated_by) VALUES(?,'Oluwabukola',1,?,'approved',CURRENT_TIMESTAMP,?)"
      ).bind(topicId, body, ADMIN_EMAIL).run();
      return json({ success: true, message: "Your reply is live with your founder badge." }, 201);
    }

    if (b.action === "resolve_report") {
      const id = Number(b.id);
      if (!Number.isSafeInteger(id) || id < 1) return json({ error: "Invalid report." }, 400);
      const r = await env.ORDERS_DB.prepare("UPDATE community_reports SET status='resolved' WHERE id=?").bind(id).run();
      if (!(r?.meta?.changes > 0)) return json({ error: "Report not found." }, 404);
      return json({ success: true });
    }

    // approve / reject / delete a topic or comment
    const type = b.target_type === "comment" ? "comment" : b.target_type === "topic" ? "topic" : "";
    const id = Number(b.id);
    if (!type || !Number.isSafeInteger(id) || id < 1 || !["approved", "rejected", "pending", "delete"].includes(b.status))
      return json({ error: "Invalid update." }, 400);
    const table = type === "comment" ? "community_comments" : "community_topics";
    let r;
    if (b.status === "delete") {
      if (type === "topic") await env.ORDERS_DB.prepare("DELETE FROM community_comments WHERE topic_id=?").bind(id).run();
      r = await env.ORDERS_DB.prepare(`DELETE FROM ${table} WHERE id=?`).bind(id).run();
    } else {
      r = await env.ORDERS_DB.prepare(
        `UPDATE ${table} SET status=?,moderated_at=CURRENT_TIMESTAMP,moderated_by=? WHERE id=?`
      ).bind(b.status, ADMIN_EMAIL, id).run();
    }
    if (!(r?.meta?.changes > 0)) return json({ error: "Post not found." }, 404);
    return json({ success: true });
  } catch (e) {
    console.error("Admin community update failed:", e?.message || "unknown");
    return json({ error: "Unable to update community posts." }, 500);
  }
}
