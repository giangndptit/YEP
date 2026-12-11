# YEP Lucky Draw

Web app quay số may mắn cho tiệc cuối năm: admin nhập danh sách quay, sếp bấm quay từ `/boss`, màn chiếu tự chạy hiệu ứng quay trực tiếp, mọi người xem danh sách trúng thưởng trên điện thoại.

- `/` — trên **máy tính** (màn chiếu): màn quay 3D chỉ xem, tự chạy ngay khi có người bấm quay; trên **điện thoại** (màn < 1024px): danh sách người trúng thưởng
- `/boss` — trang tiếng Hàn **không cần đăng nhập** cho sếp: nút 추첨 시작 (quay) → 당첨 확정 (xác nhận). Ai có link đều bấm được: đừng chiếu/gửi link này lên nhóm chung
- `/login` → `/admin` — quản trị (danh sách quay, QR, reset kết quả)
- `/draw` — màn quay số của admin (có nút, dự phòng khi không dùng `/boss`); `/draw?lite` — chế độ nhẹ cho laptop yếu (xem bên dưới)

## Yêu cầu

Node.js >= 20.

## Cài đặt

```bash
npm install
```

## Chạy dev

```bash
npm run dev
```

API chạy ở cổng `3000`, Vite dev server (client) ở cổng `5173` và proxy `/api` sang `3000`. Mở `http://localhost:5173`.

## Chạy production

```bash
npm run build && npm start
```

Server Express phục vụ cả API lẫn `client/dist` tại `http://localhost:3000` (lắng nghe `0.0.0.0`).

### Deploy nhanh lên server (nginx + pm2 + Cloudflare Flexible)

```bash
git clone git@github.com:giangndptit/YEP.git && cd YEP && ./deploy.sh
```

Script tự tạo `.env` (PORT=9999, PUBLIC_URL, ADMIN_SECRET ngẫu nhiên), build, ghi config nginx
cho `sdg-yep-2026.gdcv.site` → `127.0.0.1:9999`, rồi chạy bằng pm2. Cập nhật: `git pull && ./deploy.sh`.

### Chạy bằng pm2 thủ công

```bash
cp .env.example .env   # sửa PUBLIC_URL, ADMIN_SECRET
npm ci && npm run build
pm2 start ecosystem.config.cjs
pm2 save && pm2 startup   # tự chạy lại khi reboot
```

Cập nhật code: `git pull && npm ci && npm run build && pm2 restart yep`.
Luôn chạy đúng **1 process** (fork mode): toàn bộ trạng thái nằm trong bộ nhớ của process đó.
Màn chiếu và `/boss` nhận cập nhật tức thì qua `GET /api/events` (Server-Sent Events); `deploy.sh` đã cấu hình nginx tắt buffering cho đường này.

## Biến môi trường

Cách dễ nhất: sao chép file mẫu rồi sửa giá trị. Server tự đọc `.env` ở thư mục gốc repo khi khởi động (biến đặt trong shell được ưu tiên hơn). File `.env` không được commit.

```bash
cp .env.example .env
```

| Biến | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `PORT` | `3000` | Cổng server |
| `DATA_DIR` | `data/` ở thư mục gốc repo | Nơi lưu danh sách quay và kết quả |
| `PUBLIC_URL` | (không đặt) | URL hiển thị trong mã QR ở `/admin`; nếu không đặt sẽ dùng địa chỉ đang mở trình duyệt. Nên đặt thành `http://<IP-LAN>:3000` |
| `ADMIN_SECRET` | ngẫu nhiên mỗi lần khởi động | Khóa ký token đăng nhập admin |

Tài khoản admin cố định trong code: `poorcoder` / `poorcoder`.

**Token đăng nhập admin hết hạn sau 24 giờ**, và nếu không đặt `ADMIN_SECRET` thì mọi token mất hiệu lực mỗi khi restart server. Vì vậy vào **ngày sự kiện**: chạy server với `ADMIN_SECRET` cố định, rồi **đăng nhập lại** `/login` trên máy chiếu trước giờ quay (đừng dùng phiên đăng nhập từ hôm trước).

Ví dụ đặt trực tiếp trong shell thay vì `.env`: `PUBLIC_URL=http://192.168.1.50:3000 ADMIN_SECRET=chuoi-bi-mat npm start`

## Asset (tùy chọn)

Thả file vào `client/public/assets/`; file nào thiếu thì app tự dùng giao diện/âm thanh mặc định:

- `bg-draw.jpg` — nền màn hình quay số
- `bg-mobile.jpg` — nền trang kết quả trên điện thoại
- `title.png` — tiêu đề trên màn hình quay số
- `logo.png` — logo (hiện nhỏ ở đầu màn `/draw` và trang điện thoại `/`)
- `music/draw.mp3` — nhạc nền, tự phát lặp khi mở `/draw` và to lên khi quay
- `music/win.mp3` — nhạc khi có kết quả

**Build lại sau khi thêm asset** (`npm run build`) rồi restart server.

## Màn chiếu chạy chậm? `/draw?lite`

Màn `/draw` giới hạn độ phân giải WebGL (pixel ratio ≤ 1.25) và **tự động hạ chất lượng** nếu khung hình giảm thấp kéo dài vài giây (bỏ hiệu ứng bóng bẩy clearcoat, hạt lấp lánh, nền chuyển động). Nếu laptop chiếu vẫn giật, mở **`/draw?lite`** để chạy chế độ nhẹ ngay từ đầu (không khử răng cưa, nền tĩnh). Kết quả quay không bị ảnh hưởng.

## Quy trình ngày sự kiện

0. Khởi động server với `ADMIN_SECRET` (và `PUBLIC_URL`), rồi đăng nhập lại `/login` — token cũ có thể đã hết hạn (24 giờ).
1. Đăng nhập `/login`, vào `/admin`, dán danh sách quay (mỗi dòng một mã) và lưu. Mọi mã trong danh sách đều được quay, không cần điểm danh.
2. In/chiếu mã QR ở `/admin` để mọi người quét và xem danh sách trúng thưởng.
3. Chạy thử vài lượt quay.
4. Bấm **Reset kết quả quay** ở `/admin` để xoá kết quả chạy thử.

Sửa danh sách giữa chừng: người đã trúng vẫn giữ trong kết quả; nếu kết quả đang chờ xác nhận là mã vừa bị xoá khỏi danh sách thì kết quả đó bị huỷ.
5. Mở `/` trên máy tính nối máy chiếu (toàn màn hình, F11) và **bấm vào màn hình một lần** để bật nhạc (trình duyệt chặn tự phát nhạc).
6. Sếp mở `/boss` trên điện thoại/laptop: bấm **추첨 시작** → màn chiếu chạy hiệu ứng quay ngay lập tức → trên `/boss` hiện mã trúng → bấm **당첨 확정** để xác nhận. Danh sách trúng thưởng trên màn chiếu và điện thoại chỉ cập nhật sau khi xác nhận.
7. Dự phòng: admin vẫn có thể quay từ `/draw` (hoặc `/draw?lite` nếu máy yếu); màn chiếu `/` cũng chạy hiệu ứng theo.

## Lưu ý

- Chỉ chạy **1 process** server duy nhất (dữ liệu giữ trong bộ nhớ và ghi ra file, nhiều process sẽ lệch nhau).
- Sao lưu thư mục `data/` trước và sau sự kiện.
- Nếu một file trong `data/` bị hỏng/rỗng, server sẽ dừng và in rõ tên file: sửa lại nội dung (khôi phục từ bản sao lưu) hoặc xoá file đó nếu chấp nhận mất dữ liệu của nó, rồi chạy lại.
- Mất mạng giữa lúc bấm **QUAY SỐ**: sau ~8 giây màn hình báo lỗi và nhạc dừng; bấm **QUAY SỐ** lại — nếu server đã chọn người trước đó, hiệu ứng sẽ chạy lại cho **đúng người đó** (không quay người mới).
- Test bằng điện thoại: kết nối cùng Wi-Fi với máy chạy server và mở `http://<IP-LAN>:3000` (lấy IP bằng `ipconfig getifaddr en0` trên macOS). Có thể cần cho phép Node qua firewall.
