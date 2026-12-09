# PROJECT-LINE-OA-GAP React

![React](https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![Node.js](https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![Express.js](https://img.shields.io/badge/Express.js-000000?style=for-the-badge&logo=express&logoColor=white)
![MySQL](https://img.shields.io/badge/MySQL-005C84?style=for-the-badge&logo=mysql&logoColor=white)
![LINE](https://img.shields.io/badge/LINE-00C300?style=for-the-badge&logo=line&logoColor=white)
![MUI](https://img.shields.io/badge/Material%20UI-007FFF?style=for-the-badge&logo=mui&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2CA5E0?style=for-the-badge&logo=docker&logoColor=white)

### Install Project
   - Install Package
      ```
      npm install
      ```
      ```
      npm install leaflet react-leaflet@4
      ```
   - Init env
      ```
      npm run init-env
      ```
      or
      ```
      node InitEnv/setupEnv.js
      ```

   - Install Database
      - สร้าง database เปล่า แล้วตั้งชื่อใน `.env` (`DATABASE_DEV` / `DATABASE_SER`)
      - สร้างตารางและอัปเดตโครงสร้างด้วย migration (รันซ้ำได้ ไฟล์ที่รันแล้วจะข้าม)
        ```
        npm run migrate              # ฐานข้อมูล dev
        npm run migrate -- deploy    # ฐานข้อมูล server
        npm run migrate:status       # ดูว่าไฟล์ไหนรันแล้ว
        ```
      - รายละเอียดการเพิ่ม migration ดูที่ `SQL/migrations/README.md` (ไฟล์ `SQL/archive/main/Structure Database.sql` เก่าและขาดหลายตาราง ไม่ต้องใช้แล้ว)
      - setup user admin
        ```sql
        INSERT INTO `admin` 
         (username , password , phone , address) 
         VALUES ('--username--' , SHA2('--password--', 256) , '--number phone--' , POINT(0000 , 0000))
        ```
        (รหัสผ่านแบบ SHA2 ใช้ login ได้ และระบบจะแปลงเป็น bcrypt ให้อัตโนมัติเมื่อ login ครั้งแรก)

### Build Project

   - After install packages and .env
      ```
      npm run build
      ```
   
### Start Server

   - Development
      - start ngrok (หากจะทดสอบ line liff)
         ```
         npm run server-ngrok
         ```
      - start API
         ```
         npm run server-dev
         ```
      - start server react admin , doctor , farmer
        - admin
          ```
          npm run server-admin
          ```
        - doctor
          ```
          npm run server-doctor
          ```
        - farmer
          ```
          npm run server-farmer
          ```

   - Development test after build
      - start API
         ```
         npm run server-dev-router
         ```

   - Product pm2
      - start
         ```
         npm run server 'username-db' 'password-db'
         ```
      - restart
         ```
         npm run server-restart
         ```
      - stop
         ```
         npm run server-stop
         ```
   
   - Product Foreground
      ```
      npm run server-node 'username-db' 'password-db'
      ```

   > ⚠️ **ระบบที่ผู้ใช้จริงใช้ต้องรันด้วย `npm run server` หรือ `npm run server-node` (โหมด `deploy`) เท่านั้น**
   > `npm run server-dev` เป็นโหมด dev ที่ยอมรับ LINE uid ที่ไม่ได้ยืนยัน ใครรู้ uid ของเกษตรกร/หมอจะเข้าระบบเป็นคนนั้นได้

### Deployment
   - Build frontend
     - setup env
         ```powershell
         set REACT_APP_API_PROD="<--Public url server API-->"
         ```

     - uat
         ```powershell
         deploy/build-client/uat.bat
         ```

     - production
         ```powershell
         deploy/build-client/production.bat
         ```

   - Start services server
      - setup env create file docker.env
         ```
         USER_DB_DEV=""
         PASS_DB_DEV=""

         USER_DB_PROD=""
         PASS_DB_PROD=""

         PORT_REVERSE_PROXY=""
         ```

      - uat
         ```
         docker compose --env-file ./docker.env -f deploy/docker-compose-uat.yaml up -d
         ```

      - production
         ```
         docker compose --env-file ./docker.env -f deploy/docker-compose-production.yaml up -d
         ```

      - reverse proxy
         ```
         docker compose -f deploy/docker-compose-reverse-proxy.yaml up -d
         ```

      - service start
         ```
         http://localhost:3010 or "REACT_APP_API_PROD"
         ```
         - path uat
            ```
            /uat
            ```
         - path production
            ```
            /
            ```

   - Update UAT
      ```powershell
         deploy/build-client/uat.bat
      ```
      ```
         docker restart <--container name uat-->
      ```

   - อัปเดตเวอร์ชันบนเครื่อง production (ทำตามลำดับ)
      1. **สำรองฐานข้อมูลก่อน** (รหัสผ่านที่ถูกแปลงเป็น bcrypt แล้ว ย้อนกลับไปใช้โค้ดเก่าไม่ได้ ถ้าจะย้อนต้องย้อนฐานข้อมูลด้วย)
      2. `git pull`
      3. `npm install` (มีแพ็กเกจใหม่ เช่น `bcryptjs`, `mqtt` ถ้าไม่ติดตั้ง backend จะเปิดไม่ขึ้น: `Cannot find module`)
      4. `npm run migrate` (ปรับโครงสร้างฐานข้อมูล ดูสถานะด้วย `npm run migrate:status`)
      5. build frontend ใหม่ ถ้ามีการแก้หน้าเว็บ แล้ว `npm run server-restart`
      6. เช็ก `/api/heartbeat` และ `/api/heartbeat/mqtt` ว่าตอบ `200`

   - ย้ายการรับข้อมูลเซนเซอร์จาก Python มาที่ backend (ทำครั้งเดียว)
      1. ใส่ `MQTT_ENABLED=true` ใน `.env` ของ production (UAT ไม่ต้องใส่)
      2. **ปิด `server/mqtt/mqtt_to_api.py`** ไม่งั้นข้อมูลเข้าซ้ำ 2 แถว
      3. รีสตาร์ท backend แล้วดู log ว่ามี `✅ MQTT connected` และมีข้อมูลใหม่ในตาราง `weather_greenhouse` / `weather_station`

### Tool and Technical
   - Fontend
      - React library
      - Google maps API
      - Scss
   - Backend
      - Expressjs
      - Web-socket
      - Bot-line-SDK
      - SQL
   - Tool 
      - LINE Bot Designer

   - Database 
     - utf8mb4_0900_ai_ci
       - utf8mb4 คือ รองรับ Unicode(UTF-8) พร้อมกับสัญลักษณ์ที่มีขนาด 4 byte
       - 0900 คือ เวอร์ชั่นที่รองรับอักขระได้ซับซ้อนมากขึ้น รวมถึง ภาษาไทย
       - ai (Accent-insensitive) คือ เปรียบเทียบแบบไม่สนใจเครื่องหมายอักขระ
       - ci (Case-insensitive) คือ เปรียบเทียบแบบไม่สนใจตัวอักษร พิมพ์เล็ก - พิมพ์ใหญ่

---

### Environment Variables (`.env`)
**ตั้งค่าครั้งแรก:** กดปุ่ม copy มุมขวาบนของกล่องด้านล่าง (บน GitHub) แล้ววางเป็นไฟล์ `.env` ที่ root ของโปรเจกต์ จากนั้นแก้ค่าใน `<...>` เป็นค่าจริง

<details>
<summary><b>เทมเพลต .env (กดเพื่อเปิด)</b></summary>

```env
# =====================================================================
#  ตัวอย่างไฟล์ .env ของ GAPV4
#  วิธีใช้: วางเนื้อหานี้เป็นไฟล์ .env ที่ root ของโปรเจกต์ แล้วแก้ค่าในเครื่องหมาย <...> ให้เป็นค่าจริง
#  ห้าม commit ไฟล์ .env (มีรหัสผ่านและ token จริง)
#  คำอธิบายเต็มของแต่ละตัวแปรอยู่ใน README.md หัวข้อ "Environment Variables"
#  [บังคับ] = ต้องตั้ง   [ไม่บังคับ] = เว้นว่างได้ ระบบใช้ค่าเริ่มต้น
# =====================================================================


# ---------------------------------------------------------------------
#  โหมดการรัน
# ---------------------------------------------------------------------
# [บังคับ] ชื่อโหมด production ต้องตรงกับ argument ใน "npm run server" (-- deploy)
BUILD=deploy


# ---------------------------------------------------------------------
#  ฐานข้อมูล (MySQL / MariaDB)
# ---------------------------------------------------------------------
# [บังคับ] host ของฐานข้อมูล
HOST_DB=localhost
# [ไม่บังคับ] port ของฐานข้อมูล (ค่าเริ่มต้น 3306) ชื่อตัวแปรคือ PORT ไม่ใช่ port ของเว็บ
# PORT=3306

# ฐานข้อมูลตอนรันโหมด dev (npm run server-dev)
DATABASE_DEV=<ชื่อฐานข้อมูล dev>
USER_DBDEV=<user ฐานข้อมูล dev>
PASSWORD_DBDEV=<รหัสผ่านฐานข้อมูล dev>

# ฐานข้อมูลตอนรันโหมด deploy (npm run server / server-node)
# ใส่ user/รหัสผ่านตรงนี้ หรือส่งตอนสั่งรัน: npm run server <user> <password>
DATABASE_SER=<ชื่อฐานข้อมูล production>
USER_DB=<user ฐานข้อมูล production>
PASSWORD_DB=<รหัสผ่านฐานข้อมูล production>


# ---------------------------------------------------------------------
#  Session และความปลอดภัย
# ---------------------------------------------------------------------
# [บังคับ] ค่าสุ่มยาวอย่างน้อย 32 ตัว dev กับ production ต้องใช้คนละค่า สร้างด้วย:
#   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
# เปลี่ยนค่าแล้ว ผู้ใช้ทุกคนต้อง login ใหม่ และรูปในข้อความ LINE เก่าจะเปิดไม่ได้
KEY_SESSION=<ค่าสุ่ม 64 ตัว>
# [บังคับ] ชื่อ cookie ที่เก็บ session
cookie=gap_session
# [ไม่บังคับ] ชั่วโมงที่ session อยู่ได้เมื่อไม่ใช้งาน (ค่าเริ่มต้น 168 = 7 วัน)
SESSION_TTL_HOURS=
# [ไม่บังคับ] key เซ็นลิงก์รูปที่ส่งใน LINE (ว่าง = ใช้ KEY_SESSION)
IMAGE_URL_SECRET=
# [ไม่บังคับ] key ให้ระบบภายในเรียก API (ส่งใน header x-internal-api-key)
#   ว่าง = รับเฉพาะ request จากเครื่องเดียวกัน
INTERNAL_API_KEY=

# จำกัดการเดารหัสผ่านหน้า login [ไม่บังคับ ทั้ง 3 ตัว]
# ผิดได้กี่ครั้งต่อ IP (ค่าเริ่มต้น 5)
LOGIN_LIMIT_PER_IP=
# ผิดได้กี่ครั้งต่อบัญชี จากทุก IP รวมกัน (ค่าเริ่มต้น 10)
LOGIN_LIMIT_PER_USER=
# ช่วงเวลาที่นับ และระยะเวลาที่บล็อก เป็นนาที (ค่าเริ่มต้น 15)
LOGIN_LIMIT_WINDOW_MINUTES=


# ---------------------------------------------------------------------
#  URL และ port ของระบบ
# ---------------------------------------------------------------------
# [บังคับ] URL สาธารณะของ backend (ใช้สร้างลิงก์ในข้อความ LINE) ไม่ต้องมี / ท้าย
URL_SERVER=https://api.gapv4.online
# [ไม่บังคับ] URL หน้าเว็บหมอ ใช้ในลิงก์แจ้งเตือนหมอ (ว่าง = https://doctor.gapv4.online)
URL_DOCTOR=https://doctor.gapv4.online

# port ของ backend (Express)
REACT_APP_API_PORT=3001
# port ของหน้าเว็บตอนรันแบบ dev (npm run server-admin / doctor / farmer)
ADMIN_PORT=3002
DOCTOR_PORT=3003
FARMER_PORT=3004
# host ของ dev server หน้าเว็บ
HOST=localhost

# domain ที่อนุญาตให้เรียก API (CORS) ไม่ต้องมี https://
REACT_APP_API_LOCAL=api.gapv4.online
REACT_APP_API_PUBLIC=api.gapv4.online

# URL ของ API ที่หน้าเว็บเรียก (ถูกฝังลงหน้าเว็บตอน build) ใส่แค่บรรทัดละตัว ห้ามซ้ำ
# ตอนรันแบบ dev
REACT_APP_API_DEV=http://localhost:3001
# ตอน build production
REACT_APP_API_PROD=https://api.gapv4.online

# [บังคับ] Google Maps API key
REACT_APP_KEY_MAP=<Google Maps API key>

# ตอน build production ควรเป็น false ไม่งั้นใครก็อ่านโค้ด React ต้นฉบับได้
GENERATE_SOURCEMAP=false


# ---------------------------------------------------------------------
#  LINE Official Account (Messaging API)
# ---------------------------------------------------------------------
# [บังคับ] จาก LINE Developers > channel ของ Messaging API
channelAccessToken=<Channel access token>
channelSecret=<Channel secret>

# Rich menu ID
# ตอนเริ่มต้น (ยังไม่สมัคร)
RICH_SIGN=<richmenu-xxxxxxxx>
# หลังเกษตรกรสมัครสำเร็จ / มีบัญชีแล้ว
RICH_HOUSE=<richmenu-xxxxxxxx>

# [ไม่บังคับ] LINE userId ของผู้ดูแลที่จะได้รับข้อความ error (ว่าง = เขียนลง log อย่างเดียว)
ADMIN_REPORT_UID=


# ---------------------------------------------------------------------
#  LINE LIFF ID (จาก LINE Developers > LINE Login channel > LIFF)
#  Endpoint URL ของ LIFF แต่ละตัวต้องตั้งให้ตรงกับหน้าที่เขียนไว้
# ---------------------------------------------------------------------
# สมัครเกษตรกร        endpoint: <โดเมน>/farmer/signup
REACT_APP_LINE_SIGNUP=<LIFF ID>
# โรงเรือน             endpoint: <โดเมน>/farmer/house
REACT_APP_LINE_HOUSE=<LIFF ID>
# รายการโรงเรือน       endpoint: <โดเมน>/farmer/houses
REACT_APP_LINE_HOUSELIST=<LIFF ID>
# แบบบันทึก            endpoint: <โดเมน>/farmer/form
REACT_APP_LINE_FORM=<LIFF ID>
# ใบ GAP               endpoint: <โดเมน>/farmer/gap
REACT_APP_LINE_GAP=<LIFF ID>
# สถานีตรวจอากาศ        endpoint: <โดเมน>/farmer/weather-station
REACT_APP_WEATHER_STATION=<LIFF ID>
# หมอผูกบัญชี LINE      endpoint: <โดเมน>/doctor
REACT_APP_LIFF_DOCTOR=<LIFF ID>
# [ไม่บังคับ] หน้าการแจ้งเตือนเกษตรกร (ว่าง = ใช้ REACT_APP_LINE_HOUSELIST)
REACT_APP_LINE_NOTIFICATIONS=

# [ไม่บังคับ] LINE Login channel ID เพิ่มเติมที่ยอมรับ access token (คั่นด้วย ,)
#   ปกติไม่ต้องตั้ง ระบบอ่านจากเลขหน้า LIFF ID ข้างบนให้เอง
LINE_LOGIN_CHANNEL_ID=
# [ไม่บังคับ] true = ยอมรับ LINE uid ที่ไม่ได้ยืนยันในโหมด deploy
#   ใช้ชั่วคราวเท่านั้น ถ้าเปิดไว้ ใครก็ปลอมเป็นผู้ใช้คนอื่นได้
ALLOW_UNVERIFIED_LIFF=


# ---------------------------------------------------------------------
#  เซนเซอร์ IoT (The Things Network)
# ---------------------------------------------------------------------
# สั่งปั๊มน้ำผ่าน TTN API: ปั๊ม mae-tho-pump, kae-noi-pump, nong-khiew-pump
TTN_API_KEY=<TTN API key>
TTN_APP_ID=<TTN application ID>
TTN_ENDPOINT=<TTN endpoint URL>
# ปั๊ม rmutt-pump-gap (อยู่ TTN application อีกตัว) ว่าง = สั่งปั๊มนี้ไม่ได้
TTN2_API_KEY=
TTN2_APP_ID=
TTN2_ENDPOINT=

# รับค่าเซนเซอร์ผ่าน MQTT
# true = backend รับข้อมูลเอง (เปิดแค่ production ตัวเดียว และต้องปิด mqtt_to_api.py)
MQTT_ENABLED=false
TTN_SENSOR_BROKER=<เช่น au1.cloud.thethings.network>
TTN_SENSOR_USERNAME=<TTN application ID@ttn>
TTN_SENSOR_PASSWORD=<TTN API key>
TTN_SENSOR_TOPIC=<เช่น v3/app-id@ttn/devices/+/up>
# [ไม่บังคับ] port ของ MQTT broker (ค่าเริ่มต้น 1883)
TTN_SENSOR_PORT=
# [ไม่บังคับ] ไม่มีข้อมูลเข้าเกินกี่นาที ให้ /api/heartbeat/mqtt ตอบ 503 (ค่าเริ่มต้น 30)
MQTT_STALE_MINUTES=


# ---------------------------------------------------------------------
#  การแจ้งเตือนและเครื่องมืออื่น
# ---------------------------------------------------------------------
# [ไม่บังคับ] Discord webhook สำหรับ sysmonitor/heartbeat.js
WEBHOOK_NOTIFIER=

# [ไม่บังคับ] ngrok (ใช้กับ npm run server-ngrok ตอนทดสอบ LIFF บนเครื่อง)
# ถ้าใส่ NGROK_URL ไว้ backend จะเปิด ngrok เองตอนเริ่ม ระบบที่ใช้ Cloudflare Tunnel ให้เว้นว่าง
NGROK_URL=
NGROK_AUTHTOKEN=

# [ไม่บังคับ] LINE uid ของเกษตรกรสำหรับทดสอบตอนรัน dev บนเครื่อง โดยไม่ต้องเปิดผ่านแอป LINE
#   ใช้ได้เฉพาะโหมด dev โหมด deploy ไม่ยอมรับ
REACT_APP_UID_USER_TEST=
```

</details>

หรือรัน `npm run init-env` ระบบจะถามค่าทีละตัวแล้วเขียน `.env` ให้ (ใช้ค่าตั้งต้นจาก `InitEnv/jsonEnv.example.json`)

เมื่อเพิ่มตัวแปรใหม่ในโค้ด ให้แก้ **ทั้ง 3 ที่** ให้ตรงกัน: กล่องด้านบนนี้, `InitEnv/jsonEnv.example.json` และรายการคำอธิบายด้านล่าง (ห้ามใส่ค่าจริง)

เอกสารส่วนนี้อธิบายถึงตัวแปร Environment Variables ในไฟล์ `.env` ที่จำเป็นสำหรับการรันระบบ

#### การตั้งค่า Database (Database Configuration)
* **`DATABASE_DEV`** : ชื่อฐานข้อมูลสำหรับ Development (ค่าเริ่มต้น: `gap_dev1163`)
* **`USER_DBDEV`** : Username สำหรับ Development Database
* **`PASSWORD_DBDEV`** : Password สำหรับ Development Database
* **`DATABASE_SER`** : ชื่อฐานข้อมูลสำหรับ Production/Server
* **`USER_DB`** : Username สำหรับ Production Database
* **`PASSWORD_DB`** : Password สำหรับ Production Database
* **`HOST_DB`** : IP หรือ Hostname ของฐานข้อมูล (เช่น `localhost`)

#### การตั้งค่า LINE Official Account (LINE Messaging API)
* **`channelAccessToken`** : Token สำหรับเชื่อมต่อ LINE Messaging API (เอามาจากหน้า LINE Developers)
* **`channelSecret`** : Secret Key ประจำ Channel ของ LINE

#### การตั้งค่า LINE Rich Menu
* **`RICH_SIGN`** : ID ของ Rich Menu ที่ใช้แสดง **ตอนเริ่มต้น** (ก่อนสมัคร หรือยังไม่มีบัญชี)
* **`RICH_HOUSE`** : ID ของ Rich Menu ที่ใช้แสดง **ตอน farmer สมัครสำเร็จแล้ว หรือมีบัญชีอยู่แล้ว**

#### การตั้งค่า LINE LIFF IDs
* **`REACT_APP_LINE_SIGNUP`** : ID ของ LIFF สำหรับหน้า **สมัครสมาชิกเกษตรกร** (Endpoint: `/farmer/signup`)
* **`REACT_APP_LINE_HOUSE`** : ID ของ LIFF สำหรับหน้า **ข้อมูลโรงเรือนเดี่ยว** (Endpoint: `/farmer/house`)
* **`REACT_APP_LINE_HOUSELIST`** : ID ของ LIFF สำหรับหน้า **รายการโรงเรือนทั้งหมด** (Endpoint: `/farmer/houses`)
* **`REACT_APP_LINE_FORM`** : ID ของ LIFF สำหรับหน้า **แบบฟอร์มบันทึกข้อมูล GAP** (Endpoint: `/farmer/form`)
* **`REACT_APP_LINE_GAP`** : ID ของ LIFF สำหรับหน้า **ดูใบ GAP** (Endpoint: `/farmer/gap`)
* **`REACT_APP_LIFF_DOCTOR`** : ID ของ LIFF สำหรับหน้า **เชื่อมต่อ LINE OA ของหมอพืช** (Endpoint: `/doctor`)
* **`REACT_APP_WEATHER_STATION`** : ID ของ LIFF สำหรับหน้า **ดูสถานีตรวจวัดสภาพอากาศ** (Endpoint: `/farmer/weather-station`)
* **`LINE_LOGIN_CHANNEL_ID`** (ไม่บังคับ) : Channel ID ของ LINE Login ที่ผูก LIFF ไว้ ใช้ตรวจ LIFF access token ถ้าไม่ใส่ระบบจะดึงจากเลขหน้า LIFF ID อัตโนมัติ
* **`ALLOW_UNVERIFIED_LIFF`** (ไม่บังคับ) : ตั้งเป็น `true` เพื่อยอมรับ LINE uid ที่ไม่ได้ยืนยันในโหมด deploy ชั่วคราวเท่านั้น (ค่าปกติ: ปิด) ในโหมด dev ระบบยอมรับ `REACT_APP_UID_USER_TEST` อยู่แล้ว

#### การตั้งค่า Server & Ports (Application Config)
* **`BUILD`** : กำหนด Environment Mode เช่น `deploy`
* **`KEY_SESSION`** : Secret Key สำหรับเซ็น cookie session, session credential, token กัน CSRF และลิงก์รูป (ถ้าไม่ได้ตั้ง `IMAGE_URL_SECRET`) **ต้องเป็นค่าสุ่มยาวอย่างน้อย 32 ตัว** (โหมด deploy จะขึ้น warning ถ้าสั้นกว่านี้) และ dev กับ production ต้องใช้คนละค่า
  * สร้างค่าใหม่: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
  * เปลี่ยนค่าแล้ว: ผู้ใช้ทุกคนต้อง login ใหม่ 1 ครั้ง และรูปในข้อความ LINE ที่ส่งไปก่อนหน้าจะเปิดไม่ได้ ไม่มีข้อมูลในฐานข้อมูลเสียหาย
* **`IMAGE_URL_SECRET`** (ไม่บังคับ) : key สำหรับเซ็นลิงก์รูปเกษตรกร/โรงเรือนที่ส่งใน LINE (ไม่ตั้งจะใช้ `KEY_SESSION`) เปลี่ยนค่าแล้วรูปในข้อความ LINE เก่าจะเปิดไม่ได้
* **`SESSION_TTL_HOURS`** (ไม่บังคับ) : จำนวนชั่วโมงที่ session อยู่ได้เมื่อไม่มีการใช้งาน (ค่าเริ่มต้น 168 = 7 วัน) session เก็บในตาราง `sessions` ของฐานข้อมูล
* **`cookie`** : ชื่อ Cookie ที่ใช้เก็บ Session
* **`pathCertFile`** / **`pathKeyFile`** : Path ของไฟล์ SSL Certificate สำหรับเปิด HTTPS (ถ้ามี)
* **`URL_SERVER`** : Base URL ของระบบ (เช่น `https://api.gapv4.online`)
* **`REACT_APP_API_LOCAL`** : Domain หรือ IP ของ API แบบ Local
* **`REACT_APP_API_PUBLIC`** : Domain หรือ IP ที่อนุญาตให้เข้าใช้งาน API (Public)
* **`REACT_APP_API_DEV`** : URL ชี้ไปหา API สำหรับ Development 
* **`REACT_APP_API_PROD`** : URL ชี้ไปหา API สำหรับ Production
* **`REACT_APP_API_PORT`** : Port หลักที่ API (Server หลัก) รันอยู่ (เช่น `3001`)
* **`ADMIN_PORT`** : Port สำหรับฝั่ง Admin (หน้าเว็บแอดมิน)
* **`DOCTOR_PORT`** : Port สำหรับฝั่ง Doctor (หน้าเว็บหมอพืช)
* **`FARMER_PORT`** : Port สำหรับฝั่ง Farmer (หน้าเว็บเกษตรกร)
* **`REACT_APP_KEY_MAP`** : API Key สำหรับใช้งานแผนที่ (Google Maps API)

#### การตั้งค่า The Things Network (TTN) - เซ็นเซอร์ IoT
* **`TTN_API_KEY`** : API Key สำหรับเชื่อมต่อดึงข้อมูลจาก TTN
* **`TTN_APP_ID`** : Application ID บนแพลตฟอร์ม TTN
* **`TTN_ENDPOINT`** : URL Endpoint ของระบบ TTN
* **`TTN2_API_KEY`**, **`TTN2_APP_ID`**, **`TTN2_ENDPOINT`** : เหมือน 3 ตัวบน แต่ใช้กับปั๊ม `rmutt-pump-gap` ที่อยู่อีก TTN application (ปั๊มอื่นใช้ `TTN_*`)
* **`TTN_SENSOR_BROKER`** : MQTT Broker Address ของ TTN
* **`TTN_SENSOR_USERNAME`** : Username ในการต่อ MQTT ของ TTN
* **`TTN_SENSOR_PASSWORD`** : Password (หรือ API Key) สำหรับต่อ MQTT ของ TTN
* **`TTN_SENSOR_TOPIC`** : Topic MQTT ที่ใช้ Subscribe อ่านค่าเซ็นเซอร์ที่ส่งเข้ามา (Uplink)
* **`TTN_SENSOR_PORT`** : Port ของ MQTT Broker (ไม่บังคับ ค่าเริ่มต้น `1883`)
* **`MQTT_ENABLED`** : `true` = ให้เว็บรับข้อมูลเซนเซอร์จาก TTN เอง (`server/mqtt/mqttBridge.js`) แทนสคริปต์ Python เปิดแค่ production ตัวเดียว ไม่งั้นข้อมูลจะเข้าหลายฐานข้อมูล
* **`MQTT_STALE_MINUTES`** : ถ้าไม่มีข้อมูลเซนเซอร์เข้า API สำเร็จนานเกินกี่นาที ให้ `/api/heartbeat/mqtt` ถือว่ามีปัญหา (ค่าเริ่มต้น `30`)

#### Heartbeat (สำหรับ UptimeRobot)
ตอบ `200` = ปกติ, `503` = มีปัญหา
* `/api/heartbeat` : API และฐานข้อมูล (`SELECT 1`)
* `/api/heartbeat/mqtt` : ต่อ TTN อยู่ และมีข้อมูลเข้าภายใน `MQTT_STALE_MINUTES` (`status` = `ok` / `stale` / `disconnected` / `disabled`)
* `/admin`, `/doctor`, `/farmer/signup` : หน้าเว็บแต่ละส่วน

#### การป้องกันการเดารหัสผ่าน (Login Rate Limit)
ใช้กับ `/api/admin/auth`, `/api/doctor/auth` และ `/api/doctor/savePersonal` (`server/middleware/loginRateLimit.js`)
* นับเฉพาะครั้งที่ใส่รหัสผ่านผิด ผู้ที่ login อยู่แล้ว (มี session) ไม่ถูกนับ
* ผิดเกินกำหนดจะได้ `429` ข้อความ `too_many_attempts` หน้า login จะแจ้งให้รอ 15 นาที
* ใส่รหัสถูกจะล้างตัวนับของบัญชีนั้น ตัวนับเก็บในหน่วยความจำ รีสตาร์ท backend แล้วนับใหม่
* IP อ่านจาก header `cf-connecting-ip` ของ Cloudflare Tunnel
* **`LOGIN_LIMIT_PER_IP`** (ไม่บังคับ) : ผิดได้กี่ครั้งต่อ IP (ค่าเริ่มต้น `5`)
* **`LOGIN_LIMIT_PER_USER`** (ไม่บังคับ) : ผิดได้กี่ครั้งต่อบัญชี จากทุก IP รวมกัน (ค่าเริ่มต้น `10`)
* **`LOGIN_LIMIT_WINDOW_MINUTES`** (ไม่บังคับ) : ช่วงเวลาที่นับ และระยะเวลาบล็อก (ค่าเริ่มต้น `15`)

#### การป้องกัน API ภายใน
* **`INTERNAL_API_KEY`** (ไม่บังคับ) : key สำหรับ API ที่ระบบภายในเรียก (`/api/sensor/weather-*` แบบ POST, `/api/add/device`, `/api/delete/device`, `/api/line/notify/*`) ส่งมาใน header `x-internal-api-key` ถ้าไม่ได้ส่ง key ระบบจะยอมรับเฉพาะ request ที่มาจากเครื่องเดียวกัน (localhost) และไม่ผ่าน proxy หรือ ngrok

#### การตั้งค่า Ngrok
* **`NGROK_URL`** : URL ชั่วคราวที่ได้จาก Ngrok
* **`NGROK_AUTHTOKEN`** : Auth Token ประจำบัญชี Ngrok

#### การรายงาน error ให้ผู้ดูแล
* **`ADMIN_REPORT_UID`** (ไม่บังคับ) : LINE userId ของผู้ดูแลที่จะได้รับข้อความ error จากระบบ ถ้าไม่ตั้งค่า ระบบจะบันทึก error ลง log อย่างเดียว

#### การตั้งค่า Discord Webhook (แจ้งเตือน)
* **`WEBHOOK_NOTIFIER`** : URL ของ Discord Webhook สำหรับส่งข้อความแจ้งเตือน Error หรือสถานะต่างๆ
* **`CHANNEL_ID`** : ID ของช่องแชทใน Discord

#### ระบบ Testing & Debugging
* **`REACT_APP_UID_USER_TEST`** : ใส่ LINE UID ของเกษตรกร เพื่อจำลองการล็อกอิน (ใช้ทดสอบตอน Dev แบบรันบน Local โดยไม่ต้องเปิดผ่านไลน์)
* **`GENERATE_SOURCEMAP`** : ถ้าตั้งเป็น `false` จะไม่สร้างไฟล์ sourcemap ตอน build React **ควรตั้ง `false` ตอน build production** ไม่งั้นใครก็เปิดดูโค้ด React ต้นฉบับได้จาก DevTools

### บันทึกการใช้งาน (Activity log)
บันทึกการเปิดหน้าและการคลิกของ user ทั้ง 3 เว็บ (admin, หมอ, เกษตรกร) ให้ admin ย้อนดูได้เป็นรายคน (รายละเอียดการออกแบบ: `docs/superpowers/specs/2026-12-08-activity-log-design.md`)
* **ดูได้ที่ :** หน้ารายงานการเข้าใช้งานของ admin > เลือก user > ไทม์ไลน์ (`POST /api/admin/activity/get`)
* **การเก็บ :** หน้าเว็บส่งเป็นชุดมาที่ `POST /api/activity` (ต้องมี session login) ถ้าส่งไม่สำเร็จ แอปยังทำงานต่อปกติ
* **ข้อมูลส่วนตัว :** ไม่เก็บค่าที่พิมพ์ในช่องกรอก รหัสผ่าน ชื่อ หรือเบอร์โทร เก็บแค่ path (ตัวเลขแทนด้วย `:id`) และชื่อปุ่ม
* **อายุข้อมูล :** เก็บ 90 วัน cron ลบข้อมูลเก่าทุกคืน (`server/core/corn.js`)
* **ฐานข้อมูล :** ตาราง `activity_log` และ `activity_action` สร้างด้วย migration `SQL/migrations/004_activity_log.sql` (`npm run migrate`)
  ถอยกลับด้วย `SQL/rollback/004_activity_log.down.sql` (ไฟล์ถอยกลับห้ามอยู่ใน `SQL/migrations` ไม่งั้นจะถูกรันเป็น migration)
* **ทดสอบ :** `node --test test/activity/client.test.js test/activity/route.test.js test/activity/server.test.js`

### ความปลอดภัย (Security)
#### การ login
* **แอดมิน / หมอ (username + password)** : รหัสผ่านเก็บเป็น bcrypt (`bcryptjs`, `server/core/accountAuth.js`) รหัสผ่านเก่าแบบ SHA-256 ยัง login ได้และจะถูกแปลงเป็น bcrypt อัตโนมัติเมื่อ login สำเร็จ ห้ามเปลี่ยนกลับเป็น SHA-256
* **session** : เก็บในตาราง `sessions` ของฐานข้อมูล cookie เป็น `httpOnly` + `secure` เปลี่ยน session ID ทุกครั้งที่ login (กัน session fixation) และ session ไม่เก็บรหัสผ่านจริง เปลี่ยนรหัสผ่านแล้ว session เก่าจะหลุด
* **LINE (LIFF)** : backend ยืนยันตัวตนด้วย LIFF access token เสมอ (`server/core/lineAuth.js`) ถาม LINE ว่า token เป็นของใคร และต้องมาจาก LIFF ของระบบเท่านั้น ไม่เชื่อ uid ที่หน้าเว็บส่งมา
  * uid ที่ไม่ได้ยืนยันใช้ได้เฉพาะโหมด dev หรือเมื่อตั้ง `ALLOW_UNVERIFIED_LIFF=true` ชั่วคราว
  * หมอ login อัตโนมัติผ่าน LINE (`/api/doctor/line/login`) รับเฉพาะ access token ไม่รับ uid เปล่าแม้ในโหมด dev
* **การเดารหัสผ่าน** : ดูหัวข้อ Login Rate Limit ด้านบน

#### ข้อห้าม
* ห้าม commit `.env`, `docker.env`, ไฟล์ dump ฐานข้อมูล (`*.sql` ที่มีข้อมูลผู้ใช้) และโฟลเดอร์ `backups/`
* repo ควรตั้งเป็น private

#### ยังไม่ได้ทำ
* CSRF: token ปัจจุบันสร้างจาก User-Agent และ cookie เป็น `sameSite: none` ยังกันการส่งคำสั่งข้ามเว็บไม่ได้จริง
* `helmet` ติดตั้งไว้แต่ยังไม่ได้เปิดใช้
* ยังไม่มีนโยบายความยาว/ความซับซ้อนของรหัสผ่าน
