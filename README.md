# YEP Lucky Draw

Web app quay số may mắn cho tiệc cuối năm: nhân viên điểm danh bằng điện thoại, admin quản lý whitelist và quay số trên màn hình lớn.

- `/` — trang điểm danh (điện thoại)
- `/login` → `/admin` — quản trị (whitelist, QR, reset)
- `/draw` — màn hình quay số (trình chiếu)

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

## Biến môi trường

| Biến | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `PORT` | `3000` | Cổng server |
| `DATA_DIR` | `data/` ở thư mục gốc repo | Nơi lưu dữ liệu điểm danh/kết quả |
| `PUBLIC_URL` | (không đặt) | URL hiển thị trong mã QR ở `/admin`; nếu không đặt sẽ dùng địa chỉ đang mở trình duyệt. Nên đặt thành `http://<IP-LAN>:3000` |
| `ADMIN_SECRET` | ngẫu nhiên mỗi lần khởi động | Khóa ký token đăng nhập admin |

Tài khoản admin cố định trong code: `poorcoder` / `poorcoder`. Nếu không đặt `ADMIN_SECRET`, mỗi lần restart server admin phải đăng nhập lại (token hết hiệu lực).

Ví dụ: `PUBLIC_URL=http://192.168.1.50:3000 ADMIN_SECRET=chuoi-bi-mat npm start`

## Asset (tùy chọn)

Thả file vào `client/public/assets/`; file nào thiếu thì app tự dùng giao diện/âm thanh mặc định:

- `bg-draw.jpg` — nền màn hình quay số
- `bg-mobile.jpg` — nền trang điểm danh trên điện thoại
- `title.png` — tiêu đề trên màn hình quay số
- `logo.png` — logo
- `music/draw.mp3` — nhạc khi quay (lặp)
- `music/win.mp3` — nhạc khi có kết quả

**Build lại sau khi thêm asset** (`npm run build`) rồi restart server.

## Quy trình ngày sự kiện

1. Đăng nhập `/login`, vào `/admin`, nhập danh sách whitelist.
2. In/chiếu mã QR ở `/admin` để nhân viên quét và điểm danh.
3. Chạy thử với vài điện thoại.
4. Reset dữ liệu chạy thử (nút reset ở `/admin`).
5. Mở `/draw` trên máy chiếu và quay: bấm **QUAY SỐ** → hiệu ứng quay → **XÁC NHẬN KẾT QUẢ**. Điện thoại của người trúng chỉ cập nhật sau khi admin xác nhận kết quả.

## Lưu ý

- Chỉ chạy **1 process** server duy nhất (dữ liệu giữ trong bộ nhớ và ghi ra file, nhiều process sẽ lệch nhau).
- Sao lưu thư mục `data/` trước và sau sự kiện.
- Test bằng điện thoại: kết nối cùng Wi-Fi với máy chạy server và mở `http://<IP-LAN>:3000` (lấy IP bằng `ipconfig getifaddr en0` trên macOS). Có thể cần cho phép Node qua firewall.
