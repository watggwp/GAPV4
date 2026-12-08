'use strict';

const cron = require('node-cron');

const ConnectPool = require("../connectPool");
const RoyalGapLine = require("../configLine");
const MessageLineTemplate = require('./messageLineTemplate');

const schedulePlan = require('./corns/schedulePlan');
const plantingScheduleReminder = require('./corns/plantingScheduleReminder');
const checkUnrecorded = require('./corns/checkUnrecorded');
const checkMismatch = require('./corns/checkMismatch');
const { purgeOld, purgeOrphanActions } = require('./activityLog');

module.exports = function Schedules(connectionPool = new ConnectPool(), socket) {
    // activity log: keep 90 days (docs/superpowers/specs/2026-12-08-activity-log-design.md)
    cron.schedule("0 3 * * *", async () => {
        try {
            const query = (sql, params) => connectionPool.executeQuery(sql, params)
            const deleted = await purgeOld(query)
            const orphans = await purgeOrphanActions(query)
            console.log(`[activity] purged ${deleted} rows older than 90 days, ${orphans} unused actions`)
        } catch (error) {
            console.error(`[activity] purge error: ${error}`)
        }
    })

    cron.schedule("0 6 * * *", async () => {
        console.log("Start Schedules GAP")

        // 1 & 2. Current Day & Advance Reminders Combined
        try {
            console.log("Start Querying Schedule Plans and Advance Reminders");
            const schedule_plan = await schedulePlan.queryPlan(connectionPool).catch(err => {
                console.error(`Schedule plan query error: ${err}`);
                return [];
            });
            const advance_plan = await plantingScheduleReminder.queryPlan(connectionPool).catch(err => {
                console.error(`Advance plan query error: ${err}`);
                return [];
            });

            // Tag them so we know which generator to use
            const allPlans = [
                ...schedule_plan.map(p => ({ ...p, isAdvance: false })),
                ...advance_plan.map(p => ({ ...p, isAdvance: true }))
            ];

            const groupedPlans = allPlans.reduce((acc, curr) => {
                const uid = curr.uid_line;
                if (!acc[uid]) acc[uid] = [];
                acc[uid].push(curr);
                return acc;
            }, {});

            const sent = [];

            for (const [uid_line, schedules] of Object.entries(groupedPlans)) {
                try {
                    const chunks = [];
                    for (let i = 0; i < schedules.length; i += 10) {
                        chunks.push(schedules.slice(i, i + 10));
                    }

                    for (const chunk of chunks) {
                        const bubbles = [];
                        const chunkSentInfo = [];

                        for (const schedule of chunk) {
                            const result = schedule.isAdvance
                                ? plantingScheduleReminder.generateMessage(schedule)
                                : schedulePlan.generateMessage(schedule);

                            if (result && result.length === 2) {
                                const [bubbleMsg, details_message] = result;
                                bubbles.push(bubbleMsg);
                                chunkSentInfo.push({
                                    schedule_id: schedule.id,
                                    greenhouse_id: schedule.greenhouse_id,
                                    details_message
                                });
                            }
                        }

                        if (bubbles.length > 0) {
                            const carouselMsg = MessageLineTemplate.carouselTemplateUrl("แจ้งเตือนกิจกรรมการปลูก (GAP)", bubbles);
                            await RoyalGapLine.pushMessage(uid_line, carouselMsg);
                            sent.push(...chunkSentInfo);
                        }
                    }
                } catch (err) {
                    console.error(`Combined reminder carousel error for uid: ${uid_line}:`, err);
                }
            }

            if (sent.length > 0) {
                await connectionPool.executeQuery(
                    `INSERT INTO schedules_history (schedule_id, greenhouse_id, details_message) VALUES ${sent.map(() => "(?,?,?)").join(",")}`,
                    sent.flatMap(r => [r.schedule_id, r.greenhouse_id, r.details_message.join("\n")])
                )
            }
        } catch (error) {
            console.error(`Combined schedule cron error: ${error}`)
        }
    })
    //ปรับเวลาแจ้งเตือนตรงนี้
    cron.schedule("* * * * *", async () => {
        console.log("Start Check Unrecorded GAP")
        try {
            const unrecorded = await checkUnrecorded.queryUnrecorded(connectionPool)
            if (!unrecorded.length) return

            await Promise.all(unrecorded.map(async (row) => {
                try {
                    // แจ้งเตือน doctor บนเว็บ
                    await connectionPool.executeQuery(
                        `INSERT INTO notify_doctor (id_table_farmer, id_read, notify, station, type, ref_id)
                         VALUES (?, '{}', ?, ?, 2, ?)`,
                        [row.farmer_id, checkUnrecorded.notifyDoctorMessage(row), row.station, row.formplant_id]
                    )

                    // real-time ไปยัง doctor
                    if (socket) socket.to(`notify-${row.station}`).emit("update")

                    // แจ้งเตือน doctor ผ่าน LINE
                    try {
                        const doctors = await checkUnrecorded.queryDoctorsByStation(connectionPool, row.station)
                        const doctorUIDs = doctors.map(d => d.uid_line_doctor)
                        if (doctorUIDs.length > 0) {
                            await RoyalGapLine.multicast(
                                doctorUIDs,
                                {
                                    type: "flex",
                                    altText: "เกษตรกรยังไม่บันทึกกิจกรรม",
                                    contents: checkUnrecorded.notifyDoctorLineMessage(row)
                                }
                            )
                        }
                    } catch (lineErr) {
                        console.error(`LINE notify doctor error (schedule: ${row.schedule_id}, greenhouse: ${row.greenhouse_id}):`, lineErr)
                    }

                    // mark notified — update record ที่ schedulePlan สร้างไว้ก่อน ถ้าไม่มีค่อย insert ใหม่
                    const updated = await connectionPool.executeQuery(
                        `UPDATE schedules_history SET notified_unrecorded = 1
                         WHERE schedule_id = ? AND greenhouse_id = ? AND DATE(date) = CURDATE()`,
                        [row.schedule_id, row.greenhouse_id]
                    )
                    if (updated.affectedRows === 0) {
                        const detailsMessage = checkUnrecorded.notifyDoctorMessage(row);
                        await connectionPool.executeQuery(
                            `INSERT INTO schedules_history (schedule_id, greenhouse_id, details_message, notified_unrecorded)
                             VALUES (?, ?, ?, 1)`,
                            [row.schedule_id, row.greenhouse_id, detailsMessage]
                        )
                    }
                } catch (err) {
                    console.error(`Unrecorded notify error (schedule: ${row.schedule_id}, greenhouse: ${row.greenhouse_id}):`, err)
                }
            }))
        } catch (error) {
            console.error(`Check unrecorded error: ${error}`)
        }


    })
}