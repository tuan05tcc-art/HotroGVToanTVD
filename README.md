# MathAI Studio 2026 (GitHub Pages + Cloudflare Worker)

Bộ mã nguồn hoàn chỉnh gồm:
- `frontend/index.html`: Giao diện Web App soạn đề Toán chuẩn Chương trình 2018, nhập PDF/ảnh/đồ thị, thanh công cụ ký hiệu MathType/LaTeX, sinh đề tương tự, kiểm soát logic số liệu, đảo nhiều mã đề và xuất Word (`.docx`) / PDF.
- `worker/worker.js` và `worker/wrangler.toml`: Backend Cloudflare Worker bảo mật `GEMINI_API_KEY` và hỗ trợ khóa mã truy cập theo thiết bị qua Cloudflare KV.

## Bước 1: Triển khai Cloudflare Worker
1. Đăng nhập [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Workers & Pages** → **Create** → **Create Worker**.
2. Đặt tên Worker (ví dụ `mathai-studio-worker`), dán toàn bộ nội dung `worker/worker.js` vào và bấm **Deploy**.
3. Vào **Settings → Variables and Secrets** của Worker → **Add**:
   - Type: `Secret` | Name: `GEMINI_API_KEY` | Value: dán khóa Gemini API của bạn.
4. Sao chép đường dẫn Worker (dạng `https://mathai-studio-worker.<subdomain>.workers.dev`).

## Bước 2: Đẩy lên GitHub Pages
1. Tạo Repository mới trên GitHub (ví dụ `mathai-studio-2026`).
2. Tải tệp `frontend/index.html` lên thư mục gốc của Repository (đặt tên là `index.html`).
3. Vào **Settings → Pages → Branch: `main` → Save**.
4. Mở trang GitHub Pages của bạn, dán URL Cloudflare Worker vào mục **Kết nối Cloudflare Worker** ở thanh bên trái và bấm **Kiểm tra kết nối Worker**.
