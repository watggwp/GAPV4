'use strict';

// จำกัดการเดารหัสผ่านที่หน้า login (admin / doctor)
// - นับเฉพาะครั้งที่ "รหัสผ่านผิด" (ดูจากคำตอบของ route) ใส่ถูกไม่นับ
// - นับแยก 2 แบบ: ต่อ IP (กันเครื่องเดียวไล่เดาหลายบัญชี) และต่อ username (กันหลายเครื่องรุมเดาบัญชีเดียว)
// - request ที่มี session login อยู่แล้ว (route ใช้ค่าจาก session ไม่ใช่รหัสที่พิมพ์) ไม่ถูกจำกัด
// - เก็บในหน่วยความจำของ process: รีสตาร์ทแล้วนับใหม่ และถ้ารันหลาย instance จะนับแยกกัน

const WINDOW_MS = (Number(process.env.LOGIN_LIMIT_WINDOW_MINUTES) || 15) * 60 * 1000
const MAX_PER_IP = Number(process.env.LOGIN_LIMIT_PER_IP) || 5
const MAX_PER_USER = Number(process.env.LOGIN_LIMIT_PER_USER) || 10
const MAX_KEYS = 10000

const failures = new Map() // key -> [timestamp ของครั้งที่ผิด]

function recent(key, now) {
    const list = (failures.get(key) || []).filter((t) => now - t < WINDOW_MS)
    if (list.length) failures.set(key, list)
    else failures.delete(key)
    return list
}

function prune(now) {
    if (failures.size < MAX_KEYS) return
    for (const key of failures.keys()) recent(key, now)
    if (failures.size >= MAX_KEYS) failures.clear()
}

// IP จริงของผู้ใช้: ผ่าน Cloudflare Tunnel จะมี cf-connecting-ip
// (ทุก request เข้ามาจาก cloudflared บนเครื่องเดียวกัน req.ip จึงเป็น 127.0.0.1 หมด)
function clientIp(req) {
    return String(req.get("cf-connecting-ip") || req.ip || req.socket.remoteAddress || "unknown")
}

// role: ชื่อกลุ่มสำหรับแยกตัวนับ
// isPasswordAttempt(req): true ถ้า request นี้ใช้รหัสที่ผู้ใช้พิมพ์มา
// isFailure(body): true ถ้าคำตอบของ route แปลว่ารหัสผิด (redirect ถือว่าผิด)
function loginRateLimit({ role, isPasswordAttempt, isFailure }) {
    return (req, res, next) => {
        if (!isPasswordAttempt(req)) return next()

        const now = Date.now()
        prune(now)
        const username = String(req.body?.username ?? "").trim().toLowerCase()
        const ipKey = `${role}:ip:${clientIp(req)}`
        const userKey = username ? `${role}:user:${username}` : null

        const ipFails = recent(ipKey, now)
        const userFails = userKey ? recent(userKey, now) : []
        if (ipFails.length >= MAX_PER_IP || userFails.length >= MAX_PER_USER) {
            const blocking = ipFails.length >= MAX_PER_IP ? ipFails : userFails
            const retryAfter = Math.max(1, Math.ceil((blocking[0] + WINDOW_MS - now) / 1000))
            res.set("Retry-After", String(retryAfter))
            return res.status(429).send("too_many_attempts")
        }

        let settled = false
        const record = (failed) => {
            if (settled) return
            settled = true
            if (failed) {
                failures.set(ipKey, [...recent(ipKey, Date.now()), Date.now()])
                if (userKey) failures.set(userKey, [...recent(userKey, Date.now()), Date.now()])
            } else if (userKey) {
                // ใส่รหัสถูก: ล้างตัวนับของบัญชีนี้ (ตัวนับของ IP ยังอยู่ กันคนรู้รหัสบัญชีตัวเองแล้วใช้รีเซ็ตเพื่อเดาบัญชีอื่น)
                failures.delete(userKey)
            }
        }

        const send = res.send.bind(res)
        res.send = (body) => {
            record(isFailure(typeof body === "string" ? body : ""))
            return send(body)
        }
        const redirect = res.redirect.bind(res)
        res.redirect = (...args) => {
            record(true)
            return redirect(...args)
        }
        next()
    }
}

module.exports = { loginRateLimit, _failures: failures }
