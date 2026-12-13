# ปัญหาที่อาจพบเมื่อ Deploy บน Docker และวิธีแก้ไข

## อาการ: เปิดหน้าเว็บผ่าน `npm` (Dev) ได้ แต่พอ Deploy ขึ้น Docker แล้วเจอหน้า 404

### สาเหตุ
- **ตอนรันผ่าน `npm`** (เช่น `npm run server-farmer`, `npm run server-doctor`, `npm run server-admin`) ระบบใช้ `webpack-dev-server` ซึ่งเปิด `historyApiFallback` ไว้ใน `config/webpackDevServer.config.js` ทำให้ทุก URL ถูกส่งต่อให้ React Router จัดการอัตโนมัติ
- **ตอนรันบน Docker** (`node server/server.js deploy` ตาม `deploy/Dockerfile`) ระบบจะเสิร์ฟไฟล์ build แบบ static (`build/admin`, `build/doctor`, `build/farmer`) ผ่าน Express ใน `server/configExpress.js` และใช้ `server/routerApi.js` เพื่อกำหนดว่า URL ไหนต้องส่ง `index.html` ของแต่ละแอป
- หากมีการเพิ่มหน้าใหม่ใน React Router (`app/src/web/farmer/router.jsx`, `app/src/web/admin/src/Admin.js`, `app/src/web/doctor/src/Doctor.js`) แต่**ไม่ได้เพิ่ม route ใน `server/routerApi.js`** เมื่อเปิด URL นั้นตรง ๆ หรือกด Refresh บน Docker จะหลุดไปที่ catch-all `app.get("*", ...)` ใน `server/configExpress.js` และแสดงหน้า `index404.html` แทน

---

### วิธีแก้ไข

#### วิธีที่ 1: เพิ่ม URL ใน `server/routerApi.js` (แนะนำเมื่อต้องการคุมเฉพาะ route ที่มีจริง)
เปิดไฟล์ `server/routerApi.js` แล้วเพิ่ม `app.get(...)` ให้ตรงกับ path ที่เพิ่มใน React Router โดยส่ง `index.html` ของแอปนั้น ๆ:

```js
// ตัวอย่างฝั่ง Farmer
app.get('/farmer/gap', (req, res) => {
    res.sendFile(__dirname.replace('\server', '/build/farmer/index.html'));
});

// ตัวอย่างฝั่ง Admin
app.get('/admin/schedules', (req, res) => {
    res.sendFile(__dirname.replace('\server', '/build/admin/index.html'));
});

// ตัวอย่างฝั่ง Doctor
app.get('/doctor/schedules', (req, res) => {
    res.sendFile(__dirname.replace('\server', '/build/doctor/index.html'));
});
```

#### วิธีที่ 2: ใช้ Wildcard Fallback (แก้ครั้งเดียว ไม่ต้องคอยเพิ่มเมื่อมีหน้าใหม่)
ใน `server/configExpress.js` มีการเรียก `express.static('build/...')` ก่อน `router(app)` และ API ทั้งหมดใช้ prefix `/api/...` จึงสามารถใช้ wildcard ใน `server/routerApi.js` ได้:

```js
app.get(['/admin', '/admin/*'], (req, res) => {
    res.sendFile(__dirname.replace('\server', '/build/admin/index.html'));
});

app.get(['/doctor', '/doctor/*'], (req, res) => {
    res.sendFile(__dirname.replace('\server', '/build/doctor/index.html'));
});

app.get(['/farmer', '/farmer/*'], (req, res) => {
    res.sendFile(__dirname.replace('\server', '/build/farmer/index.html'));
});
```

> **หมายเหตุ:** หากใช้วิธีที่ 2 URL ที่พิมพ์ผิดภายใต้ `/admin/*`, `/doctor/*`, `/farmer/*` จะถูกส่งเข้า React app แทนหน้า `index404.html`

---

### ขั้นตอนหลังแก้ไข
ทุกครั้งที่แก้ `server/routerApi.js` หรือโค้ดฝั่ง React ต้อง **rebuild และ redeploy Docker image ใหม่** เพื่อให้ container ได้รับไฟล์ล่าสุด (ดูคำสั่งใน `deploy/deploy.sh` หรือ `deploy/docker-compose.yaml`)
