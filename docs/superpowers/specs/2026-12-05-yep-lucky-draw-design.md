# YEP Lucky Draw — Thiết kế

*Ngày: 2026-12-05 · Dự án: Web quay số trúng thưởng Year End Party — Samsung SDS, Solution Dev Group*

> **Thay đổi 2026-12-12 — `/boss` và màn chiếu trực tiếp:**
> - `/boss`: trang **tiếng Hàn, không đăng nhập** cho sếp. Nút 추첨 시작 (`POST /api/boss/draw`) → "추첨 중…" trong đúng thời lượng hiệu ứng → hiện mã trúng + nút 당첨 확정 (`POST /api/boss/confirm`). Dùng chung logic quay/xác nhận với admin.
> - `/` trên **máy tính** (màn ≥ 1024px): màn quay 3D chỉ xem, không có nút. Nhận sự kiện qua SSE `GET /api/events` (snapshot khi kết nối + mỗi thay đổi `draw/confirm/reset/whitelist`, kèm `{ candidates, winners, pending }`, heartbeat 25 s) và chạy hiệu ứng ngay khi có lượt quay từ `/boss` hoặc `/draw`. Mở trang khi đã có kết quả chờ thì hiện thẳng kết quả. Xác nhận đến khi hiệu ứng chưa xong thì chạy hết hiệu ứng rồi mới về trạng thái chờ.
> - `/` trên **điện thoại**: giữ nguyên danh sách trúng thưởng (chỉ kết quả đã xác nhận).
> - Mã trúng hiện trên màn chiếu ngay khi quay (trước khi xác nhận); danh sách trúng thưởng chỉ cập nhật sau khi sếp xác nhận. *(Người dùng chọn.)*

> **Thay đổi 2026-12-08 — bỏ điểm danh** (thay thế mọi phần về điểm danh bên dưới):
> - Danh sách admin nhập (whitelist) **chính là danh sách quay**: ứng viên = danh sách − người đã trúng. Không còn `POST /api/checkin`, `checkins.json`, localStorage hay highlight mã của mình.
> - `/` chỉ hiển thị **danh sách người trúng thưởng** (đã xác nhận), tự cập nhật 4 giây/lần. `GET /api/state` trả `{ winners }`.
> - `/admin`: thống kê *Trong danh sách / Đã trúng / Còn lại*, mã đã trúng có dấu ★; QR dẫn tới trang kết quả; chỉ còn nút **Reset kết quả quay** (`POST /api/admin/reset` xoá winners + pending).
> - Sửa danh sách giữa chừng: người đã trúng vẫn giữ trong kết quả; kết quả chờ xác nhận bị huỷ nếu mã đó bị xoá khỏi danh sách. *(Quyết định của Claude.)*
> - `/draw` hiển thị toàn bộ người còn trong danh sách quay; hiệu ứng, nhạc, quy trình quay → xác nhận giữ nguyên.

## 1. Mục đích

Web dùng trong buổi Year End Party (~150 người) để:
- Nhân viên **điểm danh** bằng điện thoại (quét QR → nhập mã nhân viên).
- Admin **quay số chọn ngẫu nhiên 1 người may mắn** mỗi lần bấm, trên màn chiếu, với hiệu ứng lồng cầu xổ số 3D + nhạc.

Phần mềm **không quản lý giải thưởng**: MC công bố giải gì, phần mềm chỉ chọn người.

## 2. Mục tiêu / Không làm / Thất bại nếu

**Mục tiêu**
- Chỉ người có trong whitelist và đã điểm danh mới có cơ hội trúng.
- Mỗi người trúng tối đa 1 lần (trúng xong bị loại khỏi danh sách quay).
- Hiệu ứng quay đủ hấp dẫn để chiếu lên màn lớn.
- Chạy ổn định trên localhost; người dùng tự deploy lên VPS sau.

**Không làm**
- Quản lý hạng giải / số lượng giải.
- Xử lý người trúng vắng mặt (vẫn ghi nhận là đã trúng; MC tự quay tiếp).
- Đồng bộ hiệu ứng quay lên điện thoại nhân viên.
- Database, hệ thống tài khoản, phân quyền nhiều admin.
- Bước deploy VPS (người dùng tự làm).

**Thất bại nếu** (dù chạy được)
- Kết quả hiện trên điện thoại nhân viên trước khi admin bấm xác nhận.
- Reload màn chiếu giữa lúc quay làm đổi/mất kết quả.
- Một người trúng 2 lần, hoặc người không điểm danh lại trúng.
- Hiệu ứng giật/lag trên laptop chiếu thông thường.

## 3. Ràng buộc (người dùng đã chốt)

- **Frontend:** ReactJS. **API:** Node.js.
- **Lưu trữ:** file JSON trên đĩa, không dùng database.
- **Admin:** tài khoản hardcode `poorcoder` / `poorcoder`.
- **Chạy được trên localhost**; sau này deploy VPS (ổ đĩa bền vững, nên lưu file an toàn).
- **Mã nhân viên:** string, tối đa 50 ký tự.
- **Bóng trong lồng:** a–z, 0–9, dấu chấm `.`.
- **Thời lượng hiệu ứng:** tự co giãn theo độ dài mã (không cố định 10s).
- **Chống gian lận điểm danh:** localStorage — mỗi điện thoại chỉ điểm danh được 1 mã; đã điểm danh thì không hiện lại màn điểm danh.
- **Chỉ hiển thị mã nhân viên**, không có tên thật — mọi nơi (danh sách, chúc mừng) hiện đúng mã. Whitelist chỉ là danh sách mã.
- **Điểm danh mở suốt sự kiện**, không khoá: người đến muộn vẫn điểm danh và có cơ hội ở lượt quay sau. Người trúng mà không có mặt thì MC bỏ qua.
- **Ngày sự kiện chạy trên VPS** (domain public). URL dùng cho mã QR cấu hình được (biến môi trường hoặc trong `/admin`). Asset (nhạc, font, texture) đóng gói kèm app, không phụ thuộc CDN.

## 4. Các cách đã cân nhắc

**Nền tảng**
- Next.js + Vercel + Supabase — được đề xuất ban đầu, **không chọn**: người dùng muốn React + Node tách riêng, lưu file, tự host VPS.
- Node + SQLite trên Render/Railway — **không chọn**: gói miễn phí hay mất dữ liệu; người dùng có VPS.
- **Đã chọn:** React (Vite) + Node (Express), lưu JSON, chạy trên VPS của người dùng.

**Hiệu ứng**
- Animation CSS thuần — **không chọn**: trông "giả".
- 2D có vật lý — được đề xuất, **không chọn**.
- **Đã chọn: 3D** (Three.js qua react-three-fiber). Lồng cầu dựng bằng code; ảnh nền/tiêu đề do người dùng generate bằng ChatGPT (prompt đã cung cấp trong hội thoại, xem §10).

**Cập nhật cho điện thoại**
- Realtime đồng bộ hiệu ứng — **không chọn** (phức tạp, không cần).
- **Đã chọn:** điện thoại polling định kỳ, chỉ cập nhật danh sách người trúng sau khi quay xong.

## 5. Các trang

| URL | Người dùng | Đăng nhập | Nội dung |
|---|---|---|---|
| `/` | Nhân viên (mở bằng QR, trên điện thoại) | Không | Điểm danh; sau đó xem danh sách tham dự + danh sách trúng thưởng |
| `/draw` | Admin (màn chiếu) | Có | Lồng cầu 3D, nút quay, danh sách tham dự, danh sách trúng thưởng |
| `/admin` | Admin | Có | Nhập whitelist, các thao tác quản trị |

`/draw` và `/admin` dùng chung một lần đăng nhập (`poorcoder/poorcoder`). *(Quyết định của Claude.)*

### 5.1 Trang nhân viên `/`
- **Chưa điểm danh** (localStorage không có mã): form nhập mã nhân viên.
  - Chuẩn hoá: trim, chuyển chữ thường.
  - Lỗi: mã rỗng / >50 ký tự / không có trong whitelist / **mã đã được điểm danh** (mỗi mã chỉ điểm danh 1 lần trên server; kể cả chính người đó đổi điện thoại cũng bị từ chối — không có cơ chế huỷ điểm danh).
  - Thành công: lưu mã vào localStorage, chuyển sang màn chính.
- **Đã điểm danh:** không hiện form nữa. Màn chính gồm:
  - **Danh sách người đã điểm danh**; dòng của chính mình được **highlight + animation nhấp nháy**.
  - **Danh sách người trúng thưởng** (thứ tự lượt quay; chỉ hiện người đã được admin **xác nhận**, xem §6.3).
  - Tự cập nhật bằng polling (~3–5s).
  - Không có màn chúc mừng riêng trên điện thoại.
- Nếu localStorage có mã nhưng server không còn ghi nhận (do admin reset): xoá localStorage, hiện lại form. *(Quyết định của Claude.)*

### 5.2 Màn quay số `/draw`
- Hiển thị: lồng cầu 3D (trung tâm), máng hứng bóng, **toàn bộ ~150 người đã điểm danh** và chưa trúng (lưới mã nhỏ), **danh sách người đã trúng**.
- Nút **Quay**: bị khoá khi đang quay, khi đang có kết quả chờ xác nhận, hoặc khi không còn ai để quay.
- Sau hiệu ứng: hiện nút **Xác nhận kết quả**. Chỉ khi bấm, người này mới được thêm vào danh sách trúng thưởng và biến mất khỏi lưới tham dự.

### 5.3 Trang quản trị `/admin`
- **Nhập whitelist:** dán vào textarea, mỗi dòng 1 mã. Validate từng mã: ≤50 ký tự, chỉ `a–z 0–9 .` (sau khi chuyển chữ thường), bỏ trùng. Báo rõ dòng lỗi. Lưu = **thay thế** toàn bộ whitelist. *(Quyết định của Claude.)*
- Xem whitelist + trạng thái điểm danh của từng mã.
- **Reset** điểm danh và/hoặc kết quả quay (để chạy thử trước sự kiện), có hộp thoại xác nhận.
- Hiển thị URL trang nhân viên + **mã QR** sinh sẵn để in. *(Quyết định của Claude.)*

## 6. Cơ chế quay số

### 6.1 Chọn người (server)
- `POST /api/draw` (cần đăng nhập): server chọn ngẫu nhiên đều (`crypto.randomInt`) trong tập *đã điểm danh − đã trúng (đã xác nhận)*, lưu thành **kết quả chờ xác nhận** (`pending`) và trả về mã đó. Người này **chưa** vào danh sách trúng thưởng.
- Kết quả chờ được lưu trên server: reload `/draw` sẽ hiện lại đúng người đó kèm nút Xác nhận, không quay người mới. Không quay tiếp được khi còn kết quả chờ. *(Quyết định của Claude.)*

### 6.2 Hiệu ứng (màn `/draw`)
1. **Quay lồng:** lồng cầu 3D xoay, bóng nảy tung bên trong, nhạc bắt đầu.
2. **Rơi bóng:** các ký tự của mã trúng lần lượt rơi ra máng theo **thứ tự ngẫu nhiên** (khán giả đoán dần là ai).
3. **Sắp xếp:** khi đủ ký tự, các bóng bay về đúng vị trí tạo thành mã (ví dụ `nguyen.anhtuan`).
4. **Chúc mừng:** phóng to tên, pháo giấy, nhạc kết.
- **Thời lượng:** co giãn theo độ dài mã (khoảng thời gian rơi mỗi ký tự giảm dần khi mã dài; mã 50 ký tự vẫn phải kết thúc trong thời gian hợp lý). Con số cụ thể do builder tinh chỉnh.
- **Bóng trong lồng:** bộ đủ 37 bóng (a–z, 0–9, `.`); trước mỗi lần quay, bổ sung thêm bản sao cho các ký tự lặp lại trong mã trúng để đủ số bóng rơi ra. *(Quyết định của Claude.)*
- **Nhạc:** file mp3 do người dùng cung cấp (royalty-free), đặt vào thư mục assets; phát/lặp trong lúc quay. Có nhạc mặc định/placeholder để chạy thử. Trình duyệt chỉ phát nhạc sau tương tác của người dùng — nút Quay chính là tương tác đó.
- **Hiệu năng:** phải mượt trên laptop chiếu thông thường (Chrome, 1080p).

### 6.3 Xác nhận kết quả
- Hiệu ứng xong, admin bấm **Xác nhận kết quả** → `POST /api/draw/confirm` → người trúng được ghi vào danh sách trúng thưởng, xoá trạng thái chờ.
- API công khai (`/api/state`) chỉ trả người đã xác nhận → điện thoại **chỉ cập nhật sau khi admin bấm xác nhận**, không bị lộ sớm.
- Không có tự động xác nhận theo timeout.

## 7. Dữ liệu (file JSON)

Thư mục `data/` (đường dẫn cấu hình được):
- `whitelist.json` — mảng mã nhân viên.
- `checkins.json` — `{ code, checkedInAt }`.
- `winners.json` — `{ code, confirmedAt }` theo thứ tự xác nhận.
- `pending.json` — kết quả đang chờ xác nhận `{ code, drawnAt }` hoặc rỗng.

Ghi file **atomic** (ghi file tạm rồi rename) và tuần tự hoá các lần ghi (hàng đợi trong process) để tránh hỏng file khi 150 người điểm danh cùng lúc. Một process Node duy nhất.

## 8. API (phác thảo)

| Method | Path | Auth | Mô tả |
|---|---|---|---|
| POST | `/api/checkin` | — | Điểm danh `{ code }` |
| GET | `/api/state?code=` | — | Danh sách đã điểm danh, người trúng (đã xác nhận), trạng thái mã của mình |
| POST | `/api/login` | — | Trả token admin |
| GET | `/api/admin/state` | admin | Whitelist, check-in, winners, kết quả chờ |
| PUT | `/api/admin/whitelist` | admin | Thay whitelist |
| POST | `/api/admin/reset` | admin | Reset check-in / winners |
| POST | `/api/draw` | admin | Chọn ngẫu nhiên → kết quả chờ |
| POST | `/api/draw/confirm` | admin | Xác nhận → vào danh sách trúng |

Auth: login hardcode → token lưu trong bộ nhớ server / ký HMAC, gửi qua header. Chi tiết do builder quyết.

## 9. Cấu trúc & chạy local (quyết định của Claude)

- Repo gồm `client/` (Vite + React) và `server/` (Express). Khi build, server phục vụ luôn file tĩnh của client → khi deploy chỉ cần 1 process Node + reverse proxy.
- `npm run dev` chạy cả hai trên localhost; truy cập từ điện thoại cùng wifi qua IP LAN để test.

## 10. Thiết kế hình ảnh

- Tông: navy/xanh Samsung `#1428A0`, navy đậm `#0B1035`, vàng ánh kim `#F5C451`.
- Người dùng generate bằng ChatGPT (prompt đã gửi trong hội thoại): phông màn chiếu 16:9, phông điện thoại 9:16, tiêu đề "YEAR END PARTY 2026 — Solution Dev Group – Lucky Draw", ảnh tham khảo phong cách lồng cầu.
- Logo Samsung SDS: dùng file chính thức do người dùng cung cấp.
- Ảnh nền, tiêu đề, logo, nhạc: người dùng gửi sau. Trước đó dùng gradient/nhạc placeholder để không chặn tiến độ.

## 11. Để builder quyết

- Thư viện cụ thể (react-three-fiber, drei, rapier/cannon hoặc mô phỏng tự viết, thư viện QR, confetti).
- Timing chi tiết của từng pha hiệu ứng.
- Bố cục chi tiết màn `/draw` cho ~150 tên.
- Chu kỳ polling, cơ chế token.
