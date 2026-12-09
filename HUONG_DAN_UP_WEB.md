# Hướng Dẫn Đưa Kho Học Liệu Số Môn Ngữ Văn Cấp THPT (TP. Đà Nẵng) Lên Mạng (GitHub + Supabase + Vercel)

Toàn bộ mã nguồn đã được tối ưu sẵn để chạy **miễn phí 100%** trên **Vercel** (web + API serverless, không cần cài thư viện ngoài) và **Supabase** (cơ sở dữ liệu PostgreSQL + lưu trữ đám mây Storage).

### Dữ liệu đã đóng gói sẵn khi đưa lên mạng
- **8 ảnh sinh hoạt cụm hiện tại** (3 ảnh năm học 2025 - 2026 + 5 ảnh mẫu đợt tháng 12/2026): được **gắn cứng ngay trong mã nguồn web** (`public/activity-media/`), tải siêu nhanh qua CDN Vercel và **tốn 0 MB dung lượng Supabase**. Sau này khi thêm ảnh mới trên web, ảnh mới sẽ tự động lưu lên Supabase Storage (và khi xóa/thay ảnh trên web vẫn thao tác bình thường).
- **Kho học liệu trống**: bắt đầu với **0 tài liệu** và giữ nguyên đúng **3 thư mục**:
  1. `Sáng kiến kinh nghiệm`
  2. `Sinh hoạt chuyên đề`
  3. `Ngân hàng đề thi`
- **89 trường THPT TP. Đà Nẵng** + **91 tài khoản** (`admin`, `khach`, và 89 tài khoản cấp trường).
- **Bảo mật trên mạng**: khung điền nhanh tài khoản minh họa ở trang Đăng nhập chỉ xuất hiện khi chạy `localhost` và **tự động ẩn hoàn toàn** khi chạy trên tên miền Vercel.

---

## Bước 1: Tạo dự án trên Supabase (Cơ sở dữ liệu & Kho lưu trữ)

1. Truy cập https://supabase.com → Đăng nhập (bằng tài khoản GitHub).
2. Nhấn **New project**:
   - **Name**: `kho-hoc-lieu-ngu-van-danang` (hoặc tên tùy chọn).
   - **Database Password**: đặt mật khẩu mạnh và ghi nhớ.
   - **Region**: chọn **Southeast Asia (Singapore)** để truy cập từ Việt Nam nhanh nhất.
3. Nhấn **Create new project** và chờ 1–2 phút khởi tạo xong.

---

## Bước 2: Chạy file SQL khởi tạo dữ liệu

1. Ở menu bên trái Supabase, vào **SQL Editor** → **New query**.
2. Mở file `supabase/schema_and_seed.sql` trong thư mục dự án, sao chép toàn bộ nội dung (`Ctrl+A` → `Ctrl+C`) và dán vào ô SQL Editor.
3. Nhấn **Run** (hoặc `Ctrl+Enter`).
4. Khi thấy thông báo **Success**, kiểm tra nhanh:
   - Vào **Table Editor**: có đủ 9 bảng (`schools`: 89 dòng, `users`: 91 dòng, `doc_folders`: 3 dòng, `activities`: 2 dòng, `photos`: 8 dòng, `documents`: 0 dòng).
   - Vào **Storage**: có đủ 3 bucket công khai (`avatars`, `photos`, `docs`).

---

## Bước 3: Lấy 2 khóa kết nối Supabase

1. Ở menu bên trái Supabase, vào **Project Settings** (biểu tượng bánh răng) → **API** (hoặc **API Keys**).
2. Sao chép và lưu tạm 2 giá trị sau:
   - **`SUPABASE_URL`**: mục **Project URL** (dạng `https://xxxxxxxx.supabase.co`).
   - **`SUPABASE_SERVICE_ROLE_KEY`**: mục **Secret key** (`sb_secret_...`) hoặc **service_role** (trong tab *Legacy anon, service_role API keys* — **không** dùng `anon/publishable` key).

> **Lưu ý bảo mật**: Không chia sẻ khóa `service_role` / `sb_secret_` ra ngoài và không dán vào mã nguồn. Chỉ nhập khóa này trong mục **Environment Variables** của Vercel.

---

## Bước 4: Đẩy mã nguồn lên GitHub

1. Truy cập https://github.com/new và tạo một repository mới (ví dụ: `kho-hoc-lieu-ngu-van-danang`, có thể chọn **Private** hoặc **Public**, **không** tích chọn *Add a README file* hay *.gitignore*).
2. Sao chép đường dẫn repo (dạng `https://github.com/<ten-tai-khoan>/kho-hoc-lieu-ngu-van-danang.git`).
3. Mở PowerShell trong thư mục dự án và chạy 2 lệnh:

```powershell
git remote add origin https://github.com/<ten-tai-khoan>/kho-hoc-lieu-ngu-van-danang.git
git push -u origin main
```

*(Thư mục `data/` chứa database cục bộ đã được tự động loại trừ bởi `.gitignore` nên repo rất gọn nhẹ, chỉ ~1.5 MB.)*

---

## Bước 5: Triển khai lên Vercel

1. Truy cập https://vercel.com → Đăng nhập bằng **GitHub**.
2. Nhấn **Add New...** → **Project** → chọn repository `kho-hoc-lieu-ngu-van-danang` → **Import**.
3. Giữ nguyên cấu hình mặc định (Framework Preset: **Other**).
4. Mở mục **Environment Variables**, thêm đúng **2 biến môi trường** (chọn đủ *Production, Preview, Development*):
   - `SUPABASE_URL` = *(Project URL ở Bước 3)*
   - `SUPABASE_SERVICE_ROLE_KEY` = *(Secret / service_role key ở Bước 3)*
5. Nhấn **Deploy** và chờ khoảng 30–60 giây. Xong sẽ nhận được link web (dạng `https://kho-hoc-lieu-ngu-van-danang.vercel.app`).

---

## Bước 6: Kiểm tra và bảo mật sau khi lên mạng

1. Mở link Vercel vừa tạo → kiểm tra Trang chủ hiển thị đủ 8 ảnh sinh hoạt cụm và phần giới thiệu.
2. Nhấn nút **Đăng nhập** (góc trên phải):
   - Tài khoản Admin mặc định: `admin` / `admin123` → **Đổi mật khẩu Admin ngay** trong menu tài khoản → **Đổi mật khẩu**.
   - Tài khoản Khách mặc định: `khach` / `khach123`.
   - 89 tài khoản trường THPT: mật khẩu mặc định `12345` (xem danh sách tên đăng nhập trong tab **Quản trị** → **Tài khoản & Phân quyền**).
3. Vào tab **Kho học liệu**: xác nhận có sẵn 3 thư mục (`Sáng kiến kinh nghiệm`, `Sinh hoạt chuyên đề`, `Ngân hàng đề thi`) đang trống để sẵn sàng đăng tải tài liệu (hỗ trợ cả tải tệp trực tiếp lên Supabase tối đa 50 MB và gắn link Google Drive).
4. Vào tab **Quản trị** → **Cài đặt & Dung lượng** để theo dõi dung lượng lưu trữ Supabase Storage (1 GB miễn phí).

---

## Mẹo cập nhật mã nguồn sau này

Mỗi khi chỉnh sửa giao diện hoặc thay ảnh cứng trong `public/activity-media/`, chỉ cần chạy:

```powershell
git add .
git commit -m "Cap nhat giao dien / anh trang chu"
git push
```

Vercel sẽ tự động cập nhật bản web mới trong khoảng 30 giây.
