/**
 * Cloudflare Worker Backend cho MathAI Studio 2026
 * - Bảo mật Gemini API Key ở phía server (Biến môi trường GEMINI_API_KEY)
 * - Hỗ trợ Cloudflare KV (tùy chọn binding: ACCESS_KV) để kiểm soát mã truy cập theo thiết bị
 * - Chống CORS, xử lý OCR ảnh/đồ thị/bảng biểu, sinh đề tương tự & kiểm soát logic toán học
 */

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Access-Code, X-Device-Id",
};

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...CORS_HEADERS,
    },
  });
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);

    // 1. Endpoint kiểm tra trạng thái hệ thống
    if (url.pathname === "/api/health" && request.method === "GET") {
      return jsonResponse({
        ok: true,
        service: "MathAI Studio Cloudflare Worker",
        hasApiKey: Boolean(env.GEMINI_API_KEY),
        hasKV: Boolean(env.ACCESS_KV),
        timestamp: new Date().toISOString(),
      });
    }

    // 2. Endpoint xác thực mã truy cập (nếu giáo viên bật khóa mã qua Cloudflare KV)
    if (url.pathname === "/api/verify-code" && request.method === "POST") {
      try {
        const body = await request.json();
        const code = (body.code || "").trim();
        const deviceId = (body.deviceId || "").trim();

        if (!env.ACCESS_KV) {
          return jsonResponse({ valid: true, mode: "open", message: "Chế độ mở (không yêu cầu KV)." });
        }

        if (!code) {
          return jsonResponse({ valid: false, message: "Vui lòng nhập mã truy cập." }, 400);
        }

        const recordRaw = await env.ACCESS_KV.get(`code:${code}`);
        if (!recordRaw) {
          return jsonResponse({ valid: false, message: "Mã truy cập không tồn tại hoặc đã hết hạn." }, 403);
        }

        const record = JSON.parse(recordRaw);
        if (record.lockedDevice && deviceId && record.lockedDevice !== deviceId) {
          return jsonResponse({ valid: false, message: "Mã này đã được kích hoạt trên thiết bị khác." }, 403);
        }

        if (!record.lockedDevice && deviceId) {
          record.lockedDevice = deviceId;
          record.activatedAt = new Date().toISOString();
          await env.ACCESS_KV.put(`code:${code}`, JSON.stringify(record));
        }

        return jsonResponse({ valid: true, owner: record.owner || "Giáo viên", message: "Xác thực thành công." });
      } catch (err) {
        return jsonResponse({ valid: false, message: "Lỗi xác thực: " + err.message }, 500);
      }
    }

    // 3. Endpoint xử lý AI chính: OCR ảnh/đồ thị, biên dịch đề, sinh đề tương tự & phát triển đề
    if (url.pathname === "/api/ai/process" && request.method === "POST") {
      try {
        const body = await request.json();
        const { action, prompt, rawText, images = [], userApiKey } = body;

        // Kiểm tra mã truy cập nếu có cấu hình ACCESS_KV và REQUIRE_ACCESS_CODE === "true"
        if (env.ACCESS_KV && env.REQUIRE_ACCESS_CODE === "true") {
          const code = request.headers.get("X-Access-Code") || "";
          const deviceId = request.headers.get("X-Device-Id") || "";
          const recRaw = code ? await env.ACCESS_KV.get(`code:${code}`) : null;
          if (!recRaw) {
            return jsonResponse({ error: "Thiếu hoặc sai mã truy cập hợp lệ." }, 401);
          }
          const rec = JSON.parse(recRaw);
          if (rec.lockedDevice && deviceId && rec.lockedDevice !== deviceId) {
            return jsonResponse({ error: "Mã truy cập không khớp thiết bị đã đăng ký." }, 403);
          }
        }

        const apiKey = (env.GEMINI_API_KEY || userApiKey || "").trim();
        if (!apiKey) {
          return jsonResponse(
            { error: "Chưa cấu hình GEMINI_API_KEY trên Cloudflare Worker hoặc trong phần cài đặt." },
            400
          );
        }

        let systemInstruction = `Bạn là chuyên gia ra đề và biên soạn tài liệu Toán học THPT Việt Nam (Chương trình GDPT 2018).
Quy tắc bắt buộc:
1. Toàn bộ công thức toán phải viết chuẩn LaTeX đặt trong $...$ (công thức cùng dòng) hoặc $$...$$ (công thức độc lập).
2. Khi được yêu cầu tạo đề thi, trình bày chuẩn cấu trúc đề kiểm tra phổ thông Việt Nam (PHẦN I. Trắc nghiệm nhiều phương án lựa chọn, PHẦN II. Trắc nghiệm đúng sai, PHẦN III. Trắc nghiệm trả lời ngắn, PHẦN IV. Tự luận).
3. Kiểm soát số liệu chặt chẽ, logic toán học chính xác 100%, không ra đề vô nghiệm phi thực tế (khối lượng, chiều cao, tần số, thời gian > 0; xác suất thuộc [0; 1]; nghiệm đẹp).
4. Luôn phân tách phần ĐỀ BÀI và phần ĐÁP ÁN / HƯỚNG DẪN GIẢI CHI TIẾT bằng đúng dòng phân cách: ===DAP_AN===
5. Không viết lời chào, lời mở đầu hay giải thích ngoài lề.`;

        const userParts = [{ text: `${systemInstruction}\n\nYÊU CẦU (${action || "process"}):\n${prompt || ""}\n\nDỮ LIỆU ĐẦU VÀO:\n${rawText || ""}` }];

        if (Array.isArray(images)) {
          for (const img of images) {
            if (img && img.data && img.mimeType) {
              userParts.push({
                inline_data: {
                  mime_type: img.mimeType,
                  data: img.data,
                },
              });
            }
          }
        }

        const modelName = env.GEMINI_MODEL || "gemini-2.5-flash";
        const geminiResp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ parts: userParts }],
              generationConfig: {
                temperature: 0.35,
                maxOutputTokens: 8192,
              },
            }),
          }
        );

        const geminiData = await geminiResp.json();
        if (!geminiResp.ok || geminiData.error) {
          const msg = geminiData?.error?.message || `Gemini API trả về mã lỗi ${geminiResp.status}`;
          return jsonResponse({ error: msg }, geminiResp.status || 502);
        }

        const textOutput = geminiData?.candidates?.[0]?.content?.parts?.[0]?.text || "";
        if (!textOutput) {
          return jsonResponse({ error: "AI không trả về nội dung." }, 502);
        }

        return jsonResponse({ ok: true, result: textOutput });
      } catch (err) {
        return jsonResponse({ error: "Lỗi xử lý tại Worker: " + err.message }, 500);
      }
    }

    return jsonResponse({ error: "Không tìm thấy đường dẫn API." }, 404);
  },
};
