import { SECTIONS, SECTION_SLUGS, clean, cleanBody, looksRisky, visitorHash, setupCommunity, json } from "../_lib/community.js";

// Public community API.
// GET  /api/community                 approved topics (paginated, section/search/sort)
// GET  /api/community?topic=ID        one approved topic + approved comments
// POST {action:"topic"|"comment"}     saved as PENDING, never public until admin approves
// POST {action:"helpful"|"report"}    small, rate-limited writes only when tapped
const ALLOWED_ORIGINS = ["https://asoherbs.com", "https://www.asoherbs.com"];
const PAGE_SIZE = 20;
const MAX_POSTS_PER_DAY = 5;
const MAX_PENDING = 300;

function originOk(request) {
  const origin = request.headers.get("Origin") || "";
  return !origin || ALLOWED_ORIGINS.includes(origin) || new URL(request.url).origin === origin;
}

export async function onRequestGet({ request, env }) {
  if (!env.ORDERS_DB) return json({ error: "Community unavailable." }, 503);
  const url = new URL(request.url);
  try {
    await setupCommunity(env.ORDERS_DB);
    const topicId = Number(url.searchParams.get("topic") || 0);
    if (topicId) {
      if (!Number.isSafeInteger(topicId) || topicId < 1) return json({ error: "Topic not found." }, 404);
      const topic = await env.ORDERS_DB.prepare(
        "SELECT id,section,author_name,is_anonymous,is_owner,is_sample,title,body,helpful_count,created_at FROM community_topics WHERE id=? AND status='approved'"
      ).bind(topicId).first();
      if (!topic) return json({ error: "Topic not found." }, 404);
      const comments = await env.ORDERS_DB.prepare(
        "SELECT id,author_name,is_anonymous,is_owner,is_sample,body,helpful_count,created_at FROM community_comments WHERE topic_id=? AND status='approved' ORDER BY is_owner DESC, created_at ASC LIMIT 100"
      ).bind(topicId).all();
      return json({ success: true, topic, comments: comments.results || [], sections: SECTIONS });
    }

    const section = url.searchParams.get("section") || "";
    const q = clean(url.searchParams.get("q") || "", 80);
    const sort = url.searchParams.get("sort") === "trending" ? "trending" : "latest";
    const page = Math.max(1, Math.min(50, Number(url.searchParams.get("page") || 1) || 1));
    const where = ["t.status='approved'"];
    const binds = [];
    if (section && SECTION_SLUGS.has(section)) { where.push("t.section=?"); binds.push(section); }
    if (q) { where.push("(t.title LIKE ? OR t.body LIKE ?)"); binds.push("%" + q + "%", "%" + q + "%"); }
    const order = sort === "trending"
      ? "(t.helpful_count + (SELECT COUNT(*) FROM community_comments c WHERE c.topic_id=t.id AND c.status='approved') * 3) DESC, t.created_at DESC"
      : "t.created_at DESC";
    const rows = await env.ORDERS_DB.prepare(
      `SELECT t.id,t.section,t.author_name,t.is_anonymous,t.is_owner,t.is_sample,t.title,t.body,t.helpful_count,t.created_at,
              (SELECT COUNT(*) FROM community_comments c WHERE c.topic_id=t.id AND c.status='approved') AS comment_count
       FROM community_topics t WHERE ${where.join(" AND ")} ORDER BY ${order} LIMIT ? OFFSET ?`
    ).bind(...binds, PAGE_SIZE + 1, (page - 1) * PAGE_SIZE).all();
    const topics = rows.results || [];
    const hasMore = topics.length > PAGE_SIZE;
    // Approved list may be cached briefly at the edge to protect free limits.
    return json({ success: true, topics: topics.slice(0, PAGE_SIZE), hasMore, page, sections: SECTIONS }, 200, "public, max-age=30");
  } catch (e) {
    console.error("Community load failed:", e?.message || "unknown");
    return json({ error: "Unable to load the community." }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  if (!originOk(request)) return json({ error: "Not allowed." }, 403);
  if (!env.ORDERS_DB) return json({ error: "Community unavailable." }, 503);
  let b;
  try { b = await request.json(); } catch { return json({ error: "Invalid submission." }, 400); }
  // Hidden trap field: people leave it empty, simple bots fill it in.
  if (b && b.website) return json({ success: true, message: "Thank you. Your post has been received and will appear after approval." }, 201);

  try {
    await setupCommunity(env.ORDERS_DB);
    const visitor = await visitorHash(request, env, "community");

    if (b.action === "helpful") {
      const type = b.target_type === "comment" ? "comment" : "topic";
      const id = Number(b.target_id);
      if (!Number.isSafeInteger(id) || id < 1) return json({ error: "Invalid." }, 400);
      const table = type === "comment" ? "community_comments" : "community_topics";
      const r = await env.ORDERS_DB.prepare(`UPDATE ${table} SET helpful_count=helpful_count+1 WHERE id=? AND status='approved'`).bind(id).run();
      if (!(r?.meta?.changes > 0)) return json({ error: "Not found." }, 404);
      return json({ success: true });
    }

    if (b.action === "report") {
      const type = b.target_type === "comment" ? "comment" : "topic";
      const id = Number(b.target_id);
      const reason = clean(b.reason, 200) || "Reported by a community member";
      if (!Number.isSafeInteger(id) || id < 1) return json({ error: "Invalid." }, 400);
      const recent = await env.ORDERS_DB.prepare(
        "SELECT COUNT(*) AS n FROM community_reports WHERE ip_hash=? AND created_at > datetime('now','-1 day')"
      ).bind(visitor).first();
      if (Number(recent?.n || 0) >= 10) return json({ error: "You have reported several posts today. Thank you, we are looking into them." }, 429);
      await env.ORDERS_DB.prepare(
        "INSERT INTO community_reports(target_type,target_id,reason,ip_hash) VALUES(?,?,?,?)"
      ).bind(type, id, reason, visitor).run();
      return json({ success: true, message: "Thank you. We will look into this post." }, 201);
    }

    if (b.action !== "topic" && b.action !== "comment") return json({ error: "Invalid submission." }, 400);

    const anonymous = b.anonymous ? 1 : 0;
    const name = anonymous ? "Anonymous" : clean(b.name, 50);
    const body = cleanBody(b.body, 2000);
    if (!anonymous && name.length < 2) return json({ error: "Please write your name, or choose to post anonymously." }, 400);
    if (body.length < 3) return json({ error: "Please write a little more." }, 400);
    if (/^(oluwabukola|asoherbs|admin|founder)\b/i.test(name)) return json({ error: "That name is reserved for the Asoherbs team. Please use another name." }, 400);

    const recent = await env.ORDERS_DB.prepare(
      "SELECT (SELECT COUNT(*) FROM community_topics WHERE ip_hash=? AND created_at > datetime('now','-1 day')) + (SELECT COUNT(*) FROM community_comments WHERE ip_hash=? AND created_at > datetime('now','-1 day')) AS n"
    ).bind(visitor, visitor).first();
    if (Number(recent?.n || 0) >= MAX_POSTS_PER_DAY)
      return json({ error: "You have posted several times today. Please come back tomorrow." }, 429);
    const pending = await env.ORDERS_DB.prepare(
      "SELECT (SELECT COUNT(*) FROM community_topics WHERE status='pending') + (SELECT COUNT(*) FROM community_comments WHERE status='pending') AS n"
    ).first();
    if (Number(pending?.n || 0) >= MAX_PENDING)
      return json({ error: "We are approving a large number of posts. Please try again later." }, 503);

    const flagged = looksRisky(body) || looksRisky(b.title || "");
    if (b.action === "topic") {
      const section = String(b.section || "");
      const title = clean(b.title, 120);
      if (!SECTION_SLUGS.has(section)) return json({ error: "Please choose a section." }, 400);
      if (title.length < 5) return json({ error: "Please give your topic a clear title." }, 400);
      await env.ORDERS_DB.prepare(
        "INSERT INTO community_topics(section,author_name,is_anonymous,title,body,status,flagged,ip_hash) VALUES(?,?,?,?,?,'pending',?,?)"
      ).bind(section, name, anonymous, title, body, flagged, visitor).run();
    } else {
      const topicId = Number(b.topic_id);
      if (!Number.isSafeInteger(topicId) || topicId < 1) return json({ error: "Topic not found." }, 404);
      const topic = await env.ORDERS_DB.prepare(
        "SELECT id FROM community_topics WHERE id=? AND status='approved'"
      ).bind(topicId).first();
      if (!topic) return json({ error: "Topic not found." }, 404);
      await env.ORDERS_DB.prepare(
        "INSERT INTO community_comments(topic_id,author_name,is_anonymous,body,status,flagged,ip_hash) VALUES(?,?,?,?,'pending',?,?)"
      ).bind(topicId, name, anonymous, body, flagged, visitor).run();
    }
    return json({ success: true, message: "Thank you. Your post has been received and will appear after Oluwabukola approves it." }, 201);
  } catch (e) {
    console.error("Community save failed:", e?.message || "unknown");
    return json({ error: "Unable to save your post." }, 500);
  }
}
