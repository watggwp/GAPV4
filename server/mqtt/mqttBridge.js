// รับข้อมูลเซนเซอร์จาก TTN ผ่าน MQTT แล้วส่งเข้า API ของเว็บเอง
// (แทน mqtt_to_api.py เพื่อให้รันใน process เดียวกับเว็บ ไม่ต้องมี Python)
//
// เปิดใช้ด้วย MQTT_ENABLED=true (เปิดแค่ production ตัวเดียว ไม่งั้นข้อมูลจะเข้าหลายฐาน)
// ตัวแปรที่ใช้: TTN_SENSOR_BROKER, TTN_SENSOR_USERNAME, TTN_SENSOR_PASSWORD, TTN_SENSOR_TOPIC
//              TTN_SENSOR_PORT (ไม่บังคับ ค่าเริ่มต้น 1883)
const mqtt = require("mqtt")
const path = require("path")
const fs = require("fs")

const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000

// TTN ส่ง received_at เป็น UTC ความละเอียดระดับนาโนวินาที เช่น 2026-12-09T03:04:05.123456789Z
// แปลงเป็นเวลาไทยแบบเดียวกับสคริปต์ Python เดิม: 2026-12-09T10:04:05.123456+07:00
function toBangkokIso(receivedAt) {
    const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d+))?Z$/.exec(String(receivedAt))
    if (!match) throw new Error(`รูปแบบเวลาไม่ถูกต้อง: ${receivedAt}`)
    const utc = new Date(`${match[1]}Z`)
    if (isNaN(utc)) throw new Error(`รูปแบบเวลาไม่ถูกต้อง: ${receivedAt}`)
    const local = new Date(utc.getTime() + BANGKOK_OFFSET_MS).toISOString().slice(0, 19)
    const micro = (match[2] || "").slice(0, 6).padEnd(6, "0")
    return micro === "000000" ? `${local}+07:00` : `${local}.${micro}+07:00`
}

// ดึงเฉพาะ field ที่ device นั้นกำหนดไว้ใน device_config.json
function buildPayload(message, deviceConfigMap) {
    const deviceId = message?.end_device_ids?.device_id
    const config = deviceConfigMap[deviceId]
    if (!config) return { deviceId, config: null, data: null }

    const decoded = message?.uplink_message?.decoded_payload || {}
    const data = { device_id: deviceId, timestamp: toBangkokIso(message.received_at) }
    for (const field of config.fields) {
        if (decoded[field] !== undefined && decoded[field] !== null) data[field] = decoded[field]
    }
    return { deviceId, config, data }
}

function loadDeviceConfig() {
    const file = path.join(__dirname, "device_config.json")
    return JSON.parse(fs.readFileSync(file, "utf8"))
}

function startMqttBridge(apiPort) {
    if (process.env.MQTT_ENABLED !== "true") {
        console.log("MQTT bridge ปิดอยู่ (ตั้ง MQTT_ENABLED=true เพื่อเปิด)")
        return null
    }

    const broker = process.env.TTN_SENSOR_BROKER
    const topic = process.env.TTN_SENSOR_TOPIC
    if (!broker || !topic) {
        console.error("❌ MQTT bridge: ไม่ได้ตั้ง TTN_SENSOR_BROKER หรือ TTN_SENSOR_TOPIC")
        return null
    }

    let deviceConfigMap
    try {
        deviceConfigMap = loadDeviceConfig()
    } catch (err) {
        console.error("❌ MQTT bridge: อ่าน device_config.json ไม่ได้", err.message)
        return null
    }

    const client = mqtt.connect({
        host: broker,
        port: Number(process.env.TTN_SENSOR_PORT) || 1883,
        protocol: "mqtt",
        username: process.env.TTN_SENSOR_USERNAME,
        password: process.env.TTN_SENSOR_PASSWORD,
        reconnectPeriod: 5000 // หลุดแล้วต่อใหม่ทุก 5 วินาที และ subscribe ใหม่ให้เอง
    })

    client.on("connect", () => {
        console.log("✅ MQTT connected")
        client.subscribe(topic, (err) => {
            if (err) console.error("❌ MQTT subscribe ไม่สำเร็จ:", err.message)
        })
    })
    client.on("reconnect", () => console.log("🔁 MQTT กำลังเชื่อมต่อใหม่..."))
    client.on("close", () => console.log("⚠️ MQTT disconnected"))
    client.on("error", (err) => console.error("❌ MQTT error:", err.message))

    client.on("message", async (_topic, raw) => {
        let result
        try {
            result = buildPayload(JSON.parse(raw.toString()), deviceConfigMap)
        } catch (err) {
            console.error("❌ MQTT: แปลงข้อความไม่ได้", err.message)
            return
        }
        if (!result.config) {
            console.warn(`⚠️ MQTT: ไม่พบ config สำหรับ device_id: ${result.deviceId}`)
            return
        }

        // ยิงเข้า API ของตัวเองทาง loopback ให้ผ่าน validation/บันทึกเหมือนเดิมทุกอย่าง
        // ใช้ 127.0.0.1 แทน localhost: Node อาจแปลง localhost เป็น ::1 (IPv6) แต่เว็บฟังแค่ 0.0.0.0
        const endpoint = result.config.api
            .replace("{PORT}", apiPort)
            .replace("//localhost:", "//127.0.0.1:")
        try {
            const response = await fetch(endpoint, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(result.data)
            })
            if (!response.ok) {
                console.error(`❌ MQTT → API ไม่สำเร็จ: ${endpoint} → ${response.status} ${await response.text()}`)
            }
        } catch (err) {
            console.error(`❗ MQTT → API error: ${endpoint}`, err.message)
        }
    })

    return client
}

module.exports = { startMqttBridge, buildPayload, toBangkokIso }
