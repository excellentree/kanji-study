
export default {
  async fetch(request, env) {
    const corsHeaders = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization"
    };

    const json = (data, status = 200) =>
      new Response(JSON.stringify(data), {
        status,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json; charset=UTF-8"
        }
      });

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }

    const url = new URL(request.url);
    const path = url.pathname;

    if (request.headers.get("Authorization") !==
        `Bearer ${env.ADMIN_TOKEN}`) {
      return json({ error: "認証に失敗しました。" }, 401);
    }

    try {
      if (path === "/api/questions" && request.method === "GET") {
        const result = await env.DB.prepare(
          "SELECT * FROM questions ORDER BY category, set_number, display_order"
        ).all();

        return json({ questions: result.results });
      }

      if (path === "/api/questions" && request.method === "POST") {
        const q = await request.json();

        const result = await env.DB.prepare(`
          INSERT INTO questions
          (category, set_number, display_order, word,
           front_hint, back_hint, meaning, is_active)
          VALUES (?, ?, ?, ?, ?, ?, ?, 1)
        `).bind(
          q.category, q.set_number, q.display_order,
          q.word, q.front_hint, q.back_hint, q.meaning
        ).run();

        return json({ success: true, id: result.meta.last_row_id });
      }

      const match = path.match(/^\/api\/questions\/(\d+)$/);

      if (match && request.method === "PUT") {
        const q = await request.json();

        await env.DB.prepare(`
          UPDATE questions SET
          category = ?, set_number = ?, display_order = ?,
          word = ?, front_hint = ?, back_hint = ?, meaning = ?
          WHERE id = ?
        `).bind(
          q.category, q.set_number, q.display_order,
          q.word, q.front_hint, q.back_hint, q.meaning,
          Number(match[1])
        ).run();

        return json({ success: true });
      }

      if (match && request.method === "DELETE") {
        await env.DB.prepare(
          "DELETE FROM questions WHERE id = ?"
        ).bind(Number(match[1])).run();

        return json({ success: true });
      }

      return json({ error: "Not found" }, 404);

    } catch (error) {
      return json({ error: error.message }, 500);
    }
  }
};

