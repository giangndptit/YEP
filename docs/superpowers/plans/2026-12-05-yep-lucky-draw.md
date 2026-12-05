# YEP Lucky Draw — Kế hoạch triển khai

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Web điểm danh + quay số may mắn 3D cho YEP Solution Dev Group, chạy được trên localhost (sau này người dùng tự deploy VPS).

**Architecture:** Monorepo npm workspaces gồm `server/` (Express, ESM, lưu JSON trên đĩa, state giữ trong bộ nhớ và ghi xuống file qua hàng đợi atomic) và `client/` (Vite + React, react-three-fiber cho lồng cầu). Ở chế độ production, server phục vụ luôn `client/dist` nên chỉ cần 1 process Node. Logic hiệu ứng (bộ bóng, timeline, vật lý) tách thành module thuần để test được; phần 3D chỉ render theo các module đó.

**Tech Stack:** Node ≥ 20, Express 4, Vitest, Supertest · React 18, Vite 5, react-router-dom 6, three, @react-three/fiber 8, @react-three/drei 9, qrcode.react, canvas-confetti, @fontsource/be-vietnam-pro, @testing-library/react · concurrently.

**Spec:** `docs/superpowers/specs/2026-12-05-yep-lucky-draw-design.md`

## Global Constraints

- Frontend ReactJS, API Node.js; **không database**, chỉ file JSON trong `data/` (đường dẫn qua env `DATA_DIR`, mặc định `<repo>/data`).
- Admin hardcode: username `poorcoder`, password `poorcoder`. Một lần đăng nhập dùng cho cả `/draw` và `/admin`.
- Mã nhân viên: sau khi `trim()` + `toLowerCase()`, phải khớp `/^[a-z0-9.]{1,50}$/`. Không có tên thật — mọi nơi hiển thị đúng mã.
- Bóng trong lồng: a–z, 0–9, `.` (37 ký tự).
- Mỗi mã chỉ điểm danh **1 lần** trên server (đổi điện thoại cũng bị từ chối). Điểm danh mở suốt sự kiện, không khoá.
- Điện thoại: localStorage key `yep.myCode`; đã có thì không hiện form điểm danh. Không có màn chúc mừng trên điện thoại.
- Quay số 2 bước: `POST /api/draw` tạo **pending** → hiệu ứng → admin bấm **Xác nhận kết quả** → `POST /api/draw/confirm` mới ghi vào winners. API công khai chỉ trả winners đã xác nhận. Còn pending thì không quay tiếp được. Không có tự động xác nhận.
- Thời lượng hiệu ứng co giãn theo độ dài mã.
- Không tải gì từ CDN lúc chạy (font, nhạc, texture đóng gói kèm app).
- Màu: `#1428A0` (xanh Samsung), `#0B1035` (navy), `#F5C451` (vàng). Asset thật (ảnh, logo, nhạc) người dùng gửi sau → dùng gradient + nhạc tổng hợp bằng Web Audio làm placeholder.
- Toàn bộ text giao diện bằng tiếng Việt.

## Review Focus

1. **150 người điểm danh cùng lúc** → không mất bản ghi, file JSON không hỏng. (Test ở Task 3.)
2. **Server restart giữa sự kiện** (kể cả lúc đang có pending) → mọi dữ liệu và pending còn nguyên. (Test ở Task 3.)
3. **Bấm Quay 2 lần / mở 2 tab `/draw`** → không tạo pending thứ hai; lần sau nhận 409 kèm pending hiện có. (Test ở Task 3, Task 4.)
4. **Hết người để quay** (mọi người đã trúng hoặc chưa ai điểm danh) → 409 `NO_CANDIDATES`, nút Quay bị khoá với thông báo rõ. (Test ở Task 3, Task 7.)
5. **Nhập mã trên điện thoại có hoa/khoảng trắng** (`"  ND.Giang1 "`) → được chấp nhận như `nd.giang1`; `"nd giang"` hoặc chuỗi 51 ký tự → lỗi `INVALID_CODE`. (Test ở Task 1, Task 5.)

---

## Cấu trúc file

```
package.json                     # workspaces + scripts dev/build/start/test
.gitignore                       # node_modules, dist, data
server/
  package.json
  src/codes.js                   # chuẩn hoá & validate mã, parse whitelist
  src/store.js                   # đọc/ghi JSON atomic, hàng đợi ghi
  src/lottery.js                 # nghiệp vụ: whitelist, checkin, draw, confirm, reset
  src/auth.js                    # login hardcode, token HMAC, middleware
  src/app.js                     # Express routes
  src/index.js                   # khởi động, serve client/dist
  test/*.test.js
client/
  package.json, vite.config.js, index.html
  public/assets/                 # nơi đặt ảnh/nhạc người dùng gửi sau
  src/main.jsx, src/App.jsx      # router
  src/api.js                     # gọi API
  src/theme.css                  # biến màu, nền, font
  src/hooks/usePolling.js
  src/components/CodeList.jsx    # danh sách mã, highlight + nhấp nháy mã của mình
  src/components/WinnerList.jsx
  src/pages/CheckinPage.jsx      # /
  src/pages/LoginPage.jsx        # /login
  src/pages/AdminPage.jsx        # /admin
  src/pages/DrawPage.jsx         # /draw
  src/draw/balls.js              # bộ bóng cho một lần quay
  src/draw/timeline.js           # lịch thời gian hiệu ứng
  src/draw/physics.js            # mô phỏng bóng trong lồng cầu
  src/draw/sound.js              # nhạc quay (file hoặc synth)
  src/draw/LotteryScene.jsx      # scene 3D
  src/draw/useDrawSequence.js    # máy trạng thái quay
  src/**/*.test.js(x)
README.md
```

---

### Task 1: Khởi tạo monorepo + module mã nhân viên

**Files:**
- Create: `package.json`, `.gitignore`, `server/package.json`, `server/src/codes.js`
- Test: `server/test/codes.test.js`

**Interfaces:**
- Produces:
  - `normalizeCode(raw: string): string` — trim + lowercase.
  - `isValidCode(code: string): boolean` — `/^[a-z0-9.]{1,50}$/` trên chuỗi đã normalize.
  - `parseWhitelist(text: string): { codes: string[], errors: { line: number, value: string }[] }` — tách dòng (`\r?\n`), bỏ dòng trống, normalize, loại trùng (giữ lần đầu, không tính là lỗi), dòng không hợp lệ vào `errors` với `line` tính từ 1.
  - `BALL_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789.'`

- [ ] **Step 1:** `git init`; tạo root `package.json` (`"private": true`, `"workspaces": ["server","client"]`, scripts `test` chạy test cả 2 workspace) và `.gitignore` (`node_modules`, `dist`, `data`). `server/package.json`: `"type": "module"`, deps `express`, devDeps `vitest`, `supertest`, script `"test": "vitest run"`.
- [ ] **Step 2: Viết test thất bại** `server/test/codes.test.js`:
```js
expect(normalizeCode('  ND.Giang1 ')).toBe('nd.giang1')
expect(isValidCode('nd.giang1')).toBe(true)
expect(isValidCode('nd giang')).toBe(false)
expect(isValidCode('a'.repeat(50))).toBe(true)
expect(isValidCode('a'.repeat(51))).toBe(false)
expect(isValidCode('')).toBe(false)
expect(isValidCode('dung_pt1')).toBe(false)
expect(parseWhitelist('nd.giang1\n\nHM.Trang\r\nhm.trang\nbad code\n')).toEqual({
  codes: ['nd.giang1', 'hm.trang'],
  errors: [{ line: 5, value: 'bad code' }],
})
expect(BALL_CHARS).toHaveLength(37)
```
- [ ] **Step 3:** `npm install` ở root, chạy `npm test -w server` → FAIL (module chưa có).
- [ ] **Step 4:** Implement `server/src/codes.js`.
- [ ] **Step 5:** `npm test -w server` → PASS.
- [ ] **Step 6: Commit** `feat(server): code normalization and whitelist parsing`

---

### Task 2: Store JSON atomic

**Files:**
- Create: `server/src/store.js`
- Test: `server/test/store.test.js`

**Interfaces:**
- Produces: `createStore(dataDir: string): { read<T>(name: string, fallback: T): Promise<T>, write(name: string, value: unknown): Promise<void> }`
  - File là `<dataDir>/<name>.json`; tự tạo thư mục.
  - `read` trả `fallback` nếu file chưa có.
  - `write`: ghi `<name>.json.tmp` rồi `fs.rename` (atomic); mọi lần ghi được nối vào **một Promise chain chung** để chạy tuần tự.

- [ ] **Step 1: Viết test thất bại** (dùng thư mục tạm `fs.mkdtemp`):
  - `read('x', [])` khi chưa có file → `[]`.
  - `write('x', [1,2])` rồi `read('x', [])` → `[1,2]`.
  - Gọi 100 lần `write('x', [i])` không await rồi `await Promise.all(...)` → `read` trả `[99]` và không còn file `.tmp`.
- [ ] **Step 2:** Chạy → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Chạy → PASS.
- [ ] **Step 5: Commit** `feat(server): atomic JSON store`

---

### Task 3: Nghiệp vụ lottery

**Files:**
- Create: `server/src/lottery.js`
- Test: `server/test/lottery.test.js`

**Interfaces:**
- Consumes: `createStore`, `normalizeCode`, `isValidCode`, `parseWhitelist`.
- Produces: `async createLottery(store, { randomInt = crypto.randomInt, now = () => new Date().toISOString() } = {})` → object:
  - `setWhitelist(text): { ok: true, count } | { ok: false, errors }` — dùng `parseWhitelist`; có lỗi thì **không lưu gì**. Lưu thì thay toàn bộ whitelist và xoá các checkin không còn trong whitelist.
  - `checkin(raw): { ok: true, code } | { ok: false, error: 'INVALID_CODE' | 'NOT_IN_WHITELIST' | 'ALREADY_CHECKED_IN' }`
  - `publicState(raw?): { checkins: string[], winners: string[], me: { code, checkedIn } | null }` — `checkins` theo thứ tự điểm danh; `winners` chỉ đã xác nhận, theo thứ tự xác nhận.
  - `adminState(): { whitelist: string[], checkins: {code, checkedInAt}[], winners: {code, confirmedAt}[], pending: {code, drawnAt} | null, candidates: string[] }` — `candidates` = checkin − winners (pending vẫn nằm trong candidates cho đến khi xác nhận).
  - `draw(): { ok: true, pending } | { ok: false, error: 'PENDING_EXISTS', pending } | { ok: false, error: 'NO_CANDIDATES' }` — chọn `candidates[randomInt(candidates.length)]`.
  - `confirm(): { ok: true, winner } | { ok: false, error: 'NO_PENDING' }`
  - `reset({ checkins: boolean, winners: boolean })` — `winners: true` xoá cả winners và pending.
- State nằm trong bộ nhớ (nạp từ store khi tạo); mỗi thao tác thay đổi state **đồng bộ** rồi gọi `store.write` (không await trước khi trả kết quả cho logic kiểm tra) để không có race giữa các request. Các method thay đổi dữ liệu trả Promise resolve sau khi ghi xong. File: `whitelist`, `checkins`, `winners`, `pending`.

- [ ] **Step 1: Viết test thất bại**, mỗi test một thư mục tạm, whitelist `'nd.giang1\nnguyen.anhtuan\nhm.trang\ncj.hong\ndung.pt1'`:
  - `checkin(' ND.Giang1 ')` → `{ok:true, code:'nd.giang1'}`; lần hai → `ALREADY_CHECKED_IN`; `'abc'` → `NOT_IN_WHITELIST`; `'nd giang'` → `INVALID_CODE`.
  - `setWhitelist('ok\nbad code')` → `{ok:false, errors:[{line:2, value:'bad code'}]}` và whitelist cũ còn nguyên.
  - `draw()` khi chưa ai điểm danh → `NO_CANDIDATES`.
  - Với `randomInt = () => 1`, checkin `nd.giang1`, `hm.trang` → `draw()` pending code `hm.trang`; `publicState().winners` là `[]`; `draw()` lần hai → `PENDING_EXISTS` cùng pending; `confirm()` → winners `['hm.trang']`; `confirm()` lần hai → `NO_PENDING`; `adminState().candidates` → `['nd.giang1']`.
  - **Review Focus 1:** 150 mã trong whitelist, `Promise.all` 150 lần `checkin` → tạo lottery mới trên cùng thư mục → `publicState().checkins` có đủ 150.
  - **Review Focus 2:** checkin + `draw()` → tạo lottery mới cùng thư mục → `adminState().pending.code` giống cũ, checkins giữ nguyên.
  - `reset({winners:true, checkins:false})` xoá winners + pending, giữ checkins.
  - `publicState('Nd.Giang1').me` → `{code:'nd.giang1', checkedIn:true}`; với mã chưa điểm danh → `checkedIn:false`.
- [ ] **Step 2:** Chạy → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Chạy → PASS.
- [ ] **Step 5: Commit** `feat(server): lottery domain (checkin, draw, confirm, reset)`

---

### Task 4: Auth + HTTP API + server khởi động

**Files:**
- Create: `server/src/auth.js`, `server/src/app.js`, `server/src/index.js`
- Test: `server/test/app.test.js`

**Interfaces:**
- Consumes: `createStore`, `createLottery`.
- Produces:
  - `auth.js`: `login(username, password): string | null`; `requireAdmin` (Express middleware, đọc `Authorization: Bearer <token>`, sai → 401 `{error:'UNAUTHORIZED'}`). Token = `<issuedAtMs>.<hmacSha256(issuedAtMs, secret)>`, hết hạn sau 24h; `secret = process.env.ADMIN_SECRET` hoặc random lúc khởi động.
  - `app.js`: `async createApp({ dataDir, staticDir? }): express.Application`.
  - Routes (JSON):

| Method | Path | Auth | Thành công | Lỗi |
|---|---|---|---|---|
| POST | `/api/checkin` `{code}` | — | 200 `{code}` | 400 `{error}` (mã lỗi từ lottery) |
| GET | `/api/state?code=` | — | 200 `publicState` | — |
| GET | `/api/config` | — | 200 `{publicUrl: process.env.PUBLIC_URL ?? null}` | — |
| POST | `/api/login` `{username,password}` | — | 200 `{token}` | 401 |
| GET | `/api/admin/state` | admin | 200 `adminState` | 401 |
| PUT | `/api/admin/whitelist` `{text}` | admin | 200 `{count}` | 400 `{errors}` |
| POST | `/api/admin/reset` `{checkins,winners}` | admin | 200 | 401 |
| POST | `/api/draw` | admin | 200 `{pending}` | 409 `{error, pending?}` |
| POST | `/api/draw/confirm` | admin | 200 `{winner}` | 409 `{error:'NO_PENDING'}` |

  - `index.js`: `PORT` mặc định `3000`, `DATA_DIR` mặc định `../data` tính từ `server/`, `staticDir` = `../client/dist` nếu tồn tại; route không phải `/api` trả `index.html` (SPA fallback). Listen trên `0.0.0.0` để điện thoại cùng wifi truy cập được.

- [ ] **Step 1: Viết test thất bại** (supertest):
  - `POST /api/login` sai mật khẩu → 401; đúng `poorcoder/poorcoder` → có `token`.
  - `GET /api/admin/state` không token → 401.
  - `PUT /api/admin/whitelist` rồi `POST /api/checkin {code:'HM.Trang'}` → 200 `{code:'hm.trang'}`; lặp lại → 400 `{error:'ALREADY_CHECKED_IN'}`.
  - `POST /api/draw` → 200; `GET /api/state` → `winners: []`; `POST /api/draw` lần hai → 409 `PENDING_EXISTS`; `POST /api/draw/confirm` → 200; `GET /api/state` → `winners: ['hm.trang']`.
  - `POST /api/draw` khi không còn ai → 409 `NO_CANDIDATES`.
- [ ] **Step 2:** Chạy → FAIL.
- [ ] **Step 3:** Implement `auth.js`, `app.js`, `index.js`; thêm script `"start": "node src/index.js"`, `"dev": "node --watch src/index.js"` vào `server/package.json`.
- [ ] **Step 4:** Chạy → PASS. Chạy thử `npm run dev -w server`, `curl localhost:3000/api/state` → JSON.
- [ ] **Step 5: Commit** `feat(server): HTTP API with admin auth`

---

### Task 5: Client scaffold + trang điểm danh của nhân viên

**Files:**
- Create: `client/package.json`, `client/vite.config.js`, `client/index.html`, `client/src/main.jsx`, `client/src/App.jsx`, `client/src/theme.css`, `client/src/api.js`, `client/src/hooks/usePolling.js`, `client/src/components/CodeList.jsx`, `client/src/components/WinnerList.jsx`, `client/src/pages/CheckinPage.jsx`, `client/public/assets/.gitkeep`
- Modify: `package.json` (root: `"dev": "concurrently -n api,web \"npm run dev -w server\" \"npm run dev -w client\""`, `"build": "npm run build -w client"`, `"start": "npm start -w server"`)
- Test: `client/src/pages/CheckinPage.test.jsx`

**Interfaces:**
- Consumes: các route ở Task 4.
- Produces:
  - `api.js`: `api.checkin(code)`, `api.state(code?)`, `api.config()`, `api.login(username, password)`, `api.adminState()`, `api.setWhitelist(text)`, `api.reset(opts)`, `api.draw()`, `api.confirm()`. Lỗi HTTP ném `ApiError { status, body }`. Hàm admin tự gắn token từ localStorage `yep.adminToken`; gặp 401 thì xoá token và `window.location.assign('/login?next=' + pathname)`.
  - `usePolling(fn, intervalMs): { data, error, refresh }`.
  - `<CodeList codes={string[]} highlight={string|null} />` — mã `highlight` có class `is-me` (nền vàng, animation nhấp nháy `@keyframes blink`) và tự `scrollIntoView` lần đầu.
  - `<WinnerList winners={string[]} />` — đánh số thứ tự 1..n.
  - Router (`App.jsx`): `/` → `CheckinPage`, `/login`, `/admin`, `/draw`.
- Vite: dev server `host: true`, proxy `/api` → `http://localhost:3000`. Vitest + jsdom + @testing-library/react.
- Bản đồ thông báo lỗi tiếng Việt: `INVALID_CODE` → "Mã nhân viên chỉ gồm chữ a–z, số 0–9 và dấu chấm, tối đa 50 ký tự", `NOT_IN_WHITELIST` → "Mã nhân viên không có trong danh sách khách mời", `ALREADY_CHECKED_IN` → "Mã này đã được điểm danh".

- [ ] **Step 1: Viết test thất bại** `CheckinPage.test.jsx` (mock `api`):
  - localStorage trống → có ô nhập mã và nút "Điểm danh".
  - Nhập `' ND.Giang1 '`, `api.checkin` resolve `{code:'nd.giang1'}` → localStorage `yep.myCode` = `'nd.giang1'`, form biến mất, có heading "Danh sách tham dự".
  - `api.checkin` reject `ApiError(400, {error:'ALREADY_CHECKED_IN'})` → hiện "Mã này đã được điểm danh", localStorage vẫn trống.
  - Nhập `'nd giang'` → hiện lỗi `INVALID_CODE` mà **không gọi** `api.checkin`.
  - localStorage có `'nd.giang1'`, `api.state` trả `me.checkedIn:false` → localStorage bị xoá, form hiện lại.
  - localStorage có `'nd.giang1'`, `api.state` trả `checkins:['hm.trang','nd.giang1']`, `winners:['hm.trang']` → phần tử `nd.giang1` có class `is-me`; mục "Người trúng thưởng" chứa `hm.trang`.
- [ ] **Step 2:** `npm test -w client` → FAIL.
- [ ] **Step 3:** Implement các file trên. Trang chính poll `api.state(myCode)` mỗi **4000 ms**. Giao diện mobile-first: tiêu đề "YEAR END PARTY 2026 · Solution Dev Group", nền gradient navy → `#1428A0` (dùng `/assets/bg-mobile.jpg` nếu có), font Be Vietnam Pro từ `@fontsource`.
- [ ] **Step 4:** `npm test -w client` → PASS. `npm run dev`, mở `http://localhost:5173` ở chế độ mobile, điểm danh thử bằng whitelist nhập qua curl.
- [ ] **Step 5: Commit** `feat(client): employee check-in page`

---

### Task 6: Đăng nhập + trang quản trị `/admin`

**Files:**
- Create: `client/src/pages/LoginPage.jsx`, `client/src/pages/AdminPage.jsx`, `client/src/components/RequireAdmin.jsx`
- Modify: `client/src/App.jsx`
- Test: `client/src/pages/AdminPage.test.jsx`

**Interfaces:**
- Consumes: `api.*`, `CodeList`.
- Produces: `<RequireAdmin>` bọc `/admin` và `/draw`: không có token thì chuyển tới `/login?next=...`. Login thành công thì lưu `yep.adminToken` và chuyển tới `next` (mặc định `/admin`).
- `/admin` gồm:
  1. Textarea whitelist (mỗi dòng một mã, điền sẵn whitelist hiện tại) + nút "Lưu danh sách". Lỗi 400 → liệt kê "Dòng N: <value>". Thành công → "Đã lưu N mã".
  2. Bảng thống kê: số mã whitelist / đã điểm danh / đã trúng; danh sách whitelist kèm trạng thái (đã điểm danh ✓).
  3. Card QR: URL = `config.publicUrl ?? window.location.origin`, `<QRCodeSVG>` cỡ lớn, nút in (`window.print()` với CSS print chỉ in card QR).
  4. Ba nút reset: "Reset điểm danh", "Reset kết quả quay", "Reset tất cả" — đều qua `window.confirm`.
  5. Link sang `/draw`.

- [ ] **Step 1: Viết test thất bại** (mock `api`):
  - `api.setWhitelist` reject `ApiError(400, {errors:[{line:2,value:'bad code'}]})` → hiện "Dòng 2: bad code".
  - Bấm "Reset kết quả quay", `window.confirm` → true → `api.reset` được gọi với `{checkins:false, winners:true}`; confirm → false thì không gọi.
- [ ] **Step 2:** Chạy → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Chạy → PASS. Thử tay: vào `/admin` → bị chuyển tới `/login` → đăng nhập → dán 5 mã mẫu → thấy QR.
- [ ] **Step 5: Commit** `feat(client): admin login and whitelist management`

---

### Task 7: Logic hiệu ứng thuần (bóng, timeline, vật lý)

**Files:**
- Create: `client/src/draw/balls.js`, `client/src/draw/timeline.js`, `client/src/draw/physics.js`
- Test: `client/src/draw/balls.test.js`, `timeline.test.js`, `physics.test.js`

**Interfaces:**
- Produces:
  - `buildBallSet(code: string): { id: number, char: string }[]` — đủ 37 ký tự `BALL_CHARS` (mỗi ký tự một bóng), cộng thêm bản sao để mỗi ký tự có ít nhất `count(char trong code)` bóng. Id duy nhất.
  - `assignDrops(balls, code, rng = Math.random): number[]` — với mỗi vị trí `i` của `code`, trả id bóng mang `code[i]`; không id nào lặp.
  - `computeTimeline(code: string, rng = Math.random)`: `{ spinMs, dropIntervalMs, drops: { index: number, atMs: number }[], arrangeAtMs, celebrateAtMs, totalMs }` với:
    - `spinMs = 2500`
    - `dropIntervalMs = clamp(round(6000 / n), 250, 1200)` (`n = code.length`)
    - `drops`: các index `0..n-1` xáo bằng Fisher–Yates với `rng`; phần tử thứ k có `atMs = spinMs + k * dropIntervalMs`.
    - `arrangeAtMs = spinMs + n * dropIntervalMs + 600`; `celebrateAtMs = arrangeAtMs + 1500`; `totalMs = celebrateAtMs + 2000`.
  - `createSim(balls, { radius = 1, ballRadius = 0.09 })` và `stepSim(sim, dtSec, spinRadPerSec)` — mô phỏng 3D đơn giản: trọng lực, va chạm với thành cầu (phản xạ + cộng vận tốc tiếp tuyến theo tốc độ quay quanh trục Z), va chạm bóng–bóng O(n²) đàn hồi. `removeBall(sim, id)` khi bóng rơi ra. Mỗi bóng có `{ id, pos: [x,y,z], vel: [x,y,z] }`.

- [ ] **Step 1: Viết test thất bại**:
  - `buildBallSet('nguyen.anhtuan')`: tổng số bóng = 37 + 3 (n: 4 lần) + 1 (a: 2) + 1 (u: 2) = **42**; mọi ký tự trong `BALL_CHARS` đều có mặt.
  - `assignDrops(set, 'nguyen.anhtuan')`: 14 id khác nhau và `set[id].char === code[i]`.
  - `computeTimeline('hm.trang', () => 0.5)`: `dropIntervalMs = 750`; `drops` là hoán vị của `0..7`; `arrangeAtMs = 2500 + 8*750 + 600 = 9100`; `totalMs = 12600`.
  - `computeTimeline('a'.repeat(50)).dropIntervalMs === 250`; `computeTimeline('ab').dropIntervalMs === 1200`.
  - Physics: 42 bóng, `stepSim` 600 lần với `dt = 1/60`, `spin = 6` → mọi bóng có `|pos| <= radius - ballRadius + 1e-6`, không có `NaN`.
- [ ] **Step 2:** Chạy → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Chạy → PASS.
- [ ] **Step 5: Commit** `feat(client): draw effect logic (balls, timeline, physics)`

---

### Task 8: Màn quay số 3D `/draw`

**Files:**
- Create: `client/src/draw/sound.js`, `client/src/draw/LotteryScene.jsx`, `client/src/draw/useDrawSequence.js`, `client/src/pages/DrawPage.jsx`
- Modify: `client/src/App.jsx`
- Test: `client/src/draw/useDrawSequence.test.js`

**Interfaces:**
- Consumes: `buildBallSet`, `assignDrops`, `computeTimeline`, `createSim`/`stepSim`/`removeBall`, `api.draw`, `api.confirm`, `api.adminState`, `CodeList`, `WinnerList`.
- Produces:
  - `useDrawSequence({ draw, confirm, now? })` → `{ phase: 'idle'|'spinning'|'dropping'|'arranging'|'celebrating'|'awaitingConfirm', code: string|null, timeline, droppedCount, start(): Promise<void>, confirmResult(): Promise<void>, resumePending(code): void, error: string|null }`.
    - `start()`: gọi `draw()`; 200 → chạy theo timeline, chuyển phase theo `spinMs/drops/arrangeAtMs/celebrateAtMs/totalMs`, kết thúc ở `awaitingConfirm`. 409 `PENDING_EXISTS` → `resumePending(pending.code)`. 409 `NO_CANDIDATES` → `error = 'Không còn người nào để quay'`, phase `idle`.
    - `resumePending(code)`: vào thẳng `awaitingConfirm` với kết quả đã xếp sẵn, không chạy lại hiệu ứng.
    - `confirmResult()`: gọi `confirm()` → phase `idle`, `code = null`.
  - `sound.js`: `createDrawMusic(): { start(), stop(), fanfare() }` — dùng `/assets/music/draw.mp3` (lặp) và `/assets/music/win.mp3` nếu có (kiểm tra bằng `fetch` HEAD lúc tải trang); không có thì tổng hợp bằng Web Audio (trống dồn khi quay, hợp âm khi thắng). `start()` gọi trong handler click nút Quay để không bị chặn autoplay.
  - `<LotteryScene balls phase code timeline droppedOrder />`: Canvas r3f gồm lồng cầu (các vòng torus mảnh màu vàng kim, trục quay, chân đế navy bóng), bóng trắng bóng có chữ đen (CanvasTexture cache theo ký tự; chữ luôn quay về camera), ống ra ở đáy, máng cong phía trước. Tốc độ quay: idle chậm (0.5 rad/s), `spinning`/`dropping` nhanh (6 rad/s). Ở mỗi mốc drop: `removeBall` khỏi sim, tween bóng từ ống ra xuống **ô kế tiếp trong máng** (thứ tự rơi). Ở `arranging`: tween mọi bóng trong máng về ô đúng theo index trong mã. Ở `celebrating`: camera zoom nhẹ vào máng, `canvas-confetti` bắn, `music.fanfare()`. Máng tự co giãn bề rộng ô theo `n` (tối đa 50).
  - `DrawPage` bố cục 1920×1080 (co giãn theo viewport): trái ~24% "Người tham dự (N)" = `CodeList` của `candidates` (lưới nhiều cột, font tự co cho ~150 mã); giữa là `LotteryScene` + dòng kết quả lớn dưới máng; phải ~20% "Người trúng thưởng" = `WinnerList`; dưới giữa là nút **QUAY SỐ** (khoá khi phase khác `idle` hoặc `candidates` rỗng), ở `awaitingConfirm` thay bằng nút **XÁC NHẬN KẾT QUẢ**. Poll `api.adminState()` mỗi **5000 ms**; khi load, nếu `pending` có thì gọi `resumePending`. Nền: `/assets/bg-draw.jpg` nếu có, không thì gradient radial navy + bokeh CSS; tiêu đề `/assets/title.png` nếu có, không thì chữ vàng.

- [ ] **Step 1: Viết test thất bại** `useDrawSequence.test.js` (fake timers, `renderHook`):
  - `draw` resolve `{pending:{code:'hm.trang'}}` → sau `start()` phase `spinning`; tiến thời gian tới `timeline.totalMs` → phase `awaitingConfirm`, `code === 'hm.trang'`, `droppedCount === 8`.
  - `draw` reject `ApiError(409, {error:'PENDING_EXISTS', pending:{code:'cj.hong'}})` → phase `awaitingConfirm`, `code === 'cj.hong'` ngay, không qua `spinning`.
  - `draw` reject 409 `NO_CANDIDATES` → phase `idle`, `error === 'Không còn người nào để quay'`.
  - `confirmResult()` → `confirm` được gọi đúng 1 lần, phase `idle`.
- [ ] **Step 2:** Chạy → FAIL.
- [ ] **Step 3:** Implement `useDrawSequence.js` → test PASS.
- [ ] **Step 4:** Implement `sound.js`, `LotteryScene.jsx`, `DrawPage.jsx`.
- [ ] **Step 5: Kiểm tra trên trình duyệt** (`npm run dev`, Chrome 1920×1080): whitelist 150 mã giả (gồm `nguyen.anhtuan`, `nd.giang1`, `hm.trang`, `cj.hong`, `dung.pt1` và một mã 50 ký tự), checkin hết bằng script curl. Kiểm:
  - Lồng quay mượt (≈60fps, xem bằng `drei` `<Stats/>` tạm thời).
  - Ký tự rơi theo thứ tự ngẫu nhiên, xếp lại đúng mã.
  - Nhạc chạy và dừng đúng lúc.
  - Điện thoại (`/` trong tab khác) **chưa** thấy người trúng trước khi bấm xác nhận; sau xác nhận ≤ 4s thì thấy.
  - Reload giữa lúc quay → hiện lại đúng mã kèm nút xác nhận.
  - Mã 50 ký tự vừa máng.
  - Hết người → nút khoá kèm thông báo.
- [ ] **Step 6: Commit** `feat(client): 3D lottery draw screen`

---

### Task 9: Build production + README

**Files:**
- Create: `README.md`
- Modify: `package.json` nếu cần

- [ ] **Step 1:** `npm run build && npm start` → mở `http://localhost:3000`, `/admin`, `/draw` đều chạy (server phục vụ `client/dist`, SPA fallback hoạt động khi reload `/draw`).
- [ ] **Step 2:** Mở từ điện thoại cùng wifi `http://<IP-LAN>:3000` → điểm danh được.
- [ ] **Step 3:** Viết `README.md` (tiếng Việt): cài đặt (`npm install`), chạy dev, build/chạy production; biến môi trường `PORT`, `DATA_DIR`, `PUBLIC_URL`, `ADMIN_SECRET`; nơi đặt asset (`client/public/assets/`: `bg-draw.jpg`, `bg-mobile.jpg`, `title.png`, `logo.png`, `music/draw.mp3`, `music/win.mp3`) và cần build lại sau khi thêm; quy trình trong ngày sự kiện (nhập whitelist → in QR → reset dữ liệu chạy thử → quay); ghi chú: chạy **1 process** duy nhất, sao lưu thư mục `data/`.
- [ ] **Step 4:** `npm test` ở root → toàn bộ PASS.
- [ ] **Step 5: Commit** `docs: README and production run`
