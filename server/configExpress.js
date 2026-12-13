const { getMqttStatus } = require('./mqtt/mqttBridge');
const router = require('./routerApi');

const dbpackage = require('./dbConfig');
const ConnectPool = require('./connectPool');
const ownershipGuard = require('./middleware/ownershipGuard');
const apifunc = require('./apifunc');
const WebSocket = require('./webSocket');

const express = require('express');
const cors = require('cors')
const helmat = require('helmet');
const multer = require('multer');
const http = require('http');
const https = require('https');
const db = require('mysql2');
const cookieParser = require('cookie-parser');
const sessions = require('express-session');
const MySQLStore = require('express-mysql-session')(sessions);
const fs = require('fs');
const { spawn } = require('child_process');
const { createProxyMiddleware } = require('http-proxy-middleware');

const ScheduleCorn = require("./core/corn")

const logging = require('./middleware/userAccessLogs');
const authorizer = require('./middleware/authorizer');
const stripPasswords = require('./middleware/stripPasswords');
const doctorScope = require('./middleware/doctorScope');
const { requireRole, internalOnly } = require('./middleware/accessGuard');
const { loginRateLimit } = require('./middleware/loginRateLimit');

const apiAdmin = require('./apiAdmin');
const apiDoctor = require('./apiDoctor');
const apiFarmer = require('./apiFarmer');
const apiMessage = require('./apiMessaging');
const apiPump = require('./apiPump');
const apiWeatherStation = require('./apiWeatherStation');
const apiWeatherGreenhouse = require('./apiWeatherGreenhouse');
const apiEcph = require('./apiEcph');
const apiSchedules = require('./endpoints/schedules');
const apiFertilizers = require('./endpoints/fertilizer');
const apiChemicals = require('./endpoints/chemical');
const apiPests = require('./endpoints/pest');
const callServices = require('./callServices');
const apiAddDevice = require('./apiAddDevice');


module.exports = function appConfig(username, password, hostServer) {
    require('dotenv').config().parsed

    // const python = spawn(
    //     'python', ['./server/mqtt/mqtt_to_api.py'] , {
    //         env : {
    //             ...process.env,
    //             PYTHONIOENCODING: 'utf-8'
    //         },
    //         // stdio: ["pipe" , "pipe" , "pipe"],
    //     }
    // );

    // python.stdout.setEncoding('utf8')
    // python.stdout.on('data', data => console.log(`stdout: ${data}`));

    // python.stderr.setEncoding('utf8')
    // python.stderr.on('data', data => console.log(`stderr: ${data}`));

    const mode = process.argv[2]
    const app = express();

    const Pool = new ConnectPool()
    Pool.createPool({
        user: username,
        password: password,
        mode: mode
    })

    // เมื่อใช้ ngrok หากไม่ได้ใช้ ngrok ให้ comment
    app.set('trust proxy', 1);


    const upload = multer()
    const server =
        // (mode == process.env.BUILD) ? https.createServer({
        //     key: fs.readFileSync(process.env.pathCertFile),
        //     cert: fs.readFileSync(process.env.pathKeyFile)
        // } , app)
        // :
        http.createServer(app)
    // set Server

    const listDB = dbpackage.listConfig(username, password, mode)
    // const HOST_CHECK = (mode == process.env.BUILD) ? process.env.REACT_APP_API_PUBLIC : process.env.REACT_APP_API_LOCAL;
    // config server and Hot Refresh
    // if(mode != process.env.BUILD) reactServ(app)

    // set session
    const isProduction = mode == process.env.BUILD
    if (isProduction && (process.env.KEY_SESSION || "").length < 32) {
        console.warn("[security] KEY_SESSION สั้นหรือไม่ได้ตั้งค่า ควรใช้ค่าสุ่มอย่างน้อย 32 ตัวอักษร")
    }
    // เก็บ session ใน MySQL (ตาราง sessions) แทน memory ผู้ใช้จึงไม่หลุด login เมื่อ restart server
    // session หมดอายุเมื่อไม่ได้ใช้งานเกิน SESSION_TTL_HOURS (ค่าเริ่มต้น 168 ชั่วโมง = 7 วัน)
    const sessionStore = new MySQLStore({
        host: process.env.HOST_DB_CONTAINER || process.env.HOST_DB,
        port: process.env.PORT || 3306,
        user: username,
        password: password,
        database: isProduction ? process.env.DATABASE_SER : process.env.DATABASE_DEV,
        expiration: (Number(process.env.SESSION_TTL_HOURS) || 168) * 60 * 60 * 1000,
        clearExpired: true,
        createDatabaseTable: true
    })
    sessionStore.onReady().catch((err) => console.error("session store error", err))

    const sessionMiddleware = sessions({
        store: sessionStore,
        name: process.env.cookie,
        secret: process.env.KEY_SESSION ?? "gap_project_royal",
        saveUninitialized: false,
        cookie: {
            httpOnly: true,
            secure: true,
            // maxAge: 1000 * 60 * 60 * 24,
            maxAge: null,
            sameSite: "none"
        },
        resave: false
        // cookie: {
        //     // ตั้งให้เปิด mode https ได้
        //     // httpOnly: true,
        //     // secure : mode == process.env.BUILD,
        //     maxAge: 1000 * 60 * 60 * 8, // 8 ชั่วโมง
        //     sameSite: 'strict'
        //     // secure: mode != process.env.BUILD ? false : true
        // },
        // resave: false
    })

    const subpathPrefix = process.env.PREFIX_PATH || ""; // ทุก redirect จะเพิ่ม prefix นี้
    // Middleware override res.redirect
    app.use((req, res, next) => {
        const originalRedirect = res.redirect.bind(res);

        res.redirect = (url) => {
            // ถ้า url ไม่ใช่ full URL (http/https) ให้เพิ่ม subpath
            if (!url.startsWith('http')) {
                url = subpathPrefix + url;
            }

            return originalRedirect(url);
        };

        next();
    });

    // set proxy sub services
    app.use('/gap-device-dashboard', createProxyMiddleware({
        target: 'http://localhost:8000',
        changeOrigin: true,
        ws: true,
        pathRewrite: (path, req) => {
            return path
        }
    }))

    // app.use(express.json())
    app.use(cookieParser())
    app.use(sessionMiddleware)
    app.use(express.json({
        limit: "50mb",
        // เก็บ raw body ไว้ตรวจ x-line-signature ของ webhook LINE
        verify: (req, res, buf) => {
            if (req.originalUrl.split("?")[0].endsWith("/messageAPI")) req.rawBody = buf
        }
    }));
    app.use(express.urlencoded({ limit: "50mb", extended: true }));

    // const jsonDataNgrok = JSON.parse(fs.readFileSync(__dirname.replace('\server' , "/UrlServer.json")).toString())
    const origins = [
        `http://${process.env.REACT_APP_API_LOCAL}:${process.env.REACT_APP_API_PORT}`,
        `http://${process.env.REACT_APP_API_LOCAL}:${process.env.ADMIN_PORT}`,
        `http://${process.env.REACT_APP_API_LOCAL}:${process.env.DOCTOR_PORT}`,
        `http://${process.env.REACT_APP_API_LOCAL}:${process.env.FARMER_PORT}`,
        // ...Object.entries(jsonDataNgrok).map((Data)=>Data[1]), 
        `https://${process.env.REACT_APP_API_PUBLIC}:${process.env.REACT_APP_API_PORT}`,
        "https://doctor.gapv4.online",
        "https://admin.gapv4.online",
        "https://api.gapv4.online",
        "https://farmer.gapv4.online",
        "http://localhost:5173",
        "http://localhost:3001",
        "http://localhost:3002",
        "http://localhost:3003",
        "http://localhost:3004",
        // โดเมนของ URL_SERVER เอง (เช่น https://gapv4.online เมื่อใช้โดเมนเดียวบน Docker)
        ...(() => { try { return [new URL(process.env.URL_SERVER).origin] } catch { return [] } })()
    ]

    // protocal websocket
    const io = WebSocket(server, sessionMiddleware, origins, db, listDB, apifunc)

    app.use(cors({
        //อันเก่า
        origin: origins,
        //อันนหใม่ที่อนุญาติ IP ต่างๆ
        // origin: function (origin, callback) {
        //     // Allow requests with no origin (like mobile apps or curl requests)
        //     if (!origin) return callback(null, true);

        //     // Allow localhost and specific domains from the list
        //     if (origins.indexOf(origin) !== -1) {
        //         return callback(null, true);
        //     }

        //     // Allow any ngrok domain
        //     if (origin.endsWith('.ngrok.app') || origin.endsWith('.ngrok-free.app') || origin.endsWith('.ngrok.io')) {
        //         return callback(null, true);
        //     }

        //     // Allow localhost regex and LAN IPs (192.168.x.x, 10.x.x.x, 172.16.x.x)
        //     if (/^http:\/\/localhost(:\d+)?$/.test(origin) ||
        //         /^http:\/\/192\.168\.\d{1,3}\.\d{1,3}(:\d+)?$/.test(origin) ||
        //         /^http:\/\/10\.\d{1,3}\.\d{1,3}\.\d{1,3}(:\d+)?$/.test(origin) ||
        //         /^http:\/\/172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}(:\d+)?$/.test(origin)) {
        //         return callback(null, true);
        //     }

        //     const msg = 'The CORS policy for this site does not allow access from the specified Origin.';
        //     // console.log("Blocked Origin:", origin); // Optional debug
        //     return callback(new Error(msg), false);
        // },
        methods: ['GET', 'POST', 'PUT', 'DELETE'],
        credentials: true,
    }))

    // เกษตรกร (?r=farmer) เข้าถึงได้เฉพาะโรงเรือน/แปลง/อุปกรณ์ของตัวเอง
    const owns = ownershipGuard(Pool)
    const byParam = (name) => (req) => req.params[name]
    const byBody = (name) => (req) => req.body && req.body[name]
    app.get("/api/ecph/:id_formplant", owns("formplant", byParam("id_formplant")))
    app.post("/api/ecph/:id_formplant", owns("formplant", byParam("id_formplant")))
    app.put("/api/ecph/:id", owns("ecph", byParam("id")))
    app.delete("/api/ecph/:id", owns("ecph", byParam("id")))
    app.all("/api/sensor/weather-greenhouse/:greenhouse_id", owns("greenhouse", byParam("greenhouse_id")))
    app.all("/api/sensor/weather-greenhouse/:greenhouse_id/:device_id", owns("greenhouse", byParam("greenhouse_id")))
    app.put("/api/sensor/weather-greenhouse", owns("weatherSensor", byBody("id")))
    app.all("/api/pump/:greenhouse_id", owns("greenhouse", byParam("greenhouse_id")))
    app.put("/api/pump", owns("pumpSensor", byBody("id")))

    // middleware custom
    app.use(stripPasswords)
    app.use(logging(Pool))
    app.use("/api/schedules", authorizer(Pool))
    app.use("/api/schedules/*", authorizer(Pool))
    app.use("/api/pests", authorizer(Pool))
    app.use("/api/chemicals", authorizer(Pool))
    app.use("/api/fertilizers", authorizer(Pool))
    app.use("/api/pests/*", authorizer(Pool))

    // API ที่ก่อนหน้านี้เรียกได้โดยไม่ต้อง login
    // ระบบภายใน (MQTT bridge / gap-device-dashboard)
    app.post("/api/add/device", internalOnly)
    app.delete("/api/delete/device", internalOnly)
    app.post("/api/line/notify/*", internalOnly)
    app.post("/api/sensor/weather-greenhouse", internalOnly)
    app.post("/api/sensor/weather-station", internalOnly)
    // ผู้ใช้ที่ login แล้ว
    app.get("/api/sensor/weather-greenhouse/:greenhouse_id/:device_id/status", requireRole("admin", "doctor", "farmer"))
    app.post("/api/admin/formplant/detail", requireRole("admin"))
    app.post("/api/admin/formplant/schedules", requireRole("admin"))
    app.post("/api/admin/station/list", requireRole("admin"))
    app.get("/api/doctor/form/get/sensor", requireRole("doctor"))
    app.post("/api/farmer/report/acknowledge", requireRole("farmer"))
    app.post("/api/farmer/pests", requireRole("farmer"))
    app.post("/api/farmer/pest-chemical", requireRole("farmer"))
    app.post("/api/farmer/check-schedule", requireRole("farmer"))

    // config environment
    app.use(upload.any())

    // หมอเข้าถึงได้เฉพาะข้อมูลของศูนย์ตัวเอง (ต้องอยู่หลัง upload.any() เพื่ออ่าน body แบบ multipart ได้)
    const inStation = doctorScope(Pool)
    const editTarget = (req) => ({ plant: "form", fertilizer: "fertilizer", chemical: "chemical" })[req.body && req.body.type_form]
    app.post("/api/doctor/formplant/insert", inStation(["farmhouse", "id_farmhouse"]))
    app.post("/api/doctor/formplant/history", inStation(["farmhouse", "id_farmhouse"]))
    app.post("/api/doctor/formplant/edit", inStation(["form", "id_plant"]))
    app.post("/api/doctor/formplant/schedules", inStation(["form", "id_plant"]))
    app.post("/api/doctor/farmer/get/count", inStation(["farmer", "id_table"]))
    app.post("/api/doctor/farmer/get/detail", inStation(["farmer", "id_table"]))
    app.post("/api/doctor/farmer/edit", inStation(["farmer", "id_table"]))
    app.post("/api/doctor/farmhouse/get/HouseList", inStation(["linkUser", "id_farmer"]))
    app.post("/api/doctor/farmer/account/comfirm", inStation(["farmer", "id_table"]))
    app.post("/api/doctor/farmer/account/cancel", inStation(["farmer", "id_table"]))
    app.post("/api/doctor/farmer/convert/cancel", inStation(["farmer", "id_table"]))
    app.post("/api/doctor/farmer/convert/comfirm", inStation(["farmer", "id_table"]))
    app.post("/api/doctor/farmer/msg/count", inStation(["farmer", "id_table"]))
    app.post("/api/doctor/farmer/msg/read", inStation(["lineUser", "uid_line"]))
    app.post("/api/doctor/farmer/msg/send", inStation(["lineUser", "uid_line"]))
    app.post("/api/doctor/farmer/msg/get", inStation(["lineUser", "uid_line"]))
    app.get("/api/doctor/farmer/msg/image/:message_id", inStation(["lineMessage", "message_id"]))
    app.get("/api/doctor/form/get/detail", inStation(["form", "id_form"]))
    app.get("/api/doctor/form/get/farmer", inStation(["form", "id_form"]))
    app.post("/api/doctor/form/edit/get", inStation([editTarget, "id_form"]))
    app.get("/api/doctor/form/report/edit/gets", inStation(["report", "id_report"]))
    app.put("/api/doctor/form/edit/change/status", inStation(["form", "id_plant"]))
    app.get("/api/doctor/form/manage/get", inStation(["form", "id_plant"]))
    app.post("/api/doctor/form/manage/success/insert", inStation(["form", "id_plant"]))
    app.post("/api/doctor/form/manage/report/insert", inStation(["form", "id_plant"]))
    app.post("/api/doctor/form/manage/report/edit", inStation(["form", "id_plant"], ["report", "id"]))
    app.post("/api/doctor/form/manage/checkplant/insert", inStation(["form", "id_plant"]))
    app.post("/api/doctor/form/manage/checkform/insert", inStation(["form", "id_plant"]))
    app.use(express.static('app/src/assets/style'))
    app.use(express.static('app/src/assets/font'))
    app.use(express.static('app/src/assets/img'))
    app.use(express.static('app/src/assets/js'))
    app.use(express.static('app/src/assets/icon'))

    app.get('/', (req, res) => {
        res.sendFile(__dirname.replace('\server', '/index404.html'));
    });

    app.use(express.static('build/admin'))
    app.use(express.static('build/doctor'))
    app.use(express.static('build/farmer'))

    // services
    ScheduleCorn(Pool, io)
    callServices(app, Pool)

    // router api url
    if (mode === process.env.BUILD || mode === "router") router(app)
    // จำกัดการเดารหัสผ่าน (นับเฉพาะรหัสผิด, ต้องอยู่หลัง body parser และ upload.any())
    // route เหล่านี้ใช้ค่าจาก session ก่อนเสมอ จึงนับเฉพาะ request ที่ยังไม่มี session login
    app.use("/api/admin/auth", loginRateLimit({
        role: "admin",
        isPasswordAttempt: (req) => !req.session.user_username && Boolean(req.body?.password),
        isFailure: (body) => !["1", "account_disabled", "account_deleted"].includes(body)
    }))
    app.use("/api/doctor/auth", loginRateLimit({
        role: "doctor",
        isPasswordAttempt: (req) => !req.session.user_doctor && Boolean(req.body?.password),
        isFailure: (body) => !(body === "pass" || body === "account" || body.startsWith("wait:"))
    }))
    // กรอกข้อมูลส่วนตัวครั้งแรก ต้องใส่รหัสผ่านทุกครั้ง ("password" = รหัสผิด)
    app.use("/api/doctor/savePersonal", loginRateLimit({
        role: "doctor",
        isPasswordAttempt: (req) => Boolean(req.body?.password),
        isFailure: (body) => !["pass", "account", "error"].includes(body)
    }))

    apiAdmin(app, db, Pool, apifunc, dbpackage, listDB, hostServer, io)
    apiDoctor(app, db, Pool, apifunc, dbpackage, listDB, hostServer, io)
    apiFarmer(app, db, Pool, dbpackage, listDB, io)
    apiEcph(app, Pool)
    apiWeatherStation(app, Pool)
    apiWeatherGreenhouse(app, Pool)
    apiPump(app, Pool)
    apiMessage(app, db, Pool, apifunc, dbpackage, listDB, hostServer, io)

    apiSchedules(app, Pool)
    apiFertilizers(app, Pool)
    apiChemicals(app, Pool)
    apiPests(app, Pool)

    apiAddDevice(app, Pool)

    // heartbeat สำหรับ UptimeRobot (ต้องอยู่ก่อน catch-all "*")
    // 200 = ใช้งานได้, 503 = มีปัญหา
    app.get("/api/heartbeat", async (req, res) => {
        try {
            await Promise.race([
                Pool.executeQuery("SELECT 1"),
                new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 3000))
            ])
            return res.status(200).json({ status: "ok", db: "ok" })
        } catch (err) {
            console.error("heartbeat: DB ไม่ตอบ", err.message)
            return res.status(503).json({ status: "error", db: "unreachable" })
        }
    });

    app.get("/api/heartbeat/mqtt", (req, res) => {
        const status = getMqttStatus()
        return res.status(status.healthy ? 200 : 503).json(status)
    });

    // page error 404
    app.get("*", (req, res) => {
        res.sendFile(__dirname.replace('\server', '/index404.html'));
    });

    return server
}