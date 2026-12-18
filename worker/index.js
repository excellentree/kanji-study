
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
      return new Response(null, {
        status: 204,
        headers: corsHeaders
      });
    }

    const url = new URL(request.url);
    const path = url.pathname;
    const isStudyApi = path.startsWith("/api/study/");
    const HOMOPHONE_CATEGORY = "同音・同訓異字";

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
      // 管理画面：問題登録（1問ずつ）
      // ==================================

      if (
        path === "/api/questions" &&
        request.method === "POST"
      ) {
        const q = await request.json();
        const isHomophone =
          q.category === HOMOPHONE_CATEGORY;

        const requiredFields = [
          "category",
          "set_number",
          "display_order",
          "word",
          "meaning"
        ];

        if (isHomophone) {
          requiredFields.push("reading", "answer");
        } else {
          requiredFields.push("front_hint", "back_hint");
        }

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

        const setNumber = Number(q.set_number);
        const displayOrder = Number(q.display_order);

        if (
          !Number.isInteger(setNumber) ||
          setNumber < 1 ||
          !Number.isInteger(displayOrder) ||
          displayOrder < 1
        ) {
          return json({
            error: "セット番号または表示順が正しくありません。"
          }, 400);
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
            reading,
            answer,
            is_active
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
        `).bind(
          q.category,
          setNumber,
          displayOrder,
          q.word.trim(),
          (q.front_hint || "").trim(),
          (q.back_hint || "").trim(),
          (q.meaning || "").trim()
          (q.reading || "").trim(),
          (q.answer || "").trim()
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

        const isHomophone =
          q.category === HOMOPHONE_CATEGORY;

        const requiredFields = [
          "category",
          "set_number",
          "display_order",
          "word",
          "meaning"
        ];

        if (isHomophone) {
          requiredFields.push("reading", "answer");
        } else {
          requiredFields.push("front_hint", "back_hint");
        }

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

        const setNumber = Number(q.set_number);
        const displayOrder = Number(q.display_order);

        if (
          !Number.isInteger(setNumber) ||
          setNumber < 1 ||
          !Number.isInteger(displayOrder) ||
          displayOrder < 1
        ) {
          return json({
            error: "セット番号または表示順が正しくありません。"
          }, 400);
        }

        await env.DB.prepare(`
          UPDATE questions SET
            category = ?,
            set_number = ?,
            display_order = ?,
            word = ?,
            front_hint = ?,
            back_hint = ?,
            meaning = ?,
            reading = ?,
            answer = ?
          WHERE id = ?
        `).bind(
          q.category,
          setNumber,
          displayOrder,
          q.word.trim(),
          (q.front_hint || "").trim(),
          (q.back_hint || "").trim(),
          q.meaning.trim(),
          (q.reading || "").trim(),
          (q.answer || "").trim(),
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
      // 学習画面：セット一覧取得
      // ==================================

      if (
        path === "/api/study/sets" &&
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
          SELECT
            q.set_number,
            COUNT(*) AS question_count,
            COUNT(DISTINCT
              CASE
                WHEN rg.reading IS NOT NULL
                THEN rg.reading
              END
            ) AS pair_count
          FROM questions q
          LEFT JOIN (
            SELECT
              set_number,
              reading
            FROM questions
            WHERE
              is_active = 1
              AND category = ?
              AND reading IS NOT NULL
              AND TRIM(reading) != ''
            GROUP BY set_number, reading
            HAVING COUNT(*) >= 2
          ) rg
            ON q.set_number = rg.set_number
            AND q.reading = rg.reading
          WHERE
            q.is_active = 1
            AND q.category = ?
          GROUP BY q.set_number
          ORDER BY q.set_number ASC
        `).bind(
          category,
          category
        ).all();

        return json({
          sets: result.results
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
      // 学習画面：同音・同訓異字のペア出題
      // ==================================

      if (
        path === "/api/study/questions" &&
        request.method === "GET" &&
        url.searchParams.get("category") === HOMOPHONE_CATEGORY
      ) {
        const category =
          url.searchParams.get("category");

        const mode =
          url.searchParams.get("mode") || "random";

        const setNumber =
          url.searchParams.get("set_number");

        let setCondition = "";
        let bindings = [category];

        if (mode === "set") {
          const number = Number(setNumber);

          if (
            !Number.isInteger(number) ||
            number <= 0
          ) {
            return json({
              error: "セット番号が正しくありません。"
            }, 400);
          }

          setCondition = "AND set_number = ?";
          bindings.push(number);

        } else if (mode !== "random") {
          return json({
            error: "出題モードが正しくありません。"
          }, 400);
        }

        const groups = await env.DB.prepare(`
          SELECT reading
          FROM questions
          WHERE
            is_active = 1
            AND category = ?
            AND reading IS NOT NULL
            AND TRIM(reading) != ''
            ${setCondition}
          GROUP BY reading
          HAVING COUNT(*) >= 2
          ORDER BY RANDOM()
          LIMIT 10
        `).bind(...bindings).all();

        const pairs = [];

        for (const group of groups.results) {
          let pairQuery = `
            SELECT *
            FROM questions
            WHERE
              is_active = 1
              AND category = ?
              AND reading = ?
          `;

          const pairBindings = [
            category,
            group.reading
          ];

          if (mode === "set") {
            pairQuery += " AND set_number = ?";
            pairBindings.push(Number(setNumber));
          }

          pairQuery += `
            ORDER BY
              is_saved DESC,
              shown_count ASC,
              CASE
                WHEN last_shown_at IS NULL THEN 0
                ELSE 1
              END ASC,
              last_shown_at ASC,
              RANDOM()
            LIMIT 2
          `;

          const selected = await env.DB.prepare(
            pairQuery
          ).bind(...pairBindings).all();

          if (selected.results.length === 2) {
            pairs.push({
              reading: group.reading,
              questions: selected.results
            });
          }
        }

        const questions = pairs.flatMap(
          pair => pair.questions
        );

        return json({
          questions,
          pairs,
          count: questions.length,
          pair_count: pairs.length,
          mode,
          set_number: mode === "set"
            ? Number(setNumber)
            : null
        });
      }

      // ==================================
      // 学習画面：通常カテゴリーの出題
      // ==================================

      if (
        path === "/api/study/questions" &&
        request.method === "GET"
      ) {
        const category =
          url.searchParams.get("category");

        const mode =
          url.searchParams.get("mode") || "random";

        const setNumber =
          url.searchParams.get("set_number");

        if (!category) {
          return json({
            error: "カテゴリーが指定されていません。"
          }, 400);
        }

        let result;

        if (mode === "set") {
          const number = Number(setNumber);

          if (
            !Number.isInteger(number) ||
            number <= 0
          ) {
            return json({
              error: "セット番号が正しくありません。"
            }, 400);
          }

          result = await env.DB.prepare(`
            SELECT *
            FROM questions
            WHERE
              is_active = 1
              AND category = ?
              AND set_number = ?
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
          `).bind(
            category,
            number
          ).all();

        } else if (mode === "random") {
          result = await env.DB.prepare(`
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

        } else {
          return json({
            error: "出題モードが正しくありません。"
          }, 400);
        }

        return json({
          questions: result.results,
          count: result.results.length,
          mode,
          set_number: mode === "set"
            ? Number(setNumber)
            : null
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
        ].slice(0, 20);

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
