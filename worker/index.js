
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

    // CORS
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: corsHeaders
      });
    }

    const url = new URL(request.url);
    const path = url.pathname;

    // 学習画面用API
    const isStudyApi = path.startsWith("/api/study/");

    // 管理画面用APIは認証必須
    if (
      !isStudyApi &&
      request.headers.get("Authorization") !==
        `Bearer ${env.ADMIN_TOKEN}`
    ) {
      return json({
        error: "認証に失敗しました。"
      }, 401);
    }

    try {

      // ==================================
      // 管理画面：問題一覧
      // ==================================

      if (
        path === "/api/questions" &&
        request.method === "GET"
      ) {
        const result = await env.DB.prepare(`
          SELECT *
          FROM questions
          ORDER BY category, set_number, display_order, id
        `).all();

        return json({
          questions: result.results
        });
      }

      // ==================================
      // 管理画面：問題登録
      // ==================================

      if (
        path === "/api/questions" &&
        request.method === "POST"
      ) {
        const q = await request.json();

        const requiredFields = [
          "category",
          "set_number",
          "display_order",
          "word",
          "front_hint",
          "back_hint",
          "meaning"
        ];

        for (const field of requiredFields) {
          if (
            q[field] === undefined ||
            q[field] === null ||
            String(q[field]).trim() === ""
          ) {
            return json({
              error: `${field} が入力されていません。`
            }, 400);
          }
        }

        const result = await env.DB.prepare(`
          INSERT INTO questions (
            category,
            set_number,
            display_order,
            word,
            front_hint,
            back_hint,
            meaning,
            is_active
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, 1)
        `).bind(
          q.category,
          Number(q.set_number),
          Number(q.display_order),
          q.word,
          q.front_hint,
          q.back_hint,
          q.meaning
        ).run();

        return json({
          success: true,
          id: result.meta.last_row_id
        });
      }

      // ==================================
      // 管理画面：問題編集
      // ==================================

      const match = path.match(
        /^\/api\/questions\/(\d+)$/
      );

      if (
        match &&
        request.method === "PUT"
      ) {
        const q = await request.json();

        await env.DB.prepare(`
          UPDATE questions SET
            category = ?,
            set_number = ?,
            display_order = ?,
            word = ?,
            front_hint = ?,
            back_hint = ?,
            meaning = ?
          WHERE id = ?
        `).bind(
          q.category,
          Number(q.set_number),
          Number(q.display_order),
          q.word,
          q.front_hint,
          q.back_hint,
          q.meaning,
          Number(match[1])
        ).run();

        return json({
          success: true
        });
      }

      // ==================================
      // 管理画面：問題削除
      // ==================================

      if (
        match &&
        request.method === "DELETE"
      ) {
        await env.DB.prepare(`
          DELETE FROM questions
          WHERE id = ?
        `).bind(
          Number(match[1])
        ).run();

        return json({
          success: true
        });
      }

      // ==================================
      // 管理画面：保存・保存解除
      // ==================================

      const saveMatch = path.match(
        /^\/api\/questions\/(\d+)\/save$/
      );

      if (
        saveMatch &&
        request.method === "PUT"
      ) {
        const body = await request.json();

        const isSaved =
          body.is_saved === true ||
          body.is_saved === 1 ||
          body.is_saved === "1"
            ? 1
            : 0;

        await env.DB.prepare(`
          UPDATE questions
          SET is_saved = ?
          WHERE id = ?
        `).bind(
          isSaved,
          Number(saveMatch[1])
        ).run();

        return json({
          success: true,
          is_saved: isSaved
        });
      }

      // ==================================
      // 学習画面：保存・保存解除
      // ==================================

      if (
        path === "/api/study/save" &&
        request.method === "POST"
      ) {
        const body = await request.json();

        const id = Number(body.id);

        const isSaved =
          body.is_saved === true ||
          body.is_saved === 1 ||
          body.is_saved === "1"
            ? 1
            : 0;

        if (
          !Number.isInteger(id) ||
          id <= 0
        ) {
          return json({
            error: "問題IDが不正です。"
          }, 400);
        }

        const result = await env.DB.prepare(`
          UPDATE questions
          SET is_saved = ?
          WHERE id = ?
            AND is_active = 1
        `).bind(
          isSaved,
          id
        ).run();

        if (result.meta.changes === 0) {
          return json({
            error: "対象の問題が見つかりません。"
          }, 404);
        }

        return json({
          success: true,
          id,
          is_saved: isSaved
        });
      }

      // ==================================
      // 学習画面：カテゴリー別に問題取得
      // ==================================

      if (
        path === "/api/study/questions" &&
        request.method === "GET"
      ) {
        const category =
          url.searchParams.get("category");

        if (!category) {
          return json({
            error: "カテゴリーが指定されていません。"
          }, 400);
        }

        const result = await env.DB.prepare(`
          SELECT *
          FROM questions
          WHERE
            is_active = 1
            AND category = ?
          ORDER BY
            is_saved DESC,
            shown_count ASC,
            CASE
              WHEN last_shown_at IS NULL THEN 0
              ELSE 1
            END ASC,
            last_shown_at ASC,
            RANDOM()
          LIMIT 10
        `).bind(category).all();

        return json({
          questions: result.results
        });
      }

      // ==================================
      // 学習画面：出題履歴を記録
      // ==================================

      if (
        path === "/api/study/seen" &&
        request.method === "POST"
      ) {
        const body = await request.json();

        const ids = [
          ...new Set(
            (Array.isArray(body.ids) ? body.ids : [])
              .map(Number)
              .filter(id =>
                Number.isInteger(id) && id > 0
              )
          )
        ].slice(0, 10);

        if (ids.length === 0) {
          return json({
            error: "記録する問題IDがありません。"
          }, 400);
        }

        const placeholders = ids
          .map(() => "?")
          .join(",");

        const result = await env.DB.prepare(`
          UPDATE questions
          SET
            shown_count = shown_count + 1,
            last_shown_at = CURRENT_TIMESTAMP
          WHERE
            id IN (${placeholders})
            AND is_active = 1
        `).bind(...ids).run();

        return json({
          success: true,
          recorded: result.meta.changes
        });
      }

      // ==================================
      // 該当APIなし
      // ==================================

      return json({
        error: "Not found"
      }, 404);

    } catch (error) {

      return json({
        error: error.message || "サーバーエラーが発生しました。"
      }, 500);

    }
  }
};
