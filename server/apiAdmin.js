'use strict';

const { request } = require('axios');
const ConnectionPool = require('./connectPool');
const RoyalGapEnv = require('./core/env');
const { ca } = require('date-fns/locale');
const RoyalGapLine = require('./configLine');
const AccountAuth = require('./core/accountAuth');
const SafeUpdate = require('./core/safeUpdate');
const MessageLineTemplate = require('./core/messageLineTemplate');
const SessionLogin = require('./core/sessionLogin');
const MapsLink = require('./core/mapsLink');
const { queryTimeline, TIMELINE_PAGE } = require('./core/activityLog');
const fs = require('fs');
const path = require('path');
// โฟลเดอร์เก็บรูปแนบคำแนะนำ (เสิร์ฟผ่าน express.static('app/src/assets/img') ที่ /doctor/report/...)
const REPORT_IMAGE_DIR = path.join(__dirname, "..", "app", "src", "assets", "img", "doctor", "report")
fs.mkdirSync(REPORT_IMAGE_DIR, { recursive: true })

// คอลัมน์ของตารางข้อมูลหลัก (หน้า data list/get ใช้ทุกช่อง)
const MASTER_DATA_COLUMNS = {
  plant_list : "id , name , variety_name , is_use , type_plant , qty_harvest",
  station_list : "id , name , is_use , location , id_station",
  chemical_list : "id , name , name_formula , how_use , date_safe_list , is_use",
  pests : "pest_id , pest_name , type_pest , is_use",
}
// คอลัมน์ของแบบบันทึก (form/get/detail แสดงและแก้ไขทุกช่อง)
const FORM_DETAIL_COLUMNS = {
  formplant : "id , id_farm_house , name_plant , generation , date_glow , date_plant , posi_w , posi_h , qty , area , date_harvest , system_glow , water , water_flow , history , insect , qtyInsect , seft , state_status , date_success , unit , name_varieties , expected_yield , default_yield",
  formfertilizer : "id , id_plant , name , formula_name , use_is , volume , source , date",
  formchemical : "id , id_plant , name , formula_name , insect , use_is , rate , volume , date_safe , date , source , pest_id",
}
// formplant แบบระบุชื่อตาราง (ใช้ใน query ที่ join กับตารางอื่น)
const FORMPLANT_COLUMNS_QUALIFIED = FORM_DETAIL_COLUMNS.formplant.split(" , ").map((col) => `formplant.${col}`).join(" , ")
// คอลัมน์ของรายการจัดการแบบบันทึก (form/manage/get ใช้ทุกช่อง รวมถึงส่งกลับตอนแก้ไข)
const MANAGE_DETAIL_COLUMNS = {
  success_detail : "id , id_success , id_plant , type_success , id_table_doctor , date_of_doctor , date_of_farmer , id_admin",
  report_detail : "id , id_plant , report_text , id_table_doctor , date_report , image_path , is_read , id_admin",
  check_form_detail : "id , id_plant , status_check , note_text , id_table_doctor , date_check , acknowledged , id_admin",
  check_plant_detail : "id , id_plant , status_check , state_check , note_text , id_table_doctor , date_check , acknowledged , id_admin",
}
// คอลัมน์สำหรับตัวเลือกในหน้าจัดกลุ่ม (data/listforgroup)
const GROUP_DATA_COLUMNS = {
  plant_list : "id , name",
  station_list : "id , name , is_use , id_station",
  chemical_list : "id , name",
  pests : "pest_id , pest_name , type_pest",
}

require('dotenv').config().parsed
const axios = require('axios').default;

module.exports = function apiAdmin (app , Database , pool = new ConnectionPool() , apifunc , dbpacket , listDB , hostServer , socket) {
  app.post('/api/admin/check', (req, res) => {
    const username = req.session.user_username
    const password = req.session.user_password
    // ถ้าไม่มี session → หมด session → ส่ง "" กลับ
    if (!username || !password || !apifunc.authCsurf("admin", req, res)) {
      return res.clearCookie(process.env.cookie).send("")
    }
    // ตรวจ session credential กับฐานข้อมูล (เปลี่ยนรหัสผ่านแล้ว session เก่าจะหลุด)
    const con = Database.createConnection(listDB)
    apifunc.auth(con, username, password, res, "admin")
      .then(() => res.send("pass"))
      .catch(() => res.clearCookie(process.env.cookie).send(""))
      .finally(() => con.end())
  })
  
// doctor page
  app.post('/api/admin/doctor/list' , async (req , res)=>{
    const username = req.session.user_username
    const password = req.session.user_password
    
    if(username === '' || password === '') {
      res.redirect('/api/logout')
      return 0
    }
  
    let con = Database.createConnection(listDB)
  
    try {

      const result = await apifunc.auth(con , username , password , res , "admin")
      if(result['result'] === "pass") {
        let data = req.body
        let select = data.typeDelete === 0 ? ", status_account , time_online" : ""
        const Limit = isNaN(parseInt(data.limit)) ? 0 : parseInt(data.limit)
        const StartRow = isNaN(parseInt(data.startRow)) ? 0 : parseInt(data.startRow)
        con.query(
          `
            SELECT 
            (
              SELECT name FROM station_list WHERE acc_doctor.station_doctor=station_list.id
            ) as station
            , id_table_doctor , fullname_doctor , id_doctor , img_doctor ${select}
            FROM acc_doctor
            WHERE status_delete = ? AND ( INSTR( id_doctor , ? ) OR INSTR( fullname_doctor , ? ) )
            ORDER BY status_account DESC , id_table_doctor DESC
            LIMIT ${Limit} OFFSET ${StartRow};
          ` 
        , 
        [data.typeDelete , data.textSearch , data.textSearch] ,
        (err , result)=>{
          con.end()
          if (!err){
            result.map(val=>{
              val.img_doctor = val.img_doctor.toString()
              return val
            })
            res.send(result)
          } else res.send("");
        })
      }

    } catch(err) {
      con.end()
      if(err == "not pass") {
        res.redirect('/api/logout')
      }
    }
    
  })


  // admin page
  app.post('/api/admin/admin/list' , async (req , res)=>{
    const username = req.session.user_username
    const password = req.session.user_password
  
    if(username === '' || password === '') {
      res.redirect('/api/logout')
      return 0
    }
  
    let con = Database.createConnection(listDB)
  
    try {

      const result = await apifunc.auth(con , username , password , res , "admin")
      if(result['result'] === "pass") {
        let data = req.body
        let select = data.typeDelete === 0 ? ", status_account , time_online" : ""
        const Limit = isNaN(parseInt(data.limit)) ? 0 : parseInt(data.limit)
        const StartRow = isNaN(parseInt(data.startRow)) ? 0 : parseInt(data.startRow)
        con.query(
          `
            SELECT 
            (
              SELECT name FROM station_list WHERE admin.station_admin=station_list.id
            ) as station
            , id , username, fullname_admin ,img_admin ${select}
            FROM admin
            WHERE status_delete = ? AND ( INSTR( id , ? ) OR INSTR( username , ? ) )
            ORDER BY status_account DESC , id DESC
            LIMIT ${Limit} OFFSET ${StartRow};
          ` 
        , 
        [data.typeDelete , data.textSearch , data.textSearch] ,
        (err , result)=>{
          con.end()
          if (!err){
            result.map(val=>{
              val.img_admin = val.img_admin.toString()
              return val
            })
            res.send(result)
          } else res.send("");
        })
      }

    } catch(err) {
      con.end()
      if(err == "not pass") {
        res.redirect('/api/logout')
      }
    }
    
  })

  app.post('/api/admin/doctor/get' , async (req , res)=>{
    let username = req.session.user_username
    let password = req.session.user_password
    
    if(username === '' || password === '') {
      res.redirect('/api/logout')
      return 0
    }
  
    let con = Database.createConnection(listDB)
  
    try {
      const auth = await apifunc.auth(con , username , password , res , "admin")
      if(auth['result'] === "pass") {
        let data = req.body
        con.query(
          `
            SELECT 
            (
              SELECT name FROM station_list WHERE doctor_main.station_doctor=station_list.id
            ) as station , 
            id_table_doctor , fullname_doctor , id_doctor , img_doctor , status_account , status_delete
            FROM acc_doctor as doctor_main
            WHERE id_table_doctor = ? LIMIT 25;
          ` 
        , 
        [data.id_table] ,
        (err , result)=>{
          if (err){
            dbpacket.dbErrorReturn(con , err , res)
            return 0
          };
  
          con.end()
          res.send(apifunc.convertBuffer2Img(result , 'img_doctor'))
        })
      }
    } catch (err) {
      con.end()
      if(err == "not pass") {
        res.redirect('/api/logout')
      }
    }
  })

  app.post('/api/admin/role/get', async (req, res) => {
    let username = req.session.user_username;
    let password = req.session.user_password;

    if (!username || !password) {
        return res.status(401).json({ error: "Unauthorized" });
    }

    let con = Database.createConnection(listDB);

    try {
        const auth = await apifunc.auth(con, username, password, res, "admin");
        if (auth['result'] !== "pass") {
            return res.status(403).json({ error: "Forbidden" });
        }

        let data = req.body;
        con.query(
          `SELECT 
              id_table_doctor, 
              doctor_role,
              analyst_role,
              consultant_role,
              protection_role
          FROM acc_doctor 
          WHERE id_table_doctor = ? 
          LIMIT 1;`,
          [data.id_table],
          (err, result) => {
              if (err) {
                  console.error("❌ Database Error:", err);
                  return res.status(500).json({ error: "Database Error" });
              }

              if (result.length === 0) {
                  console.warn("⚠️ No data found for id_table:", data.id_table);
                  return res.status(404).json({ message: "No data found" });
              }

              console.log("🔍 Raw Database Result:", result);

              // ฟังก์ชันช่วย parse ค่า Buffer ให้เป็น 0 หรือ 1
              const parseRole = (val) => {
                  if (Buffer.isBuffer(val)) {
                      // ถ้าเป็น buffer เช่น <00> หรือ <01>
                      return val[0] === 1 ? 1 : 0;
                  }
                  // ถ้าเป็นตัวเลขอยู่แล้ว
                  return val == 1 ? 1 : 0;
              };

              const formattedResult = result.map(row => ({
                  id_table_doctor: row.id_table_doctor,
                  doctor_role: parseRole(row.doctor_role),
                  analyst_role: parseRole(row.analyst_role),
                  consultant_role: parseRole(row.consultant_role),
                  protection_role: parseRole(row.protection_role),
              }));

              console.log("✅ API Returning Data:", formattedResult);

              res.json(formattedResult);
          }
      );
  } catch (err) {
      console.error("❌ Error in API:", err);
      res.status(500).json({ error: "Internal Server Error" });
  } finally {
      con.end(); // ปิด connection
  }
});

app.post('/api/admin/role/update', async (req, res) => {
  let username = req.session.user_username;
  let password = req.session.user_password;

  if (!username || !password) {
      return res.status(401).json({ error: "Unauthorized" });
  }

  let con = Database.createConnection(listDB);

  try {
      const auth = await apifunc.auth(con, username, password, res, "admin");
      if (auth['result'] !== "pass") {
          return res.status(403).json({ error: "Forbidden" });
      }

      const { 
          id_table_doctor, 
          doctor_role, 
          analyst_role, 
          consultant_role,
          protection_role 
      } = req.body;

      // อัปเดต role
      const sql = `
          UPDATE acc_doctor
          SET 
              doctor_role = ?, 
              analyst_role = ?, 
              consultant_role = ?,
              protection_role = ?
          WHERE id_table_doctor = ?
      `;

      con.query(
          sql,
          [doctor_role, analyst_role, consultant_role, protection_role, id_table_doctor],
          (err, result) => {
              if (err) {
                  console.error("❌ Database Error:", err);
                  return res.status(500).json({ error: "Database Error" });
              }

              // ถ้าไม่มี row ไหนโดน update => แปลว่าไม่พบ id_table_doctor นี้
              if (result.affectedRows === 0) {
                  return res.status(404).json({ message: "No data found to update" });
              }

              res.json({ message: "Roles updated successfully" });
          }
      );

  } catch (err) {
      console.error("❌ Error in API:", err);
      res.status(500).json({ error: "Internal Server Error" });
  } finally {
      con.end();
  }
});


  app.post('/api/admin/admin/get' , async (req , res)=>{
    let username = req.session.user_username
    let password = req.session.user_password
  
    if(username === '' || password === '') {
      res.redirect('/api/logout')
      return 0
    }
  
    let con = Database.createConnection(listDB)
  
    try {
      const auth = await apifunc.auth(con , username , password , res , "admin")
      if(auth['result'] === "pass") {
        let data = req.body
        con.query(
          `
            SELECT 
            (
              SELECT name FROM station_list WHERE admin_main.station_admin=station_list.id
            ) as station , 
            id , fullname_admin , username , img_admin , status_account , status_delete
            FROM admin as admin_main
            WHERE id = ? LIMIT 25;
          ` 
        , 
        [data.id] ,
        (err , result)=>{
          if (err){
            dbpacket.dbErrorReturn(con , err , res)
            return 0
          };
  
          con.end()
          res.send(apifunc.convertBuffer2Img(result , 'img_admin'))
        })
      }
    } catch (err) {
      con.end()
      if(err == "not pass") {
        res.redirect('/api/logout')
      }
    }
  })

  app.post('/api/admin/doctor/because/get' , async (req , res)=>{
    let username = req.session.user_username
    let password = req.session.user_password
  
    if(username === '' || password === '') {
      res.redirect('/api/logout')
      return 0
    }
  
    let con = Database.createConnection(listDB)
  
    try {
      const auth = await apifunc.auth(con , username , password , res , "admin")
      if(auth['result'] === "pass") {
        let data = req.body
        const type_status = data.type_status === "status_account" ? "status" : 
                              data.type_status === "status_delete" ? "delete" : "";
        if(type_status && data.id_table) {
          con.query(
            `
              SELECT id , because_text , date , id_admin${type_status === "status" ? " , type_status" : ""}
              FROM because_${type_status}
              WHERE id_table_doctor = ?  AND role = 1
              ORDER BY date DESC;
            ` 
          , 
          [data.id_table] ,
          (err , result)=>{
            if (err){
              dbpacket.dbErrorReturn(con , err , res)
              return 0
            };
    
            con.end()
            res.send(result)
          })
        }
      }
    } catch (err) {
      con.end()
      if(err == "not pass") {
        res.redirect('/api/logout')
      }
    }
  })

  app.post('/api/admin/because/get' , async (req , res)=>{
    let username = req.session.user_username
    let password = req.session.user_password
  
    if(username === '' || password === '') {
      res.redirect('/api/logout')
      return 0
    }
  
    let con = Database.createConnection(listDB)
  
    try {
      const auth = await apifunc.auth(con , username , password , res , "admin")
      if(auth['result'] === "pass") {
        let data = req.body
        const type_status = data.type_status === "status_account" ? "status" : 
                              data.type_status === "status_delete" ? "delete" : "";
        if(type_status && data.id) {
          con.query(
            `
              SELECT id , because_text , date , id_admin${type_status === "status" ? " , type_status" : ""}
              FROM because_${type_status}
              WHERE id_table_doctor = ? AND role = 0
              ORDER BY date DESC;
            ` 
          , 
          [data.id] ,
          (err , result)=>{
            if (err){
              dbpacket.dbErrorReturn(con , err , res)
              return 0
            };
    
            con.end()
            res.send(result)
          })
        }
      }
    } catch (err) {
      con.end()
      if(err == "not pass") {
        res.redirect('/api/logout')
      }
    }
  })

  app.get('/api/admin/name' , (req , res)=>{
      
    let username = req.session.user_username
    let password = req.session.user_password

    if(username === '' || password === '' || !apifunc.authCsurf("admin" , req , res)) {
        res.redirect('/api/logout')
        return 0
    }

    let con = Database.createConnection(listDB)

    apifunc.auth(con , username , password , res , "admin").then((result)=>{
        con.end()
        res.send(result['data'].fullname_admin)
    }).catch((err)=>{
        if(err == "not pass") {
            con.end()
            res.redirect('/api/logout')
        } else if( err == "connect" ) {
            res.redirect('/api/logout')
        }
    })
})

  // ─────────────────────────────────────────────────────────────
  // Admin Form Plant APIs (mirrors doctor endpoints with admin auth)
  // ─────────────────────────────────────────────────────────────

  app.post('/api/admin/form/list', async (req, res) => {
    const username = req.session.user_username;
    const password = req.session.user_password;

    if (!username || !password) {
      res.redirect('/api/logout');
      return;
    }

    let con = Database.createConnection(listDB);

    try {
      const result = await apifunc.auth(con, username, password, res, "admin");
      if (result['result'] === "pass") {

        const TextInsert = req.body.textInput ?? "";
        const TypePlant = req.body.typePlant ? [req.body.typePlant] : [];
        const Submit = [0, 1, 2, "0", "1", "2"].includes(req.body.statusForm) ? parseInt(req.body.statusForm) : null;
        const StatusFarmer = [0, 1, "0", "1"].includes(req.body.statusFarmer) ? parseInt(req.body.statusFarmer) : null;
        const SubStatusForm = req.body.subStatusForm ?? "";
        let subStatusSql = "";

        if (Submit === 0 && SubStatusForm) {
          const incompleteSql = `(
            formplant.name_plant IS NULL OR formplant.name_plant = '' OR
            formplant.generation IS NULL OR formplant.generation = '' OR
            formplant.date_plant IS NULL OR
            formplant.posi_w IS NULL OR formplant.posi_w = 0 OR
            formplant.posi_h IS NULL OR formplant.posi_h = 0 OR
            formplant.qty IS NULL OR formplant.qty = 0 OR
            formplant.area IS NULL OR formplant.area = 0 OR
            formplant.unit IS NULL OR formplant.unit = '' OR
            formplant.date_harvest IS NULL OR
            formplant.system_glow IS NULL OR formplant.system_glow = '' OR
            formplant.water IS NULL OR formplant.water = '' OR
            formplant.water_flow IS NULL OR formplant.water_flow = ''
          )`;
          if (SubStatusForm === "1.1") {
              subStatusSql = `and (${incompleteSql})`;
          } else if (SubStatusForm === "1.2") {
              subStatusSql = `and STR_TO_DATE(formplant.date_harvest, '%Y-%m-%d') between DATE_SUB(CURDATE(), INTERVAL 7 DAY) and CURDATE()`;
          } else if (SubStatusForm === "1.3") {
              subStatusSql = `and STR_TO_DATE(formplant.date_harvest, '%Y-%m-%d') = CURDATE()`;
          } else if (SubStatusForm === "1.4") {
              subStatusSql = `and STR_TO_DATE(formplant.date_harvest, '%Y-%m-%d') < CURDATE()`;
          }
        }

        const TypeDate = (req.body.typeDate == 1) ? "date_success" : (req.body.typeDate == 0) ? "date_plant" : null;
        const StartDate = (new Date(req.body.StartDate).toString() !== "Invalid Date") ? req.body.StartDate : null;
        const EndDate = (new Date(req.body.EndDate).toString() !== "Invalid Date") ? req.body.EndDate : null;
        const OrderBy = (req.body.typeDate == 1) ? "date_success" : "date_plant";
        const Limit = isNaN(parseInt(req.body.limit)) ? null : parseInt(req.body.limit);

        // Ignore admin's assigned station_admin so they can view all stations by default.
        // Fallback to the user's selected station or null (all).
        const adminStation = (req.body.station !== undefined && req.body.station !== null)
            ? (req.body.station && req.body.station !== "0" && req.body.station !== "" ? req.body.station : null)
            : null;

        con.query(
          `
          SELECT fromInsert.*
          FROM formplant ,
          (
            SELECT formplant.id , formplant.state_status , formplant.name_plant , formplant.date_plant ,
            formplant.system_glow , formplant.insect , formplant.generation , formplant.qty , formplant.date_harvest ,
            formplant.date_glow , formplant.posi_w , formplant.posi_h , formplant.area , formplant.unit , formplant.water , formplant.water_flow , formplant.expected_yield , formplant.default_yield ,
              (SELECT COUNT(id) FROM formfertilizer WHERE id_plant = formplant.id) as ctFer,
              (SELECT COUNT(id) FROM formchemical WHERE id_plant = formplant.id) as ctChe,
              (SELECT type_plant FROM plant_list WHERE name = formplant.name_plant LIMIT 1) as type_main,
              (SELECT id_plant FROM success_detail WHERE id_plant = formplant.id and INSTR(id_success , ?) GROUP BY id_plant LIMIT 1) as success_id_plant,
              (
                SELECT acc_farmer.fullname
                FROM acc_farmer
                WHERE acc_farmer.link_user = house.link_user AND register_auth != 2
                ORDER BY date_register DESC , register_auth DESC
                LIMIT 1
              ) as farmer
            FROM formplant ,
              (
                SELECT housefarm.id_farm_house , farmer.link_user, farmer.station
                FROM housefarm ,
                  (
                    SELECT uid_line , link_user, station
                    FROM acc_farmer
                    WHERE ${StatusFarmer !== null ? `register_auth = ${StatusFarmer}` : "(register_auth = 0 OR register_auth = 1)"}
                  ) as farmer
                WHERE housefarm.uid_line = farmer.uid_line or housefarm.link_user = farmer.link_user
              ) as house
            WHERE formplant.id_farm_house = house.id_farm_house
                    ${adminStation ? `and house.station = ?` : ""}
                    ${TypePlant.length == 1 ? `and formplant.name_plant = ?` : ""}
                    ${Submit !== null ? `and formplant.state_status = ${Submit}` : ""}
                    ${subStatusSql}
                    ${(TypeDate !== null && StartDate !== null && EndDate !== null) ? `and ( UNIX_TIMESTAMP(formplant.${TypeDate}) >= UNIX_TIMESTAMP('${StartDate}') and UNIX_TIMESTAMP(formplant.${TypeDate}) <= UNIX_TIMESTAMP('${EndDate}') )` : ""}
            ORDER BY ${OrderBy}
          ) as fromInsert
          WHERE formplant.id = fromInsert.id and ( INSTR(formplant.id , ?) or formplant.id = fromInsert.success_id_plant )
          ORDER BY state_status ASC
          ${(Limit !== null) ? `LIMIT ${Limit}` : ""}
          `,
          adminStation
            ? [TextInsert, adminStation, ...TypePlant, TextInsert]
            : [TextInsert, ...TypePlant, TextInsert],
          (err, listFarm) => {
            if (err) {
              dbpacket.dbErrorReturn(con, err, res);
              console.log("admin select form err", err);
              return;
            }
            con.end();
            res.send(listFarm);
          }
        );
      }
    } catch (err) {
      con.end();
      if (err == "not pass") {
        res.redirect('/api/logout');
      }
    }
  });

  app.get('/api/admin/plant/list', async (req, res) => {
    const username = req.session.user_username;
    const password = req.session.user_password;

    if (username === '' || password === '' || !apifunc.authCsurf("admin", req, res)) {
      res.redirect('/api/logout');
      return;
    }

    let con = Database.createConnection(listDB);

    try {
      const result = await apifunc.auth(con, username, password, res, "admin");
      if (result['result'] === "pass") {
        const { is_variety_name } = req.query;
        let plants;
        if (is_variety_name === "true" || is_variety_name === true) {
          plants = await new Promise((resolve, reject) => {
            con.query(
              `
              SELECT id, name, variety_name, qty_harvest
              FROM plant_list
              WHERE is_use = 1
              ORDER BY name COLLATE utf8mb4_thai_520_w2 ASC;
              `,
              [],
              (err, rows) => {
                if (err) reject(err);
                else resolve(rows);
              }
            );
          });
        } else {
          const adminStation = null;
          plants = await new Promise((resolve, reject) => {
            con.query(
              `
              SELECT id, name, variety_name, qty_harvest,
              (
                SELECT COUNT(name_plant)
                FROM formplant ,
                  (
                    SELECT id_farm_house
                    FROM housefarm ,
                      (
                        SELECT uid_line , link_user
                        FROM acc_farmer
                        WHERE (register_auth = 0 OR register_auth = 1) ${adminStation ? `and station = ?` : ``}
                      ) as farmer
                    WHERE housefarm.uid_line = farmer.uid_line OR housefarm.link_user = farmer.link_user
                  ) as house
                WHERE formplant.name_plant = plant_list.name and house.id_farm_house = formplant.id_farm_house
              ) as count
              FROM plant_list
              WHERE is_use = 1
              ORDER BY name COLLATE utf8mb4_thai_520_w2 ASC;
              `,
              adminStation ? [adminStation] : [],
              (err, rows) => {
                if (err) reject(err);
                else resolve(rows);
              }
            );
          });
        }

        con.end();
        res.send({ plants });
      }
    } catch (err) {
      con.end();
      if (err == "not pass") {
        res.redirect('/api/logout');
      }
    }
  });

  // ─────────────────────────────────────────────────────────────
  // Admin wrappers for AddGapModal & ManagePopup dependencies
  // ─────────────────────────────────────────────────────────────

  app.post('/api/admin/farmer/list', async (req, res) => {
    const username = req.session.user_username;
    const password = req.session.user_password;
    if (!username || !password) { res.redirect('/api/logout'); return; }
    let con = Database.createConnection(listDB);
    try {
      const result = await apifunc.auth(con, username, password, res, "admin");
      if (result['result'] === "pass") {
        const { textSearch = "", station_id = "" } = req.body;
        const Limit = isNaN(parseInt(req.body.limit)) ? null : parseInt(req.body.limit);
        const adminStation = station_id || null;
        if (req.body.approve === 1) {
          con.query(`
            SELECT acc_farmer.id_table, acc_farmer.img, acc_farmer.fullname, acc_farmer.link_user, acc_farmer.date_register,
                   farmer_main.Count, acc_farmer.date_doctor_confirm, acc_farmer.uid_line
            FROM acc_farmer,
            (
              SELECT MAX(date_register) as DateLast, link_user, COUNT(link_user) as Count
              FROM acc_farmer
              WHERE ${adminStation ? "station = ?" : "1=1"} AND register_auth = 1
              GROUP BY link_user
            ) as farmer_main
            WHERE acc_farmer.link_user = farmer_main.link_user
                  AND acc_farmer.date_register = farmer_main.DateLast
                  AND (INSTR(acc_farmer.id_farmer, ?) OR INSTR(acc_farmer.fullname, ?))
            ORDER BY date_register DESC
            ${Limit ? `LIMIT ${Limit}` : ""};
          `,
          adminStation ? [adminStation, textSearch, textSearch] : [textSearch, textSearch],
          (err, rows) => {
            con.end();
            if (!err) res.send(rows);
            else res.send("error auth");
          });
        } else {
          con.query(`
            SELECT id_table, img, fullname, link_user, uid_line, date_register
            FROM acc_farmer
            WHERE ${adminStation ? "station = ? AND" : ""} register_auth = 1
                  AND (INSTR(id_farmer, ?) OR INSTR(fullname, ?))
            ORDER BY date_register DESC
            ${Limit ? `LIMIT ${Limit}` : ""};
          `,
          adminStation ? [adminStation, textSearch, textSearch] : [textSearch, textSearch],
          (err, rows) => {
            con.end();
            if (!err) res.send(rows);
            else res.send("error auth");
          });
        }
      }
    } catch (err) {
      con.end();
      if (err == "not pass") res.redirect('/api/logout');
    }
  });

  app.get('/api/admin/station/:station_id/greenhouse', async (req, res) => {
    const adminUser = req.session.user_username;
    const adminPass = req.session.user_password;

    if (!adminUser || !adminPass) {
      res.redirect('/api/logout');
      return;
    }

    let con = Database.createConnection(listDB);
    try {
      const result = await apifunc.auth(con, adminUser, adminPass, res, "admin");
      if (result['result'] === "pass") {
        const { params: { station_id } } = req;
        const station = await pool.executeQuery(
          `
            SELECT h.id_farm_house , h.name_house , h.uid_line , h.link_user
            FROM acc_farmer ac_f
            LEFT JOIN housefarm h ON h.uid_line = ac_f.uid_line
            WHERE ac_f.station = ? AND h.id_farm_house IS NOT NULL
            GROUP BY h.id_farm_house;
          `,
          [station_id]
        );
        con.end();
        res.send({
          houses: station
        });
      }
    } catch (err) {
      con.end();
      res.redirect('/api/logout');
    }
  });

  app.post('/api/admin/farmhouse/get/HouseList', async (req, res) => {
    const adminUser = req.session.user_username;
    const adminPass = req.session.user_password;
    if (!adminUser || !adminPass) { res.redirect('/api/logout'); return; }
    let con = Database.createConnection(listDB);
    try {
      const result = await apifunc.auth(con, adminUser, adminPass, res, "admin");
      if (result['result'] === "pass") {
        const { id_farmer } = req.body;
        con.query(`
          SELECT id_farm_house, name_house, img_house, location, status
          FROM housefarm
          WHERE link_user = ?
        `, [id_farmer], (err, rows) => {
          con.end();
          if (!err) {
            const list = rows.map(val => {
              val.img_house = val.img_house ? val.img_house.toString() : "";
              return val;
            });
            res.send(list);
          } else {
            res.send("error auth");
          }
        });
      }
    } catch (err) {
      con.end();
      if (err == "not pass") res.redirect('/api/logout');
    }
  });

  app.post('/api/admin/formplant/insert', async (req, res) => {
    const username = req.session.user_username;
    const password = req.session.user_password;
    if (!username || !password) { res.redirect('/api/logout'); return; }
    let con = Database.createConnection(listDB);
    try {
      const result = await apifunc.auth(con, username, password, res, "admin");
      if (result['result'] === "pass") {
        const data = req.body;
        if (!data.id_farmhouse || !data.name_plant || !data.datePlant || !data.dateOut) {
          con.end(); return res.send("missing required fields");
        }
        const valueOrNull = (value) => (value === undefined || value === "" || value === null) ? null : value;
        const dateOrNull = (value) => {
          if (value === undefined || value === "" || value === null) return null;
          if (value.toString().indexOf("#") >= 0) return null;
          const newDate = new Date(value);
          if (newDate.toString() === "Invalid Date") return null;
          return newDate;
        };
        con.query(`INSERT INTO formplant
          (id, id_farm_house, name_plant, generation, date_glow, date_plant, posi_w, posi_h, qty, area, unit, date_harvest, system_glow, water, water_flow, history, insect, qtyInsect, seft, state_status, date_success, expected_yield, default_yield, name_varieties)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, "", ?, ?, ?);
        `, [
          new Date().getTime(), data.id_farmhouse, data.name_plant,
          valueOrNull(data.generetion), dateOrNull(data.dateGlow), new Date(data.datePlant),
          valueOrNull(data.posiW), valueOrNull(data.posiH),
          valueOrNull(data.qty), valueOrNull(data.area), valueOrNull(data.unit), new Date(data.dateOut), valueOrNull(data.system),
          valueOrNull(data.water), valueOrNull(data.waterStep),
          valueOrNull(data.history), valueOrNull(data.insect), valueOrNull(data.qtyInsect),
          valueOrNull(data.seft), valueOrNull(data.expectedYield), valueOrNull(data.defaultYield), valueOrNull(data.name_varieties)
        ], (err) => {
          con.end();
          if (err) { console.log("admin INSERT ERROR =>", err); return res.send("error"); }
          res.send("insert");
        });
      }
    } catch (err) {
      con.end();
      if (err == "not pass") res.redirect('/api/logout');
    }
  });

  app.post('/api/admin/formplant/detail', async (req, res) => {
    try {
        const id_plant = req.body.id_plant;
        if (!id_plant) return res.send({ fertilizers: [], chemicals: [] });
 
        let con = Database.createConnection(listDB);
 
        con.query(
            `SELECT id, name, formula_name, use_is, volume, source, date
             FROM formfertilizer
             WHERE id_plant = ?
             ORDER BY id ASC`,
            [id_plant],
            (err, fertilizers) => {
                if (err) { con.end(); return res.send({ fertilizers: [], chemicals: [] }); }
 
                con.query(
                    `SELECT id, name, formula_name, insect, use_is, rate, volume, date_safe, date, source
                     FROM formchemical
                     WHERE id_plant = ?
                     ORDER BY id ASC`,
                    [id_plant],
                    (err2, chemicals) => {
                        con.end();
                        if (err2) return res.send({ fertilizers, chemicals: [] });
                        res.send({ fertilizers, chemicals });
                    }
                );
            }
        );
    } catch (err) {
        res.send({ fertilizers: [], chemicals: [] });
    }
});

  // NEW: ดึงแผนการปลูก (schedules) + สิ่งที่บันทึกจริง (fertilizers/chemicals) พร้อมกัน
  app.post('/api/admin/formplant/schedules', async (req, res) => {
    try {
      const { id_plant } = req.body;
      if (!id_plant) return res.json({ formData: null, schedulePlans: [], fertilizers: [], chemicals: [] });

      // 1. ดึงข้อมูลหลักของ formplant พร้อมหาศูนย์ (station_id)
      const formResult = await pool.executeQuery(
        `SELECT fp.id, fp.name_plant, fp.date_plant, fp.date_harvest, fp.date_success,
                fp.id_farm_house,
                pl.id AS plant_list_id,
                (
                  SELECT f.station 
                  FROM acc_farmer f 
                  WHERE (f.uid_line = hf.uid_line OR f.link_user = hf.link_user) AND f.register_auth != 2 
                  ORDER BY f.date_register DESC, f.register_auth DESC 
                  LIMIT 1
                ) AS station_id
         FROM formplant fp
         LEFT JOIN plant_list pl ON pl.name = fp.name_plant AND IFNULL(pl.variety_name, '') = IFNULL(fp.name_varieties, '') AND pl.is_use = 1
         LEFT JOIN housefarm hf ON hf.id_farm_house = fp.id_farm_house
         WHERE fp.id = ?
         LIMIT 1`,
        [id_plant]
      );

      const formData = formResult?.[0] || null;
      const plantListId = formData?.plant_list_id || null;
      const stationId = formData?.station_id || null;

      // 2. ดึง schedule plans จาก schedules table ตาม plant_list id และ station_id (ศูนย์)
      let schedulePlans = [];
      if (plantListId) {
        const scheduleResult = await pool.executeQuery(
          `SELECT s.id, s.category, s.title, s.age_plant, s.repeat,
                  IF(s.category = 1,
                    JSON_OBJECT(
                      'name_fertilizer', IFNULL(sdf.fertilizer, ''),
                      'formula_fertilizer', IFNULL(sdf.formula_fertilizer, ''),
                      'volume', IFNULL(sdf.volume, ''),
                      'unit_volume', IFNULL(sdf.unit_volume, ''),
                      'how_use', IFNULL(sdf.how_use, '')
                    ),
                    JSON_OBJECT(
                      'pest', IFNULL(sdd.pest, ''),
                      'chemical', IFNULL(sdd.chemical, ''),
                      'rate', IFNULL(sdd.rate, ''),
                      'how_use', IFNULL(sdd.how_use, ''),
                      'volume', IFNULL(sdd.volume, ''),
                      'unit_volume', IFNULL(sdd.unit_volume, '')
                    )
                  ) AS details
           FROM schedules s
           LEFT JOIN schedules_detail_fertilizer sdf ON sdf.schedule_id = s.id
           LEFT JOIN schedules_detail_disease sdd ON sdd.schedule_id = s.id
           WHERE s.plant_id = ? ${stationId ? "AND (s.station_id = ? OR s.station_id = '' OR s.station_id IS NULL OR s.station_id = '0')" : ""}
           GROUP BY s.id
           ORDER BY s.age_plant ASC, s.repeat ASC`,
          stationId ? [plantListId, stationId] : [plantListId]
        );
        schedulePlans = scheduleResult.map(row => ({
          ...row,
          details: typeof row.details === 'string' ? JSON.parse(row.details) : row.details
        }));
      }

      // 3. ดึง fertilizers ที่บันทึกจริง
      const fertilizers = await pool.executeQuery(
        `SELECT id, name, formula_name, use_is, volume, source, date
         FROM formfertilizer WHERE id_plant = ? ORDER BY id ASC`,
        [id_plant]
      );

      // 4. ดึง chemicals ที่บันทึกจริง
      const chemicals = await pool.executeQuery(
        `SELECT id, name, formula_name, insect, use_is, rate, volume, date_safe, date, source
         FROM formchemical WHERE id_plant = ? ORDER BY id ASC`,
        [id_plant]
      );

      return res.json({ formData, schedulePlans, fertilizers, chemicals });
    } catch (err) {
      console.error('/api/admin/formplant/schedules error:', err);
      return res.json({ formData: null, schedulePlans: [], fertilizers: [], chemicals: [] });
    }
  });

  app.post('/api/admin/formplant/history', async (req, res) => {

    const username = req.session.user_username;
    const password = req.session.user_password;
    if (!username || !password) { res.redirect('/api/logout'); return; }
    let con = Database.createConnection(listDB);
    try {
      const result = await apifunc.auth(con, username, password, res, "admin");
      if (result['result'] === "pass") {
        const QtyDate = await new Promise((resolve) => {
          con.query(`SELECT qty_harvest FROM plant_list WHERE name = ? AND is_use = 1`, [req.body.name_plant_list], (err, result) => resolve(result));
        });
        con.query(`
          SELECT formplant.id , formplant.generation ,
            GROUP_CONCAT(DISTINCT formchemical.insect ORDER BY formchemical.insect ASC) AS insect,
            GROUP_CONCAT(DISTINCT formchemical.insect) AS insect_generation
          FROM formplant
          LEFT JOIN formchemical ON formplant.id = formchemical.id_plant
          WHERE formplant.name_plant = ? AND formplant.id_farm_house = ?
          GROUP BY formplant.id, formplant.generation
          ORDER BY formplant.generation DESC
        `, [req.body.name_plant_list, req.body.id_farmhouse], (err, result) => {
          con.end();
          if (!err) {
            res.send({
              FromHistory: result,
              qtyDate: QtyDate,
              insect: result.length > 0 && result[0]?.insect ? result[0].insect.split(',') : [],
              insect_generation: result.length > 0 && result[0]?.insect_generation ? result[0].insect_generation.split(',') : []
            });
          } else res.send("error auth");
        });
      }
    } catch (err) {
      con.end();
      if (err == "not pass") res.redirect('/api/logout');
    }
  });

  app.post('/api/admin/formplant/edit', async (req, res) => {
    const username = req.session.user_username;
    const password = req.session.user_password;
    if (!username || !password) { res.redirect('/api/logout'); return; }
    let con = Database.createConnection(listDB);
    try {
      const result = await apifunc.auth(con, username, password, res, "admin");
      if (result['result'] === "pass") {
        const admin_id = result['data'].id || 0;
        const { id_plant } = req.body;
        con.query(`
            SELECT ${FORMPLANT_COLUMNS_QUALIFIED}
            FROM formplant
            WHERE formplant.id = ?
            LIMIT 1
        `, [id_plant],
        (err, dataCurrent) => {
            if (err) {
                con.end();
                res.send("error auth");
                return;
            }
            if (!dataCurrent[0]) {
                con.end();
                res.send("not");
                return;
            }

            const data = req.body;
            // รับเฉพาะ field ที่เป็นคอลัมน์จริง (ชื่อ field ถูกนำไปต่อเป็น SET)
            data.dataChange = SafeUpdate.pickFormChanges("formplant", data.dataChange);
            if (!Object.keys(data.dataChange).length) {
                con.end();
                res.send("not");
                return;
            }
            if (dataCurrent[0].state_status === 0 || dataCurrent[0].state_status === 1 || dataCurrent[0].state_status === 2) {
                con.query(`
                INSERT INTO editform 
                    (id_form, id_doctor, id_doctor_edit, because, note, status, type_form, id_admin)
                VALUES 
                    (?, ?, ?, ?, ?, ?, "plant", ?)
            `, [id_plant, "", 0, data.because || "", "", 1, admin_id],
                    async (err, resultEdit) => {
                        if (err) {
                            dbpacket.dbErrorReturn(con, err, res);
                            console.log("insert editform");
                            return;
                        }

                        const { insertId: idEdit } = resultEdit;

                        if (idEdit > 0) {
                            // Auto-calculate date_harvest if plant name, variety name, or planting date is specified/changed
                            const currentPlant = data.dataChange.hasOwnProperty('name_plant') ? data.dataChange.name_plant : dataCurrent[0].name_plant;
                            const currentVariety = data.dataChange.hasOwnProperty('name_varieties') ? data.dataChange.name_varieties : dataCurrent[0].name_varieties;
                            const currentPlantDate = data.dataChange.hasOwnProperty('date_plant') ? data.dataChange.date_plant : dataCurrent[0].date_plant;
                            const currentHarvestDate = dataCurrent[0].date_harvest;

                            const plantChanged = data.dataChange.hasOwnProperty('name_plant');
                            const varietyChanged = data.dataChange.hasOwnProperty('name_varieties');
                            const plantDateChanged = data.dataChange.hasOwnProperty('date_plant');
                            const isHarvestEmpty = !currentHarvestDate || currentHarvestDate === "";

                            if (!data.dataChange.hasOwnProperty('date_harvest') && (plantChanged || varietyChanged || plantDateChanged || isHarvestEmpty) && currentPlant && currentPlantDate) {
                                try {
                                    let qtyResult = null;
                                    // 1. Try matching by specific variety name if it is not empty/hyphen
                                    if (currentVariety && currentVariety !== "" && currentVariety !== "-") {
                                        qtyResult = await new Promise((resolve) => {
                                            con.query(`SELECT qty_harvest FROM plant_list WHERE name = ? AND variety_name = ? AND is_use = 1 LIMIT 1`, [currentPlant, currentVariety], (err, result) => {
                                                if (!err && result.length > 0) resolve(result[0].qty_harvest);
                                                else resolve(null);
                                            });
                                        });
                                    }

                                    // 2. If not found or variety is empty/hyphen, try matching the variety-less entry
                                    if (qtyResult === null) {
                                        qtyResult = await new Promise((resolve) => {
                                            con.query(`SELECT qty_harvest FROM plant_list WHERE name = ? AND (variety_name IS NULL OR variety_name = '' OR variety_name = '-') AND is_use = 1 LIMIT 1`, [currentPlant], (err, result) => {
                                                if (!err && result.length > 0) resolve(result[0].qty_harvest);
                                                else resolve(null);
                                            });
                                        });
                                    }

                                    // 3. Fallback: get the first active entry for this plant name
                                    if (qtyResult === null) {
                                        qtyResult = await new Promise((resolve) => {
                                            con.query(`SELECT qty_harvest FROM plant_list WHERE name = ? AND is_use = 1 LIMIT 1`, [currentPlant], (err, result) => {
                                                if (!err && result.length > 0) resolve(result[0].qty_harvest);
                                                else resolve(null);
                                            });
                                        });
                                    }

                                    if (qtyResult !== null) {
                                        const pDate = new Date(currentPlantDate);
                                        if (!isNaN(pDate.getTime())) {
                                            pDate.setDate(pDate.getDate() + parseInt(qtyResult));
                                            const calculatedHarvestStr = pDate.toISOString().split('T')[0];
                                            data.dataChange.date_harvest = calculatedHarvestStr;
                                        }
                                    }
                                } catch (e) {
                                    console.error("Auto calculate harvest date error:", e);
                                }
                            }

                            const updateDatasWhere = [];
                            const updateDatasParams = [];

                            const insertDetailsEdit = [];
                            const insertDetailsEditParams = [];

                            const edits_content = [];
                            for (const subject in data.dataChange) {
                                updateDatasWhere.push(`${subject.replace(" ", "")} = ?`);
                                updateDatasParams.push(data.dataChange[subject]);

                                const prev = dataCurrent[0][subject];
                                const current = data.dataChange[subject];

                                insertDetailsEdit.push("(? , ? , ? , ?)");
                                insertDetailsEditParams.push([idEdit, subject, prev ?? "", current ?? ""]);

                                edits_content.push({
                                    name: RoyalGapEnv.fields[subject],
                                    prev: prev ?? "",
                                    current: current ?? ""
                                });
                            }

                            const resultDetail = await new Promise((resolve) => {
                                con.query(`
                            INSERT INTO detailedit (id_edit, subject_form, old_content, new_content) 
                            VALUES ${insertDetailsEdit.join(" , ")} 
                        `, insertDetailsEditParams.flat(),
                                    (err) => {
                                        if (err) {
                                            console.log(err);
                                            resolve(false);
                                        }
                                        resolve(true);
                                    });
                            });

                            if (!resultDetail) {
                                await new Promise((resolve) => {
                                    con.query(`DELETE FROM editform WHERE id_edit = ?`, [idEdit], () => resolve(true));
                                });
                                await new Promise((resolve) => {
                                    con.query(`DELETE FROM detailedit WHERE id_edit = ?`, [idEdit], () => resolve(true));
                                });
                                con.end();
                                return res.send("edit");
                            }

                            if (updateDatasWhere.length) {
                                const where = updateDatasWhere.join(" , ");
                                con.query(`
                            UPDATE formplant 
                            SET ${where}
                            WHERE id = ?
                        `, [...updateDatasParams, id_plant],
                                    async (err) => {
                                        if (err) {
                                            dbpacket.dbErrorReturn(con, err, res);
                                            return;
                                        }

                                        try {
                                            const getGreenhouseIdByFromGapID = async (formGapId) => {
                                                const greenhouse = await pool.executeQuery(
                                                    `
                                                        SELECT fp.id_farm_house
                                                        FROM housefarm hf 
                                                        LEFT JOIN formplant fp ON fp.id_farm_house = hf.id_farm_house
                                                        WHERE fp.id = ?
                                                        LIMIT 1
                                                    ` ,
                                                    [formGapId]
                                                );
                                                return greenhouse[0] ? greenhouse[0].id_farm_house : null;
                                            };

                                            const greenhouse_id = await getGreenhouseIdByFromGapID(id_plant);

                                            const { error } = await RoyalGapLine.pushMessageToFarmerByFormID(
                                                id_plant,
                                                pool,
                                                (gapData, { url }) => {
                                                    const { greenhouse_name, plant_name } = gapData || {}
                                                    return MessageLineTemplate.farmerCard({
                                                        theme: "formEdited",
                                                        subtitle: "โดยเจ้าหน้าที่",
                                                        rows: MessageLineTemplate.gapRows(greenhouse_name, plant_name),
                                                        list: {
                                                            label: "รายการที่แก้ไข",
                                                            items: edits_content.map(({ name, prev, current }) => `${name}: ${prev || "-"} → ${current || "-"}`)
                                                        },
                                                        url
                                                    })
                                                },
                                                {
                                                    url: `${RoyalGapEnv.url_line.get_greenhouse}/${greenhouse_id}/${id_plant}/d`
                                                }
                                            );
                                        } catch (e) {
                                            console.error(e);
                                        }
                                        con.end();
                                        res.send("133");
                                    });
                            } else {
                                con.end();
                                res.send("133");
                            }
                        } else {
                            con.end();
                            res.send("error");
                        }
                    });
            } else {
                con.end();
                res.send("not");
            }
        });
      } else {
        con.end();
        res.send("error auth");
      }
    } catch (err) {
      con.end();
      if (err == "not pass") res.redirect('/api/logout');
    }
  });

  app.post('/api/admin/data/list', async (req, res) => {
    const username = req.session.user_username;
    const password = req.session.user_password;
    if (!username || !password) { res.redirect('/api/logout'); return; }
    let con = Database.createConnection(listDB);
    try {
      const result = await apifunc.auth(con, username, password, res, "admin");
      if (result['result'] === "pass") {
        const data = req.body;
        const type_data = (data.type === "plant" ? "plant_list" : data.type === "station" ? "station_list" : data.type === "chemical" ? "chemical_list" : data.type === "pest" ? "pests" : "");
        const Limit = isNaN(parseInt(data.limit)) ? 0 : parseInt(data.limit);
        const StartRow = isNaN(parseInt(data.startRow)) ? 0 : parseInt(data.startRow);
        if (!type_data) { return res.send([]); }
        const columnName = (data.type === "pest" ? "pest_name" : "name");
        con.query(`SELECT ${MASTER_DATA_COLUMNS[type_data]} FROM ${type_data} WHERE INSTR(${columnName}, ?) ORDER BY is_use DESC, ${columnName} ASC LIMIT ${Limit} OFFSET ${StartRow}`,
          [data.textSearch], (err, result) => {
            if (err) { dbpacket.dbErrorReturn(con, err, res); return; }
            con.end();
            res.send(result);
          });
      }
    } catch (err) {
      con.end();
      if (err == "not pass") res.redirect('/api/logout');
    }
  });

	app.post('/api/admin/station/list' , (req , res)=>{
		let con = Database.createConnection(listDB)
		con.connect(( err )=>{
			if (err) {
				dbpacket.dbErrorReturn(con, err, res);
				console.log("connect");
				return 0;
			}

			con.query(`SELECT ${MASTER_DATA_COLUMNS.station_list} FROM station_list WHERE is_use = 1` , (err , result)=>{
				if (err) {
					dbpacket.dbErrorReturn(con, err, res);
					console.log("query");
					return 0
				}
				con.end()
				res.send(result)
			})
		})
	})


  app.post('/api/admin/profile/text/edit' , (req , res)=>{
    let username = req.session.user_username
    let password = req.body.password

    if(username === '' || !apifunc.authCsurf("admin" , req , res)) {
        res.redirect('/api/logout')
        return 0
    }

    let con = Database.createConnection(listDB)

    apifunc.auth(con , username , password , res , "admin").then((result)=>{
      console.log(result)
        const SET = req.body.type === "name" ? "fullname_admin = ?" :
                        req.body.type === "station" ? "station_admin = ?" :
                        req.body.type === "passwordNew" ? "password = ?" : ""
        const newValue = req.body.type === "passwordNew" ? AccountAuth.hashPassword(req.body.value) : req.body.value
        if(SET) {
            con.query(
                `
                UPDATE admin
                SET ${SET}
                WHERE id = ?
                ` , [ newValue , result["data"].id ] , 
                (err , resultEdit) => {
                    if(!err) {
                        if(req.body.type === "passwordNew") {
                            req.session.user_password = AccountAuth.sessionCredential("admin", { ...result["data"], password: newValue })
                        }
                        con.end()
                        res.send("1")
                    } else {
                        con.end()
                        res.send("")
                    }
                }
            )
        } else {
            res.send("")
        }
    }).catch((err)=>{
        if(err == "not pass") {
            con.end()
            res.send('password')
        } else if( err == "connect" ) {
            res.send("")
        }
    })
})

app.post('/api/admin/profile/image/edit' , (req , res)=>{
  let username = req.session.user_username
  let password = req.session.user_password

  if(username === '' || password === '' || !apifunc.authCsurf("admin" , req , res)) {
      res.redirect('/api/logout')
      return 0
  }

  let con = Database.createConnection(listDB)

  apifunc.auth(con , username , password , res , "admin").then((result)=>{
      con.query(
          `
          UPDATE admin
          SET img_admin = ?
          WHERE id = ?
          ` , [ req.body.img , result["data"].id ] , 
          (err , resultEdit) => {
              con.end()
              res.send("1")
          }
      )
  }).catch((err)=>{
      if(err == "not pass") {
          con.end()
          res.redirect('/api/logout')
      } else if( err == "connect" ) {
          res.redirect('/api/logout')
      }
  })
})

app.get('/api/admin/profile/get', (req, res) => {
  let username = req.session.user_username;
  let password = req.session.user_password;

  if(username === '' || password === '' || !apifunc.authCsurf("admin" , req , res)) {
      res.redirect('/api/logout')
      return 0
  }

  let con = Database.createConnection(listDB);

  apifunc.auth(con, username, password, res, "admin", "", { withImage: true })
      .then((result) => {
          con.query(
              `
              SELECT name,id_station, ST_X(location) as lat, ST_Y(location) as lng
              FROM station_list
              WHERE id = ?
              `, [result['data'].station_admin],
              (err, station) => {
                  con.end(); 
                  if (err) {
                      console.error("Database query error:", err);
                      return res.status(500).send("Database error");
                  }
                  
                  const name_station = station[0] ? station[0].name : "Unknown Station";
                  const id_station = station[0] ? station[0].id_station : null;

                  result['data'].img_admin = result['data'].img_admin ? result['data'].img_admin.toString() : null;

                  const responsePayload = {
                      ...result['data'],
                      name_station: name_station,
                      id_station: id_station,
                      lat: station[0] ? station[0].lat : null,
                      lng: station[0] ? station[0].lng : null
                  };

                  res.send(responsePayload);
              }
          );
      })
      .catch((err) => {
          con.end();
          console.error("Authentication error:", err);
          res.redirect('/api/logout');
      });
});


app.post('/api/admin/add', async (req, res) => {
  console.log(req.body);
  
  if (req.body['id'] && req.body['passwordAdNew'] && req.body['passwordAd']) {
      let username = req.session.user_username;
      let password = req.body['passwordAd'];

      if (username === '') {
          res.redirect('/api/logout');
          return;
      }

      let con = Database.createConnection(listDB);

      try {
          let auth = await apifunc.auth(con, username, password, res, "admin");
          if (auth['result'] === "pass") {
              // ตรวจสอบว่า username ซ้ำหรือไม่
              con.query(`
                  SELECT COUNT(*) as count
                  FROM admin 
                  WHERE username = ? AND status_delete = 0
              `, [req.body['id']], (err, result) => {
                  
                  if (err) {
                      dbpacket.dbErrorReturn(con, err, res);
                      console.log("Error checking admin existence");
                      return;
                  }

                  if (result[0].count > 0) {
                      con.end();
                      res.status(400).send("Username already exists");
                      return;
                  }

                  // ทำการ INSERT ข้อมูล
                  con.query(`
                      INSERT INTO admin
                      (
                          username, 
                          password, 
                          img_admin, 
                          station_admin, 
                          status_account, 
                          status_delete,
                          time_online
                      ) 
                      VALUES (?, ?, '', '', 1, 0, "")
                  `, [req.body['id'], AccountAuth.hashPassword(req.body['passwordAdNew'])], (err, result) => {
                      if (err) {
                          dbpacket.dbErrorReturn(con, err, res);
                          console.log("Error inserting admin");
                          return;
                      }
                      con.end();
                      res.send(result.affectedRows.toString());
                  });
              });
          }
      } catch (err) {
          if (err == "not pass") {
              con.end();
              res.send("incorrect");
          }
      }
  } else {
      res.send('error session');
  }
});


  app.post('/api/admin/add/doctor' , async (req , res)=>{
    if(req.body['id_doctor'] && req.body['passwordDT'] && req.body['passwordAd']) {
        
        let username = req.session.user_username;
        let password = req.body['passwordAd'];
    
        if(username === '') {
            res.redirect('/api/logout');
            return;
        }
    
        let con = Database.createConnection(listDB);
    
        try {
            let auth = await apifunc.auth(con , username , password , res , "admin");
            if(auth['result'] === "pass") {
                con.query(`
                    SELECT COUNT(*) as count
                    FROM acc_doctor 
                    WHERE id_doctor = ? AND status_delete = 0
                `, [req.body['id_doctor']], (err, result) => {
                    
                    if(err) {
                        dbpacket.dbErrorReturn(con , err , res);
                        console.log("Error checking doctor existence");
                        return;
                    }

                    if(result[0].count > 0) {
                        con.end();
                        res.status(400).send("Doctor ID already exists");
                        return;
                    } 

                    const { doctor_role , analyst_role , consultant_role , protection_role } = req.body;
                    con.query(`
                        INSERT INTO acc_doctor
                        (
                            fullname_doctor, 
                            id_doctor, 
                            uid_line_doctor, 
                            password_doctor, 
                            img_doctor, 
                            station_doctor, 
                            status_account, 
                            status_delete,
                            time_online,
                            doctor_role,
                            analyst_role,
                            consultant_role,
                            protection_role
                        ) 
                        VALUES ('', ?, '', ?, '', '', 1, 0, "", ?, ?, ?, ?)
                    `, [req.body['id_doctor'], AccountAuth.hashPassword(req.body['passwordDT']), doctor_role, analyst_role, consultant_role, protection_role], 
                    (err, result) => {
                        if(err) {
                            dbpacket.dbErrorReturn(con , err , res);
                            console.log("Error inserting doctor");
                            return;
                        }
                        con.end();
                        res.send(result.affectedRows.toString());
                    });
                });
            }
        } catch (err) {
            if(err == "not pass") {
                con.end();
                res.send("incorrect");
            }
        }
    } else {
        res.send('error session');
    }
});


  app.post('/api/admin/manage/doctor' , async (req,res)=>{
    let username = req.session.user_username
    let password = req.body['password']
  
    if(username === '') {
      res.redirect('/api/logout')
      return 0
    }
  
    let con = Database.createConnection(listDB)
  
    try {
      const auth = await apifunc.auth(con , username , password , res , "admin")
      if(auth['result'] === "pass") {
        if(req.body['id_table'] != undefined && (req.body['status'] === 1 || req.body['status'] === 0) && req.body['type_status']) {
          const type_status = req.body['type_status'] === "status_account" ? "status" : 
                              req.body['type_status'] === "status_delete" ? "delete" : "";
          if(type_status) {
            con.query(
              `
              SELECT id_table_doctor 
              FROM acc_doctor 
              WHERE id_table_doctor = ? and status_delete = 0
              `
              , [ req.body['id_table'] ] , (err , deleteResult) => {
                if(err) {
                  dbpacket.dbErrorReturn(con , err , res)
                  console.log(`select check err`)
                  return 0
                }

                if(deleteResult.length) {
                  const params = type_status === "status" ? 
                      [ req.body['id_table'] , username , req.body['because'] , new Date() , req.body['status'] ] : 
                      [ req.body['id_table'] , username , req.body['because'] , new Date() ]

                  con.query(
                    `
                      INSERT INTO because_${type_status} 
                       (id_table_doctor , id_admin , because_text , role , date ${type_status === "status" ? ", type_status" : ""}) VALUES 
                      (? , ? , ? , 1 , ? ${type_status === "status" ? `, ?` : ""});
                    ` , params ,
                    (err , resultBecause) => {
                      if(err) {
                        dbpacket.dbErrorReturn(con , err , res)
                        console.log("insert change status doctor")
                        return 0
                      }
                      if(resultBecause.affectedRows) {
                        con.query(`
                            UPDATE acc_doctor 
                            SET ${req.body['type_status']} = ? 
                            WHERE id_table_doctor = ? ${type_status === "delete" ? "and status_delete = 0" : ""};` , 
                          [req.body['status'] , req.body['id_table']] , 
                          (err,result)=>{
                            if(err) {
                              dbpacket.dbErrorReturn(con , err , res)
                              console.log(`UPDATE ${type_status} err`)
                              return 0
                            }

                            con.end()
                            res.send("133")
                          })
                      } else {
                        con.end()
                        res.send("because")
                      }
                    }
                  )
                }
                else res.send("delete")
              }
            )
          }
        } else {
          con.end()
          res.send('error ID or status')
        }
      }
    } catch(err) {
      con.end()
      if(err == "not pass") {
        res.send("password")
      }
    }
  })

  // app.post('/api/admin/manage/admin' , async (req,res)=>{
  //   let username = req.session.user_username
  //   let password = req.body['password']
  
  //   if(username === '') {
  //     res.redirect('/api/logout')
  //     return 0
  //   }
  
  //   let con = Database.createConnection(listDB)
  //   console.log(req.body)
  //   try {
  //     const auth = await apifunc.auth(con , username , password , res , "admin")
  //     if(auth['result'] === "pass") {
  //       if(req.body['id'] != undefined && (req.body['status'] === 1 || req.body['status'] === 0) && req.body['type_status']) {
  //         const type_status = req.body['type_status'] === "status_account" ? "status" : 
  //                             req.body['type_status'] === "status_delete" ? "delete" : "";
  //         if(type_status) {
  //           con.query(
  //             `
  //             SELECT id
  //             FROM admin 
  //             WHERE id = ? and status_delete = 0
  //             `
  //             , [ req.body['id'] ] , (err , deleteResult) => {
  //               if(err) {
  //                 dbpacket.dbErrorReturn(con , err , res)
  //                 console.log(`select check err`)
  //                 return 0
  //               }

  //               if(deleteResult.length) {
  //                 const params = type_status === "status" ? 
  //                                 [ req.body['id'] , username , req.body['because'] , new Date() , req.body['status'] ] : 
  //                                 [ req.body['id'] , username , req.body['because'] , new Date() ]

  //                 con.query(
  //                   `
  //                     INSERT INTO because_${type_status} 
  //                    (id_table_doctor , id_admin , because_text , role , date ${type_status === "status" ? ", type_status" : ""}) VALUES 
  //                     (? , ? , ? , 0 , ? ${type_status === "status" ? `, ?` : ""});
  //                   ` , params ,
  //                   (err , resultBecause) => {
  //                     if(err) {
  //                       dbpacket.dbErrorReturn(con , err , res)
  //                       console.log("insert change status admin")
  //                       return 0
  //                     }
  //                     if(resultBecause.affectedRows) {
  //                       con.query(`
  //                           UPDATE admin 
  //                           SET ${req.body['type_status']} = ? 
  //                           WHERE id = ? ${type_status === "delete" ? "and status_delete = 0" : ""};` , 
  //                         [req.body['status'] , req.body['id']] , 
  //                         (err,result)=>{
  //                           if(err) {
  //                             dbpacket.dbErrorReturn(con , err , res)
  //                             console.log(`UPDATE ${type_status} err`)
  //                             return 0
  //                           }

  //                           con.end()
  //                           res.send("133")
  //                         })
  //                     } else {
  //                       con.end()
  //                       res.send("because")
  //                     }
  //                   }
  //                 )
  //               }
  //               else res.send("delete")
  //             }
  //           )
  //         }
  //       } else {
  //         con.end()
  //         res.send('error ID or status')
  //       }
  //     }
  //   } catch(err) {
  //     con.end()
  //     if(err == "not pass") {
  //       res.send("password")
  //     }
  //   }
  // })

  app.post('/api/admin/manage/admin', async (req, res) => {
    let username = req.session.user_username;
    let password = req.body['password'];
  
    if (username === '') {
      res.redirect('/api/logout');
      return;
    }
  
    let con = Database.createConnection(listDB);
    console.log(req.body);
    try {
      const auth = await apifunc.auth(con, username, password, res, "admin");
      if (auth['result'] === "pass") {
        if (req.body['id'] != undefined && (req.body['status'] === 1 || req.body['status'] === 0) && req.body['type_status']) {
          const type_status = req.body['type_status'] === "status_account" ? "status" :
                              req.body['type_status'] === "status_delete" ? "delete" : "";
          if (type_status) {
            con.query(
              `
              SELECT id
              FROM admin 
              WHERE id = ? and status_delete = 0
              `,
              [req.body['id']],
              (err, deleteResult) => {
                if (err) {
                  dbpacket.dbErrorReturn(con, err, res);
                  console.log(`select check err`);
                  return;
                }
  
                if (deleteResult.length) {
                  const params = type_status === "status" ?
                    [req.body['id'], username, req.body['because'], new Date(), req.body['status']] :
                    [req.body['id'], username, req.body['because'], new Date()];
  
                  con.query(
                    `
                      INSERT INTO because_${type_status} 
                      (id_table_doctor, id_admin, because_text, role, date${type_status === "status" ? ", type_status" : ""}) VALUES 
                      (?, ?, ?, 0, ?${type_status === "status" ? `, ?` : ""});
                    `,
                    params,
                    (err, resultBecause) => {
                      if (err) {
                        dbpacket.dbErrorReturn(con, err, res);
                        console.log("insert change status admin");
                        return;
                      }
                      if (resultBecause.affectedRows) {
                        // ตรวจสอบกรณีเปลี่ยน status_delete ให้เป็น 1 (ลบ) ว่าจะไม่ลบ admin ตัวสุดท้าย
                        if (type_status === "delete" && req.body['status'] === 1) {
                          con.query(
                            `SELECT COUNT(*) AS activeCount FROM admin WHERE status_delete = 0`,
                            (err, countResult) => {
                              if (err) {
                                dbpacket.dbErrorReturn(con, err, res);
                                return;
                              }
                              // หากมี active admin เหลือเพียง 1 ตัวและรายการที่เลือกเป็นตัวนั้น ไม่ให้ลบ
                              if (countResult[0].activeCount <= 1) {
                                con.end();
                                res.send("cannot delete last admin");
                                return;
                              } else {
                                con.query(
                                  `
                                    UPDATE admin 
                                    SET ${req.body['type_status']} = ? 
                                    WHERE id = ? and status_delete = 0;
                                  `,
                                  [req.body['status'], req.body['id']],
                                  (err, result) => {
                                    if (err) {
                                      dbpacket.dbErrorReturn(con, err, res);
                                      console.log(`UPDATE ${type_status} err`);
                                      return;
                                    }
                                    con.end();
                                    res.send("133");
                                  }
                                );
                              }
                            }
                          );
                        } else {
                          // กรณีไม่ใช่การลบ (หรือไม่เปลี่ยนเป็น 1) ให้ทำ update ทันที
                          con.query(
                            `
                              UPDATE admin 
                              SET ${req.body['type_status']} = ? 
                              WHERE id = ? ${type_status === "delete" ? "and status_delete = 0" : ""};
                            `,
                            [req.body['status'], req.body['id']],
                            (err, result) => {
                              if (err) {
                                dbpacket.dbErrorReturn(con, err, res);
                                console.log(`UPDATE ${type_status} err`);
                                return;
                              }
                              con.end();
                              res.send("133");
                            }
                          );
                        }
                      } else {
                        con.end();
                        res.send("because");
                      }
                    }
                  );
                } else {
                  res.send("delete");
                }
              }
            );
          }
        } else {
          con.end();
          res.send('error ID or status');
        }
      }
    } catch (err) {
      con.end();
      if (err == "not pass") {
        res.send("password");
      }
    }
  });

  // group page

  app.post('/api/admin/group/gets', async (req, res) => {
    let username = req.session.user_username;
    let password = req.session.user_password;
  
    if (!username || !password) {
      res.redirect('/api/logout');
      return;
    }
  
    let con = Database.createConnection(listDB);
  
    try {
      const auth = await apifunc.auth(con, username, password, res, "admin");
      if (auth['result'] === "pass") {
        const { search } = req.body
        con.query(
          `
          SELECT 
            pc.id,
            pc.safe_days,
            p.pest_name AS pest_name,
            c.name AS chemical_name,
            pl.name AS plant_name,
            pc.status AS status
          FROM pest_chemical AS pc
          INNER JOIN pests AS p ON pc.pest_id = p.pest_id
          INNER JOIN chemical_list AS c ON pc.chemical_id = c.id
          INNER JOIN plant_list AS pl ON pc.plant_id = pl.id
          WHERE p.pest_name LIKE ? OR c.name LIKE ? OR pl.name LIKE ? OR pc.safe_days LIKE ?
          `, [ `%${search}%` , `%${search}%` , `%${search}%` , `%${search}%` ] ,
          (err, results) => {
            if (err) {
              console.error("Database query error:", err);
              con.end();
              res.status(500).json({ error: "Database query failed" });
              return;
            }
  
            if (results.length === 0) {
              console.log("No data found");
              con.end();
              res.status(404).json({ message: "No data found" });
              return;
            }
  
            console.log("Data retrieved successfully:", results);
            con.end();
            res.status(200).json(results); // ส่งข้อมูลกลับไป
          }
        );
      } else {
        res.status(401).json({ error: "Unauthorized access" });
      }
    } catch (err) {
      console.error("Unexpected error:", err);
      con.end();
      res.status(500).json({ error: "Internal server error" });
    }
  });

  app.post('/api/admin/group/get', async (req, res) => {
    let username = req.session.user_username;
    let password = req.session.user_password;
  
    if (!username || !password) {
      res.redirect('/api/logout');
      return;
    }
  
    let con = Database.createConnection(listDB);
  
    try {
      const auth = await apifunc.auth(con, username, password, res, "admin");
      if (auth['result'] === "pass") {
        con.query(
          `
          SELECT 
            pc.id,
            pc.safe_days,
            pc.pest_id as pest_id,
            pc.chemical_id as chemical_id,
            pc.plant_id as plant_id,
            pt.type_pest as type_pest
          FROM pest_chemical AS pc
          LEFT JOIN pests pt ON pt.pest_id = pc.pest_id
          WHERE pc.id = ?
          `,
          [req.body.id] ,
          (err, results) => {
            if (err) {
              console.error("Database query error:", err);
              con.end();
              res.status(500).json({ error: "Database query failed" });
              return;
            }
  
            if (results.length === 0) {
              console.log("No data found");
              con.end();
              res.status(404).json({ message: "No data found" });
              return;
            }
  
            console.log("Data retrieved successfully:", results);
            con.end();
            res.status(200).json(results); // ส่งข้อมูลกลับไป
          }
        );
      } else {
        res.status(401).json({ error: "Unauthorized access" });
      }
    } catch (err) {
      console.error("Unexpected error:", err);
      con.end();
      res.status(500).json({ error: "Internal server error" });
    }
  });

  app.post('/api/admin/group/insert' , async (req , res)=>{
    let username = req.session.user_username
    let password = req.session.user_password
 
    if(username === '' || password === '') {
      res.redirect('/api/logout')
      return 0
    }
    let con = Database.createConnection(listDB)
    try {
      const auth = await apifunc.auth(con , username , password , res , "admin")
      if(auth['result'] === "pass") {
        const pest_id = req.body.pest_id
        const chemical_id = req.body.chemical_id
        const plant_id = req.body.plant_id
        const safe_days = req.body.safe_days
 
        if(pest_id && chemical_id && plant_id && safe_days) {
          con.query(
            `
              INSERT INTO pest_chemical
                ( pest_id , chemical_id , plant_id , safe_days )
              SELECT ? , ? , ? , ?
              WHERE NOT EXISTS (
                  SELECT 1
                  FROM pest_chemical
                  WHERE pest_id = ? AND chemical_id = ? AND plant_id = ?
              )
            `
            , [
                pest_id , chemical_id , plant_id , safe_days ,
                pest_id , chemical_id , plant_id
              ] , (err , dataInsert) => {
              if(err) {
                console.log(err)
                res.send({
                  status : 403,
                  result : "err insert"
                })
              }

              if(dataInsert.affectedRows) {
                const newGroupId = dataInsert.insertId;
                con.query(
                  `
                    UPDATE pest_chemical SET safe_days = ?
                    WHERE chemical_id = ? AND plant_id = ?
                  ` , [ safe_days , chemical_id , plant_id ] ,
                  (err , updateSafeDate) => {
                    con.query(
                      `INSERT INTO log_group (group_id, action_type, editor_id, editor_name, before_data, after_data, because) VALUES (?, 'insert', ?, ?, NULL, ?, '')`,
                      [newGroupId, auth['data'].id, auth['data'].fullname_admin, JSON.stringify({ pest_id, chemical_id, plant_id, safe_days })],
                      () => {
                        con.end()
                        res.send({ status: 200, result: "insert group" })
                      }
                    )
                  }
                )
              } else {
                res.send({
                  status : 409,
                  result : "insert group"
                })
              }
            }
          )
        }
      }
    } catch (err) {
      con.end()
      if(err == "not pass") {
        res.redirect('/api/logout')
      }
    }
  })

  app.post('/api/admin/group/edit' , async (req , res)=>{
    let username = req.session.user_username
    let password = req.session.user_password
 
    if(username === '' || password === '') {
      res.redirect('/api/logout')
      return 0
    }
    let con = Database.createConnection(listDB)
    try {
      const auth = await apifunc.auth(con , username , password , res , "admin")
      if(auth['result'] === "pass") {
        const id = req.body.id
        const pest_id = req.body.pest_id
        const chemical_id = req.body.chemical_id
        const plant_id = req.body.plant_id
        const safe_days = req.body.safe_days
        const because = req.body.because || ""

        if(id && pest_id && chemical_id && plant_id && safe_days) {
          con.query(
            `SELECT pest_id, chemical_id, plant_id, safe_days FROM pest_chemical WHERE id = ?`,
            [id],
            (err, beforeRows) => {
              const beforeData = (err || !beforeRows[0]) ? null : beforeRows[0]
              con.query(
                `
                  UPDATE pest_chemical
                    SET
                      pest_id = ?,
                      chemical_id = ?,
                      plant_id = ?,
                      safe_days = ?
                    WHERE id = ? AND NOT EXISTS (
                      SELECT 1
                      FROM pest_chemical
                      WHERE pest_id = ? AND chemical_id = ? AND plant_id = ? AND NOT id = ?
                    )
                `
                , [
                    pest_id , chemical_id , plant_id , safe_days , id ,
                    pest_id , chemical_id , plant_id , id
                  ] , (err , dataUpdate) => {
                if(err) {
                  console.log(err)
                  res.send({
                    status : 403,
                    result : "err insert"
                  })
                }

                if(dataUpdate.changedRows) {
                  con.query(
                    `
                      UPDATE pest_chemical SET safe_days = ?
                      WHERE chemical_id = ? AND plant_id = ?
                    ` , [ safe_days , chemical_id , plant_id ] ,
                    (err , updateSafeDate) => {
                      con.query(
                        `INSERT INTO log_group (group_id, action_type, editor_id, editor_name, before_data, after_data, because) VALUES (?, 'edit', ?, ?, ?, ?, ?)`,
                        [id, auth['data'].id, auth['data'].fullname_admin, JSON.stringify(beforeData), JSON.stringify({ pest_id, chemical_id, plant_id, safe_days }), because],
                        () => {
                          con.end()
                          res.send({ status: 200, result: "update group" })
                        }
                      )
                    }
                  )
                } else {
                  con.end()
                  if(dataUpdate.affectedRows) {
                    res.send({
                      status : 201,
                      result : "insert group"
                    })
                    return
                  }

                  res.send({
                    status : 409,
                    result : "insert group"
                  })
                }
              })
            }
          )
        }
      }
    } catch (err) {
      con.end()
      if(err == "not pass") {
        res.redirect('/api/logout')
      }
    }
  })

  app.post('/api/admin/group/search/safedate' , async (req , res)=>{
    let username = req.session.user_username
    let password = req.session.user_password
 
    if(username === '' || password === '') {
      res.redirect('/api/logout')
      return 0
    }
    let con = Database.createConnection(listDB)
    try {
      const auth = await apifunc.auth(con , username , password , res , "admin")
      if(auth['result'] === "pass") {
        const chemical_id = req.body.chemical_id
        const plant_id = req.body.plant_id
 
        if(chemical_id && plant_id) {
          con.query(
            `
              SELECT safe_days 
              FROM pest_chemical
              WHERE chemical_id = ? AND plant_id = ?
              LIMIT 1
            `
            , [ chemical_id , plant_id ] , (err , dataSelect) => {
              if(err) {
                con.end()
                res.send({
                  status : 403,
                  result : "err insert"
                })
              }
 
              con.end()
              res.send({
                status : 200,
                data : dataSelect
              })
            }
          )
        } else {
          res.send({
            status : 404,
            data : {}
          })
        }
      }
    } catch (err) {
      con.end()
      if(err == "not pass") {
        res.redirect('/api/logout')
      }
    }
  })

  app.post('/api/admin/manage/group', async (req, res) => {
    let username = req.session.user_username;
    let password = req.body['password'];

    // ตรวจสอบว่าแอดมินเข้าสู่ระบบหรือไม่
    if (username === '') {
        res.redirect('/api/logout');
        return;
    }

    let con = Database.createConnection(listDB);
    console.log(req.body);

    try {
        // ตรวจสอบสิทธิ์แอดมิน
        const auth = await apifunc.auth(con, username, password, res, "admin");
        if (auth['result'] === "pass") {
            let { id, status } = req.body;

            // ตรวจสอบข้อมูลที่ส่งมา
            if (id === undefined || (status !== 0 && status !== 1)) {
                con.end();
                return res.status(400).send({ message: "Invalid ID or status value" });
            }

            // ตรวจสอบว่ามีข้อมูลนี้อยู่หรือไม่
            con.query(
                `SELECT id, status AS oldStatus FROM pest_chemical WHERE id = ?`,
                [id],
                (err, result) => {
                    if (err) {
                        con.end();
                        console.error("Database error:", err);
                        return res.status(500).send({ message: "Database query error" });
                    }

                    if (result.length === 0) {
                        con.end();
                        return res.status(404).send({ message: "ID not found" });
                    }

                    const oldStatus = result[0].oldStatus;

                    // อัปเดตสถานะ
                    con.query(
                        `UPDATE pest_chemical SET status = ? WHERE id = ?`,
                        [status, id],
                        (err, updateResult) => {
                            if (err) {
                                con.end();
                                console.error("Update error:", err);
                                return res.status(500).send({ message: "Update error" });
                            }

                            con.query(
                                `INSERT INTO log_group (group_id, action_type, editor_id, editor_name, before_data, after_data, because) VALUES (?, 'status', ?, ?, ?, ?, '')`,
                                [id, auth['data'].id, auth['data'].fullname_admin, JSON.stringify({ status: oldStatus }), JSON.stringify({ status })],
                                () => {
                                    con.end();
                                    res.send({
                                        message: `Status updated to ${status} successfully`,
                                        id,
                                        newStatus: status,
                                        status: 200
                                    });
                                }
                            );
                        }
                    );
                }
            );
        } else {
            con.end();
            res.send({ message: "password" });
        }
    } catch (err) {
        con.end();
        console.error("Authentication error:", err);
        res.status(500).send({ message: "Authentication error" });
    }
});


  app.post('/api/admin/group/history', async (req, res) => {
    let username = req.session.user_username;
    let password = req.session.user_password;

    if (!username || !password) {
      res.redirect('/api/logout');
      return;
    }

    let con = Database.createConnection(listDB);

    try {
      const auth = await apifunc.auth(con, username, password, res, "admin");
      if (auth['result'] === "pass") {
        const { group_id } = req.body;

        con.query(
          `SELECT
              lg.id,
              lg.action_type,
              lg.editor_name,
              lg.before_data,
              lg.after_data,
              lg.created_at,
              lg.because,
              bp.pest_name AS before_pest_name,
              bc.name AS before_chemical_name,
              bpl.name AS before_plant_name,
              ap.pest_name AS after_pest_name,
              ac.name AS after_chemical_name,
              apl.name AS after_plant_name
          FROM log_group lg
          LEFT JOIN pests bp ON bp.pest_id = JSON_UNQUOTE(JSON_EXTRACT(lg.before_data, '$.pest_id'))
          LEFT JOIN chemical_list bc ON bc.id = JSON_UNQUOTE(JSON_EXTRACT(lg.before_data, '$.chemical_id'))
          LEFT JOIN plant_list bpl ON bpl.id = JSON_UNQUOTE(JSON_EXTRACT(lg.before_data, '$.plant_id'))
          LEFT JOIN pests ap ON ap.pest_id = JSON_UNQUOTE(JSON_EXTRACT(lg.after_data, '$.pest_id'))
          LEFT JOIN chemical_list ac ON ac.id = JSON_UNQUOTE(JSON_EXTRACT(lg.after_data, '$.chemical_id'))
          LEFT JOIN plant_list apl ON apl.id = JSON_UNQUOTE(JSON_EXTRACT(lg.after_data, '$.plant_id'))
          WHERE lg.group_id = ?
          ORDER BY lg.created_at DESC`,
          [group_id],
          (err, results) => {
            con.end();
            if (err) {
              console.error("History query error:", err);
              return res.status(500).json({ status: 500, message: "Database error" });
            }
            const parseJson = (val) => {
              if (!val) return null;
              if (typeof val === 'string') return JSON.parse(val);
              return val;
            };
            res.json({
              status: 200,
              data: results.map(row => ({
                ...row,
                before_data: parseJson(row.before_data),
                after_data: parseJson(row.after_data)
              }))
            });
          }
        );
      } else {
        con.end();
        res.status(401).json({ status: 401, message: "Unauthorized" });
      }
    } catch (err) {
      con.end();
      if (err === "not pass") res.redirect('/api/logout');
    }
  });

// data page
app.post('/api/admin/data/list', async (req, res) => {
  let username = req.session.user_username;
  let password = req.session.user_password;

  if (username === '' || password === '') {
      res.redirect('/api/logout');
      return;
  }

  let con = Database.createConnection(listDB);
  try {
      const auth = await apifunc.auth(con, username, password, res, "admin");
      if (auth['result'] === "pass") {
          let data = req.body;

          const type_data = (
              data.type === "plant" ? "plant_list" :
              data.type === "station" ? "station_list" :
              data.type === "chemical" ? "chemical_list" :
              data.type === "pest" ? "pests" :
              ""
          );

          if (!type_data) {
              res.send([]);
              return;
          }

          const columnName = (data.type === "pest" ? "pest_name" : "name");
          const Limit = isNaN(parseInt(data.limit)) ? 0 : parseInt(data.limit);
          const StartRow = isNaN(parseInt(data.startRow)) ? 0 : parseInt(data.startRow);

          // เงื่อนไขเฉพาะที่มี variety_name
          const tablesWithVariety = ['plant_list']; // สมมติว่าเฉพาะ plant_list มี variety_name

          let groupByClause = tablesWithVariety.includes(type_data)
              ? `GROUP BY ${columnName}, variety_name`
              : `GROUP BY ${columnName}`;

          const query = `
              SELECT ${MASTER_DATA_COLUMNS[type_data]} FROM ${type_data}
              WHERE INSTR(${columnName}, ?)
              ${groupByClause}
              ORDER BY is_use DESC, ${columnName} ASC
              LIMIT ${Limit} OFFSET ${StartRow}
          `;

          con.query(query, [data.textSearch], (err, result) => {
              if (err) {
                  dbpacket.dbErrorReturn(con, err, res);
                  console.log(`SELECT ${type_data} error:`, err);
                  return;
              }
              con.end();
              res.send(result);
          });
      }
  } catch (err) {
      con.end();
      if (err == "not pass") {
          res.redirect('/api/logout');
      }
  }
});


app.post('/api/admin/data/listforgroup', async (req, res) => {
  let username = req.session.user_username;
  let password = req.session.user_password;
 
  if (username === '' || password === '') {
      res.redirect('/api/logout');
      return;
  }
 
  let con = Database.createConnection(listDB);
  try {
      const auth = await apifunc.auth(con, username, password, res, "admin");
      if (auth['result'] === "pass") {
          let data = req.body;
 
          const type_data = (
              data.type === "plant" ? "plant_list" :
              data.type === "station" ? "station_list" :
              data.type === "chemical" ? "chemical_list" :
              data.type === "pest" ? "pests" :
              ""
          );
 
          if (!type_data) {
              res.send([]);
              return;
          }
 
          const columnName = (data.type === "pest" ? "pest_name" : "name");
          const Limit = isNaN(parseInt(data.limit)) ? 0 : parseInt(data.limit);
          const StartRow = isNaN(parseInt(data.startRow)) ? 0 : parseInt(data.startRow);
 
          const query = `
              SELECT ${GROUP_DATA_COLUMNS[type_data]} FROM ${type_data}
              WHERE INSTR(${columnName}, ?)
              GROUP BY ${columnName}
              ORDER BY is_use DESC, ${columnName} ASC
              LIMIT ${Limit} OFFSET ${StartRow}
          `;
 
          con.query(query, [data.textSearch], (err, result) => {
              if (err) {
                  dbpacket.dbErrorReturn(con, err, res);
                  console.log(`SELECT ${type_data} error:`, err);
                  return;
              }
              con.end();
              res.send(result);
          });
      }
  } catch (err) {
      con.end();
      if (err == "not pass") {
          res.redirect('/api/logout');
      }
  }
});


  app.post('/api/admin/data/get' , async (req , res)=>{
    let username = req.session.user_username
    let password = req.session.user_password
  
    if(username === '' || password === '') {
      res.redirect('/api/logout')
      return 0
    }
  
    let con = Database.createConnection(listDB)
  
    try {
      const auth = await apifunc.auth(con , username , password , res , "admin")
      if(auth['result'] === "pass") {
        let data = req.body

        const From = (
          data.type === "station" ? "station_list" : 
          data.type === "plant" ? "plant_list" : 
          data.type === "chemical" ? "chemical_list" : 
          data.type === "pest" ? "pests" : 
          false
        );

        const columnID = (
          data.type === "pest" ? "pest_id" : "id"
        )
        if(From) {
          con.query(
            `
              SELECT ${MASTER_DATA_COLUMNS[From]} FROM ${From} WHERE ${columnID} = ?
            ` 
          , 
          [data.id] ,
          (err , result)=>{
            if (err){
              dbpacket.dbErrorReturn(con , err , res)
              return 0
            };
    
            con.end()
            res.send(result)
          })
        } else {
          con.end()
          res.send("")
        }
      }
    } catch (err) {
      con.end()
      if(err == "not pass") {
        res.redirect('/api/logout')
      }
    }
  })

  app.post('/api/admin/data/insert', async (req, res) => {
    if (req.body.passwordAd && req.body.type) {
        let username = req.session.user_username;
        let password = req.body.passwordAd;

        if (username === '') {
            res.redirect('/api/logout');
            return 0;
        }

        let con = Database.createConnection(listDB);

        try {
            const auth = await apifunc.auth(con, username, password, res, "admin");
            if (auth['result'] === "pass") {
                const data = req.body;
                const From = (
                    data.type === "station" ? "station_list" :
                    data.type === "plant" ? "plant_list" :
                    data.type === "chemical" ? "chemical_list" :
                    data.type === "pest" ? "pests"
                    : ""
                );

                const columnName = (
                    data.type === "pest" ? "pest_name" : "name"
                );

                let checkQuery = `SELECT ${data.type === "pest" ? "pest_id" : "id"} FROM ${From} WHERE ${columnName} = ? `;
                let checkParams = [data.name];

                if (data.type === "plant") {
                    checkQuery += "AND variety_name = ? ";
                    checkParams.push(data.variety_name);
                }

                if (data.type === "station") {
                    checkQuery += "OR id_station = ? ";
                    checkParams.push(data.id_station);
                }

                checkQuery += "AND is_use = 1;";

                con.query(checkQuery, checkParams, (err, result) => {
                    if (!err) {
                        if (!result.length) {
                            if (From) {
                                con.query(
                                    `
                                    INSERT INTO ${From} 
                                    (
                                        ${columnName}, 
                                        is_use 
                                        ${
                                            data.type === "plant" ? ", type_plant , qty_harvest , variety_name" : 
                                            data.type === "station" ? ", location, id_station" : 
                                            data.type === "chemical" ? ", name_formula , how_use , date_safe_list" : 
                                            data.type === "pest" ? ", type_pest" :
                                            ""
                                        }
                                    ) 
                                    VALUES 
                                    (
                                        ?, 
                                        1 
                                        ${
                                            data.type === "plant" ? `, ?, ?, ?` : 
                                            data.type === "station" ? `, POINT(?, ?), ?` : 
                                            data.type === "chemical" ? ", ?, ?, ?" : 
                                            data.type === "pest" ? ", ?" :
                                            ""
                                        }
                                    )
                                    `,
                                    data.type === "plant" ? [data.name, data.type_plant, data.qtyDate, data.variety_name] :
                                    data.type === "station" ? [data.name, data.lat, data.lng, data.id_station] :
                                    data.type === "chemical" ? [data.name, data.name_formula, data.how_use, data.date_safe] :
                                    data.type === "pest" ? [data.name, data.type_pest] : []
                                    ,
                                    (err, insert) => {
                                        if (err) {
                                            dbpacket.dbErrorReturn(con, err, res);
                                            console.log(`insert ${data.type} err`);
                                            return 0;
                                        }

                                        con.end();
                                        res.send(insert.affectedRows.toString());
                                    }
                                );
                            }
                        } else {
                            con.end();
                            if (data.type === "station" && result.some(row => row.id_station === data.id_station)) {
                                res.send("duplicate_id_station");
                            } else {
                                res.send("overflow");
                            }
                        }
                    } else {
                        con.end();
                        res.send('error session');
                        console.log(`select ${From} err`);
                    }
                });
            }
        } catch (err) {
            if (err == "not pass") {
                con.end();
                res.send("incorrect");
            }
        }
    } else {
        res.send('error session');
    }
});

app.post('/api/admin/data/change', async (req, res) => {
  let username = req.session.user_username;
  let password = req.body['password'];

  if (username === '') {
    res.redirect('/api/logout');
    return;
  }

  let con = Database.createConnection(listDB);

  try {
    const auth = await apifunc.auth(con, username, password, res, "admin");
    if (auth['result'] === "pass") {
      const data = req.body;
      const From = (
        data.type === "station" ? "station_list" :
        data.type === "plant"   ? "plant_list"   :
        data.type === "chemical"? "chemical_list":
        data.type === "pest"    ? "pests"        : ""
      );

      const columnName = (data.type === "pest" ? "pest_name" : "name");
      const columnID   = (data.type === "pest" ? "pest_id"   : "id");

      if (From) {
        try {
          let verify = true;

          // ตรวจสอบซ้ำชื่อ เฉพาะ type = station/chemical เท่านั้น (ไม่ตรวจ plant/pest)
          if (
            (data.type === "station" || data.type === "chemical") &&
            data.state_use === 1
          ) {
            verify = await new Promise((resolve, reject) => {
              con.query(
                `SELECT EXISTS (
                  SELECT id
                  FROM ${From} as data_search
                  WHERE data_main.${columnName} = data_search.${columnName}
                  AND data_search.is_use = 1
                ) as verifyStatus
                FROM ${From} as data_main
                WHERE ${columnID} = ?`,
                [data.id_table],
                (err, result) => {
                  if (err) reject(err);
                  else resolve(!result[0].verifyStatus);
                }
              );
            });
          }

          if (verify) {
            con.query(
              `UPDATE ${From} SET is_use = ? WHERE ${columnID} = ?;`,
              [data.state_use, data.id_table],
              (err, result) => {
                if (err) {
                  con.end();
                  res.send("");
                } else {
                  if (From === "station" && result.changedRows) {
                    con.query(
                      `SELECT name FROM station_list WHERE id = ?`,
                      [data.id_table],
                      (err, result2) => {
                        if (!err) {
                          con.end();
                          sendNotifyToDoctor(
                            0,
                            data.id_table,
                            `${result2[0].name} ถูก${data.state_use ? "เปิด" : "ปิด"}`
                          );
                        }
                      }
                    );
                  } else {
                    con.end();
                  }
                  res.send("133");
                }
              }
            );
          } else {
            con.end();
            res.send("over");
          }
        } catch (err) {
          con.end();
          res.send("");
        }
      } else {
        res.send("no");
      }
    }
  } catch (err) {
    con.end();
    if (err == "not pass") {
      res.send("password");
    }
  }
});


  app.post('/api/admin/data/edit' , async (req , res)=>{
    let username = req.session.user_username
    let password = req.body['password']
  
    if(username === '') {
      res.redirect('/api/logout')
      return 0
    }
  
    let con = Database.createConnection(listDB)
  
    try {
      const auth = await apifunc.auth(con , username , password , res , "admin")
      if(auth['result'] === "pass") {
        const data = req.body
        const From = (
          data.type === "station" ? "station_list" :
          data.type === "plant" ? "plant_list" :
          data.type === "chemical" ? "chemical_list" :
          data.type === "pest" ? "pests"
          : ""
        );

        const columnName = (
          data.type === "pest" ? "pest_name" : "name"
        );

        if(From) {
          try {
            // หน้าเว็บส่ง name มาเสมอ ส่วนตาราง pests ใช้คอลัมน์ pest_name
            const changes = { ...(data.update || {}) }
            if (From === "pests" && "name" in changes) {
              changes.pest_name = changes.name
              delete changes.name
            }
            // ชื่อคอลัมน์ต้องอยู่ใน whitelist และค่าทุกตัวส่งเป็น parameter (กัน SQL injection)
            const set = SafeUpdate.buildSet(From, changes)
            const newName = changes[columnName]
            const columnID = SafeUpdate.primaryKey(From)

            const verify = newName ? await new Promise((resole , reject)=> {
              con.query(
                `
                SELECT (
                  SELECT EXISTS (
                    SELECT ${columnID}
                    FROM ${From}
                    WHERE ${From}.${columnName} = ? and ${From}.is_use = 1
                  )
                ) as verifyStatus
                `
                ,[ SafeUpdate.cleanValue(newName) ], (err , result)=>{
                if(err) reject("")
                else resole(!result[0].verifyStatus)
              })
            }) : true

            if(verify) {
              con.query(
                `
                UPDATE ${From}
                SET ${set.sql}
                WHERE ${columnID} = ?;
                `
                , [ ...set.params , data.id_table ] , (err , result)=>{
                if(err) {
                  con.end()
                  res.send("")
                } else {
                  con.end()
                  res.send("133")
                } 
              })
            } else {
              con.end()
              res.send("over")
            }
          } catch(err) {
            con.end()
            res.send("")
          }
        } else res.send("no")
      } 
    } catch (err) {
      con.end()
      if(err == "not pass") {
        res.send("password")
      }
    }
  })

  app.post('/api/admin/google/maps/get' , async (req , res)=>{
    let username = req.session.user_username
    let password = req.session.user_password
  
    if(username === '' || password === '') {
      res.redirect('/api/logout')
      return 0
    }
  
    let con = Database.createConnection(listDB)

    try {
        const auth = await apifunc.auth(con , username , password , res , "admin")
        con.end() // เดิมไม่ปิด connection (รั่วทุกครั้งที่เรียก)
        if(auth['result'] === "pass") {
            try {
              // รับเฉพาะลิงก์ Google Maps (กัน SSRF) ดู core/mapsLink.js
              res.send(await MapsLink.fetchMapsPage(req.body.link))
            } catch(e) {
              res.send('{}')
            }
            // https.get(req.query.link , (resLink)=>{
            //     console.log(resLink)
            //     res.send(resLink.rawHeaders)
            // })
        }
    } catch (err) {
      con.end()
      if(err == "not pass") {
        res.redirect('/api/logout')
      }
    }
})
  
  app.post('/api/admin/delete' , (req , res)=>{
    let timeoutSession = 20
    if(req.body['ID'] &&
        req.session.checkDelete['value'] === process.env.KEY_SESSION + "delete" && 
        new Date().getTime() - req.session.checkDelete['time'] <= timeoutSession &&
        (req.hostname == HOST_CHECK || !HOST_CHECK)) {
      
      delete req.session.checkDelete
  
      let username = req.session.user_username
      let password = req.session.user_password
  
      if(username === '' || password === '') {
        res.redirect('/api/logout')
        return 0
      }
  
      let con = Database.createConnection(listDB)
  
      apifunc.auth(con , username , password , res , "admin").then((result)=>{
        if(result['result'] === "pass") {
          con.query(`UPDATE admin SET status_delete = 1 WHERE id=?` , [req.body['ID']] , (err , result)=>{
            if(err) {
              dbpacket.dbErrorReturn(con , err , res)
              return 0
            }
      
            con.end()
            res.send('1')
          })
        }
  
      }).catch((err)=>{
        con.end()
        if(err == "not pass") {
          res.redirect('/api/logout')
        }
      })
    }
    
    else {
      delete req.session.checkDelete
      res.send('error session')
    }
  
  })

  // check Login
  app.all('/api/admin/auth', async (req, res) => {
    // เช็คการเข้าสู่ระบบจริงๆ
    let username = req.session.user_username ?? req.body['username'] ?? '';
    let password = req.session.user_password ?? req.body['password'] ?? '';

    if (username === '' || password === '') {
        res.redirect('/api/logout');
        return;
    }

    let con = Database.createConnection(listDB);

    try {
        let auth = await apifunc.auth(con, username, password, res, "admin");

        // ตรวจสอบว่าผลลัพธ์เป็น "pass" และมีข้อมูลของบัญชี
        if (auth['result'] === "pass" && auth['data']) {
            let status_account = auth['data']['status_account'];
            let status_delete = auth['data']['status_delete'];

            // ถ้าบัญชีถูกปิดใช้งานหรือถูกลบ -> ไม่อนุญาตให้เข้าสู่ระบบ
            if (status_account == 0 || status_delete == 1) {
                con.end();
                res.send('account_disabled');  // ส่งข้อความแจ้งเตือนให้ผู้ใช้
                return;
            }

            // บัญชีปกติ สามารถเข้าสู่ระบบได้
            // login ครั้งแรก / เปลี่ยนบัญชี → เปลี่ยน session ID (กัน session fixation)
            await SessionLogin.rotateOnLogin(req, "admin", auth['data'].id);
            req.session.role_primary = "admin";
            req.session.admin_id = auth['data'].id;
            req.session.user_username = username;
            req.session.user_password = AccountAuth.sessionCredential("admin", auth['data']);
            // req.session.user_doctor = "666";
            // req.session.pass_doctor = "666";
            req.session.tokenSession = apifunc.getTokenCsurf(req);

            con.end();
            res.send('1'); // ส่งค่ากลับแจ้งว่าเข้าสู่ระบบสำเร็จ
        } else {
            con.end();
            res.redirect('/api/logout');
        }
    } catch (err) {
        con.end();
        res.redirect('/api/logout');
    }
});

  
  app.post('/api/admin/farmhouse/locations', async (req, res) => {
    let username = req.session.user_username;
    let password = req.session.user_password;
    if (!username || !password) { return res.status(401).send("Unauthorized"); }
    
    let con = Database.createConnection(listDB);
    try {
        const auth = await apifunc.auth(con, username, password, res, "admin");
        if (auth['result'] === "pass") {
            const { station, plant_type, yield_range, disease_status } = req.body;
            let query = `
                SELECT 
                  h.id_farm_house, h.name_house, 
                  ST_X(h.location) as lat, ST_Y(h.location) as lng, 
                  f.station as station_id,
                  (SELECT name FROM station_list WHERE id = f.station) as station_name,
                  fp.id as formplant_id,
                  fp.name_plant, fp.state_status, fp.expected_yield,
                  (SELECT report_text FROM report_detail WHERE id_plant = fp.id AND is_read = 0 LIMIT 1) as disease
                FROM housefarm h
                LEFT JOIN acc_farmer f ON h.link_user = f.link_user
                INNER JOIN formplant fp ON h.id_farm_house = fp.id_farm_house
                WHERE h.location IS NOT NULL AND fp.state_status IN (0, 1)
            `;
            let params = [];
            if (station) {
                query += " AND (SELECT name FROM station_list WHERE id = f.station) = ?";
                params.push(station);
            }
            if (plant_type) {
                query += " AND fp.name_plant = ?";
                params.push(plant_type);
            }
            
            con.query(query, params, (err, result) => {
                con.end();
                if (err) {
                    console.log(err);
                    return res.status(500).send("Database error");
                }
                
                // Group by greenhouse
                const grouped = {};
                result.forEach(row => {
                    let pass = true;
                    if (yield_range) {
                        let y = row.expected_yield || 0;
                        if (yield_range === 'low' && y >= 1000) pass = false;
                        if (yield_range === 'mid' && (y < 1000 || y > 5000)) pass = false;
                        if (yield_range === 'high' && y <= 5000) pass = false;
                    }
                    if (disease_status) {
                        let hasDisease = row.disease != null;
                        if (disease_status === 'none' && hasDisease) pass = false;
                        if (disease_status === 'found' && !hasDisease) pass = false;
                    }
                    if (!pass) return;

                    if (!grouped[row.id_farm_house]) {
                        grouped[row.id_farm_house] = {
                            id: row.id_farm_house,
                            position: [row.lat, row.lng],
                            name: row.name_house,
                            station: row.station_name || 'ไม่ทราบศูนย์',
                            plants: [],
                            hasDisease: false,
                            totalAmount: 0
                        };
                    }
                    const g = grouped[row.id_farm_house];
                    g.plants.push({
                        name: row.name_plant || '-',
                        disease: row.disease || '-',
                        amount: parseFloat(row.expected_yield || 0),
                        status: row.state_status === 0 ? 'กำลังปลูก' : 'ตรวจสอบผลผลิต',
                        formplant_id: row.formplant_id
                    });
                    if (row.disease) g.hasDisease = true;
                    g.totalAmount += parseFloat(row.expected_yield || 0);
                });

                const pins = Object.values(grouped).map(g => ({
                    ...g,
                    status: g.hasDisease ? 'red' : 'green'
                }));
                
                res.json(pins);
            });
        }
    } catch (err) {
        con.end();
        res.status(401).send("Unauthorized");
    }
  });

  // === Dashboard: แปลงที่ยังไม่กรอกข้อมูลการใช้ปุ๋ย/สารเคมีตามแผนการปลูก ===
  app.post('/api/admin/dashboard/overdue-plots', async (req, res) => {
      let username = req.session.user_username;
      let password = req.session.user_password;
      if (!username || !password) { return res.status(401).send("Unauthorized"); }

      let con = Database.createConnection(listDB);
      try {
          const auth = await apifunc.auth(con, username, password, res, "admin");
          if (auth['result'] === "pass") {
              const { station } = req.body;

              let query = `
                  SELECT 
                      fp.id AS formplant_id,
                      hf.id_farm_house,
                      hf.name_house,
                      fp.name_plant,
                      s.title AS schedule_title,
                      s.category,
                      s.age_plant,
                      fp.date_plant,
                      DATE_ADD(fp.date_plant, INTERVAL s.age_plant DAY) AS due_date,
                      DATEDIFF(CURDATE(), DATE_ADD(fp.date_plant, INTERVAL s.age_plant DAY)) AS overdue_days,
                      IF(st.id IS NOT NULL, 1, 0) AS is_filled,
                      (SELECT name FROM station_list WHERE id = af.station) as station_name
                  FROM formplant fp
                  INNER JOIN housefarm hf ON fp.id_farm_house = hf.id_farm_house
                  INNER JOIN acc_farmer af ON (hf.uid_line = af.uid_line OR hf.link_user = af.link_user)
                  INNER JOIN plant_list pl ON fp.name_plant = pl.name AND IFNULL(pl.variety_name, '') = IFNULL(fp.name_varieties, '') AND pl.is_use = 1
                  INNER JOIN schedules s ON s.plant_id = pl.id AND s.station_id = af.station
                  LEFT JOIN schedule_tracking st ON st.formplant_id = fp.id AND st.schedule_id = s.id
                  WHERE 
                      (fp.state_status = 0 OR fp.state_status = 1)
                      AND DATE(DATE_ADD(fp.date_plant, INTERVAL s.age_plant DAY)) <= CURDATE()
                      AND st.id IS NULL
              `;
              
              let params = [];
              if (station) {
                  query += " AND (SELECT name FROM station_list WHERE id = af.station) = ?";
                  params.push(station);
              }
              
              query += ` GROUP BY fp.id, s.id ORDER BY overdue_days DESC`;

              con.query(query, params, (err, result) => {
                  con.end();
                  if (err) {
                      console.log('Dashboard overdue-plots error:', err);
                      return res.json([]);
                  }

                  const plots = result.map(row => ({
                      id: row.formplant_id,
                      id_farm_house: row.id_farm_house,
                      name: row.name_house || '-',
                      type: row.name_plant || '-',
                      schedule_title: row.schedule_title || '-',
                      category: row.category, // 1=ปุ๋ย, 2=สารเคมี
                      overdue: row.overdue_days || 0,
                      is_filled: row.is_filled === 1,
                      station: row.station_name || 'ไม่ทราบศูนย์'
                  }));

                  res.json(plots);
              });
          }
      } catch (err) {
          con.end();
          res.status(401).send("Unauthorized");
      }
  });

  // === Dashboard: ประมาณการผลผลิต (รวมจากแต่ละใบ GAP ตามชนิดพืช + เดือน/ปีเก็บเกี่ยว) ===
  app.post('/api/admin/dashboard/production', async (req, res) => {
      let username = req.session.user_username;
      let password = req.session.user_password;
      if (!username || !password) { return res.status(401).send("Unauthorized"); }

      let con = Database.createConnection(listDB);
      try {
          const auth = await apifunc.auth(con, username, password, res, "admin");
          if (auth['result'] === "pass") {
              const { station, month, year } = req.body; // month: 0-indexed, year: พ.ศ.

              // แปลง พ.ศ. เป็น ค.ศ.
              const yearCE = year ? year - 543 : new Date().getFullYear();
              // month 0-indexed → 1-indexed สำหรับ SQL
              const monthSQL = month !== undefined && month !== null ? month + 1 : (new Date().getMonth() + 1);

              let query = `
                  SELECT 
                      fp.name_plant AS type,
                      SUM(IFNULL(fp.expected_yield, 0)) AS amount,
                      COUNT(fp.id) AS plot_count,
                      (SELECT name FROM station_list WHERE id = af.station) as station_name
                  FROM formplant fp
                  INNER JOIN housefarm hf ON fp.id_farm_house = hf.id_farm_house
                  INNER JOIN acc_farmer af ON (hf.uid_line = af.uid_line OR hf.link_user = af.link_user)
                  WHERE 
                      (fp.state_status = 0 OR fp.state_status = 1)
                      AND MONTH(fp.date_harvest) = ?
                      AND YEAR(fp.date_harvest) = ?
              `;
              
              let params = [monthSQL, yearCE];
              query += ` GROUP BY fp.name_plant, af.station`;

              con.query(query, params, (err, result) => {
                  con.end();
                  if (err) {
                      console.log('Dashboard production error:', err);
                      return res.json([]);
                  }

                  const production = result.map(row => ({
                      type: row.type || '-',
                      amount: Number(row.amount) || 0,
                      plot_count: row.plot_count || 0,
                      station_name: row.station_name
                  }));

                  res.json(production);
              });
          }
      } catch (err) {
          con.end();
          res.status(401).send("Unauthorized");
      }
  });

  app.get('/api/logout' , (req , res) => {
    req.session.destroy()
    res.send('')
  })
// report page
app.post('/api/admin/report/list', async(req, res) => {
  let username = req.session.user_username
  let password = req.session.user_password

  if(username === '' || password === '') {
    res.redirect('/api/logout')
    return 0
  }

  let con = Database.createConnection(listDB)

  try {
    const auth = await apifunc.auth(con , username , password , res , "admin")
    if(auth['result'] === "pass") {
      const { search, station_id } = req.body
      const hasStation = station_id && station_id !== "";

    // ดึงข้อมูลเกษตรกรและพืชใน station
    const farmerQuery = `
                    SELECT
                        acc_farmer.station,
                        COUNT(DISTINCT acc_farmer.uid_line) AS total_farmers,
                        COUNT(DISTINCT formplant.id_farm_house) AS total_plants,
                        GROUP_CONCAT(DISTINCT formplant.name_plant SEPARATOR ', ') AS plants,
                        CONCAT(
                            '[',
                            GROUP_CONCAT(
                                DISTINCT CONCAT(
                                    '{"plantName":"', subquery.name_plant, '",' ,
                                    '"id":"', subquery.id, '",' ,
                                    '"farmersCount":', subquery.total_qty, '}'
                                )
                            ),
                            ']'
                        ) AS plantDetails
                    FROM acc_farmer
                    LEFT JOIN housefarm ON acc_farmer.uid_line = housefarm.uid_line
                    LEFT JOIN formplant ON housefarm.id_farm_house = formplant.id_farm_house
                    LEFT JOIN (
                        SELECT
                            formplant.id,
                            formplant.name_plant,
                            COUNT(formplant.name_plant) AS total_qty,
                            id_farm_house
                        FROM formplant
                        WHERE (formplant.state_status = 1 OR formplant.state_status = 0)
                        GROUP BY id_farm_house , formplant.name_plant
                    ) AS subquery ON housefarm.id_farm_house = subquery.id_farm_house
                    WHERE 1=1 ${hasStation ? "AND acc_farmer.station = ?" : ""} 
                    AND (formplant.name_plant LIKE ?)
                    GROUP BY acc_farmer.station;
                `;
 
                con.query(farmerQuery, hasStation ? [station_id, `%${search}%`] : [`%${search}%`], (err, farmerStatistics) => {
                      if (err) {
                          console.error('Error fetching farmer statistics:', err);
                          res.status(500).json({ status: "error", message: "Database query error" });
                          return;
                      }
 
                      console.log('Farmer Statistics:', farmerStatistics);
 
                      // ดึงรายชื่อหมอพืช (เฉพาะที่ doctor_role = 1)
                      const doctorQuery = `
                      SELECT id_doctor, fullname_doctor, station_doctor, 'หมอพืช' AS role
                      FROM acc_doctor
                      WHERE 1=1 ${hasStation ? "AND station_doctor = ?" : ""} 
                      AND doctor_role = 1
                      AND (fullname_doctor LIKE ? OR 'หมอพืช' LIKE ?);
                  `;

                    con.query(doctorQuery, hasStation ? [station_id, `%${search}%`, `%${search}%`] : [`%${search}%`, `%${search}%`], (err, doctors) => {
                        if (err) {
                            console.error('Error fetching doctor data:', err);
                            res.status(500).json({ status: "error", message: "Database query error" });
                            return;
                        }

                        console.log('Doctors:', doctors);

                        // ดึงรายชื่อที่ปรึกษาเกษตรกร (เฉพาะที่ consultant_role = 1)
                        const consultantQuery = `
                            SELECT id_doctor, fullname_doctor, station_doctor, 'ที่ปรึกษาเกษตรกร' AS role
                            FROM acc_doctor
                            WHERE 1=1 ${hasStation ? "AND station_doctor = ?" : ""} 
                            AND consultant_role = 1
                            AND (fullname_doctor LIKE ? OR 'ที่ปรึกษาเกษตรกร' LIKE ?);
                        `;

                        con.query(consultantQuery, hasStation ? [station_id, `%${search}%`, `%${search}%`] : [`%${search}%`, `%${search}%`], (err, consultants) => {
                            if (err) {
                                console.error('Error fetching consultant data:', err);
                                res.status(500).json({ status: "error", message: "Database query error" });
                                return;
                            }
 
                              console.log('Consultants:', consultants);
 
                              // ส่งผลลัพธ์กลับไป
                              res.status(200).json({
                                  status: "success",
                                  data: {
                                      farmerStatistics: hasStation ? farmerStatistics.map((stat) => ({
                                          station: stat.station,
                                          totalFarmers: stat.total_farmers,
                                          totalPlants: stat.total_plants,
                                          plants: stat.plants,
                                          plantDetails: JSON.parse(stat.plantDetails || "[]").reduce((prev, curr) => {
                                              const indexFind = prev.findIndex(({ plantName }) => plantName === curr["plantName"]);
                                              if (indexFind >= 0) {
                                                  prev[indexFind]["farmersCount"] += curr["farmersCount"];
                                              } else {
                                                  prev.push({
                                                      plantName: curr["plantName"],
                                                      farmersCount: curr["farmersCount"]
                                                  });
                                              }
                                              return prev;
                                          }, []),
                                      })) : [
                                          farmerStatistics.reduce((acc, stat) => {
                                              acc.totalFarmers += stat.total_farmers || 0;
                                              acc.totalPlants += stat.total_plants || 0;
                                              const details = JSON.parse(stat.plantDetails || "[]");
                                              details.forEach(curr => {
                                                  const indexFind = acc.plantDetails.findIndex(({ plantName }) => plantName === curr["plantName"]);
                                                  if (indexFind >= 0) {
                                                      acc.plantDetails[indexFind]["farmersCount"] += curr["farmersCount"];
                                                  } else {
                                                      acc.plantDetails.push({
                                                          plantName: curr["plantName"],
                                                          farmersCount: curr["farmersCount"]
                                                      });
                                                  }
                                              });
                                              return acc;
                                          }, { totalFarmers: 0, totalPlants: 0, plantDetails: [] })
                                      ],
                                      doctors,
                                      consultants,
                                  },
                              });
                          });
                      });
                  });
              }
      } catch (error) {
          console.error("Unexpected error:", error);
          res.status(500).json({ status: "error", message: "Internal Server Error" });
      }
  });

  app.post('/api/admin/statistic/get', async (req, res) => {
    let username = req.session.user_username;
    let password = req.session.user_password;
  
    if (username === '' || password === '') {
      res.redirect('/api/logout');
      return;
    }
  
    let con = Database.createConnection(listDB);
  
    try {
      const auth = await apifunc.auth(con, username, password, res, "admin");
      if (auth['result'] === "pass") {
        const { search, duration, station_id } = req.body;
        const hasStation = station_id && station_id !== "";
        const queryParams = hasStation ? [search, station_id] : [search];

        con.query(
          `SELECT 
              p.pest_id,
              p.pest_name,
              p.type_pest,
              COUNT(CASE WHEN fc.date >= DATE_SUB(NOW(), INTERVAL 1 WEEK) THEN fc.pest_id END) AS total_1_week,
              COUNT(CASE WHEN fc.date >= DATE_SUB(NOW(), INTERVAL 1 MONTH) THEN fc.pest_id END) AS total_1_month,
              COUNT(CASE WHEN fc.date >= DATE_SUB(NOW(), INTERVAL 3 MONTH) THEN fc.pest_id END) AS total_3_months,
              COUNT(CASE WHEN fc.date >= DATE_SUB(NOW(), INTERVAL 6 MONTH) THEN fc.pest_id END) AS total_6_months,
              COUNT(CASE WHEN fc.date >= DATE_SUB(NOW(), INTERVAL 1 YEAR) THEN fc.pest_id END) AS total_1_year,
              GROUP_CONCAT(DISTINCT fp.name_plant SEPARATOR ', ') AS name_plants
            FROM formchemical fc
            LEFT JOIN pests p ON fc.insect = p.pest_name
            LEFT JOIN formplant fp ON fc.id_plant = fp.id
            LEFT JOIN housefarm hf ON fp.id_farm_house = hf.id_farm_house 
            LEFT JOIN acc_farmer af ON hf.uid_line = af.uid_line
            WHERE INSTR( p.pest_name , ? )
            ${hasStation ? "AND af.station = ?" : ""}
            GROUP BY fc.insect
            LIMIT 25;`, queryParams,
          (err, result) => {
            if (err) {
              dbpacket.dbErrorReturn(con, err, res);
              return;
            }
  
            con.end();
            res.send(result); 
          }
        );
      }
    } catch (err) {
      con.end();
      if (err == "not pass") {
        res.redirect('/api/logout');
      }
    }
  });

  app.post('/api/admin/chemical_pest/get', async (req, res) => {
    let username = req.session.user_username;
    let password = req.session.user_password;

    if (!username || !password) {
        res.redirect('/api/logout');
        return;
    }

    let con = Database.createConnection(listDB);

    try {
        const auth = await apifunc.auth(con, username, password, res, "admin");
        if (auth['result'] === "pass") {
            con.query(
                `
                SELECT 
                    pc.pest_id AS pest_id,
                    pc.chemical_id AS chemical_id,
                    p.pest_name AS pest_name,
                    c.name AS chemical_name,
                    c.name_formula AS chemical_formula
                FROM pest_chemical AS pc
                LEFT JOIN pests AS p ON p.pest_id = pc.pest_id
                LEFT JOIN chemical_list AS c ON c.id = pc.chemical_id
                WHERE pc.pest_id = ? AND pc.status = 1
                `, 
                [req.body.pest_id], 
                (err, results) => {
                    if (err) {
                        console.error("Database query error:", err);
                        con.end();
                        res.status(500).json({ error: "Database query failed" });
                        return;
                    }

                    if (results.length === 0) {
                        console.log("No data found");
                        con.end();
                        res.status(404).json({ message: "No data found" });
                        return;
                    }

                    // กรองข้อมูล: ถ้า name และ name_formula ซ้ำกันให้ใช้แค่ name
                    const uniqueChemicalNames = new Set();
                    results.forEach(item => {
                        if (!uniqueChemicalNames.has(item.chemical_name)) {
                            uniqueChemicalNames.add(item.chemical_name);
                        }
                    });

                    // แปลงเป็น string พร้อมส่งไปยัง frontend
                    const chemicalNames = Array.from(uniqueChemicalNames).join(", ");

                    console.log("Data retrieved successfully:", chemicalNames);
                    con.end();
                    res.status(200).send({ chemical_used: chemicalNames });
                }
            );
        } else {
            res.status(401).json({ error: "Unauthorized access" });
        }
    } catch (err) {
        console.error("Unexpected error:", err);
        con.end();
        res.status(500).json({ error: "Internal server error" });
    }
});

// app.post('/api/admin/sendNotifyreport/get', async (req, res) => {
//     console.log(" Raw body received:", req.body);
//     console.log(" selectedData:", req.body.selectedData);
//     console.log(" minCount:", req.body.minCount);
   
//     let username = req.session.user_username;
//     let password = req.session.user_password;
 
//     if (!username || !password) {
//         res.redirect('/api/logout');
//         return;
//     }
 
//     let con = Database.createConnection(listDB);
//     console.log("Received selectedData:", req.body.selectedData);
//     console.log("Received minCount:", req.body.minCount);
 
//     try {
//         const auth = await apifunc.auth(con, username, password, res, "admin");
//         if (auth['result'] === "pass") {
//             const { selectedData, minCount } = req.body;
 
//             // บันทึกค่า minCount ลงในตาราง statistic
//             con.query(
//                 `
//                 INSERT INTO statistic (role, count_day ,id_role)
//                 VALUES (?,?,?)
//                 ON DUPLICATE KEY UPDATE count_day = VALUES(count_day)
//                 `,
//                 ["admin" , minCount , auth['data']['id']],
//                 (err) => {
//                     if (err) {
//                         console.error("Database error:", err);
//                         dbpacket.dbErrorReturn(con, err, res);
//                         return;
//                     }
//                 }
//             );
 
//             // ดึง uid_line ของ acc_farmer ที่เกี่ยวข้อง
//             con.query(
//                 `SELECT
//                     af.uid_line
//                  FROM formchemical fc
//                  LEFT JOIN pests p ON fc.insect = p.pest_name
//                  LEFT JOIN formplant fp ON fc.id_plant = fp.id
//                  LEFT JOIN housefarm hf ON fp.id_farm_house = hf.id_farm_house
//                  LEFT JOIN acc_farmer af ON hf.uid_line = af.uid_line
//                  WHERE af.station = ?
//                  LIMIT 25;`, [auth['data']['station_admin']],
//                 (err, result) => {
//                     if (err) {
//                         dbpacket.dbErrorReturn(con, err, res);
//                         return;
//                     }
 
//                     try {
//                         console.log("Query Result:", result);
//                         let uid = result.map(row => row.uid_line);
//                         let textSend = selectedData.map(item =>
//                             `พืช: ${item.name_plants}\n` +
//                             `ศัตรูพืชที่พบ: ${item.pest_name}\n` +
//                             `จำนวน: ${item.count}\n` +
//                             `สารเคมีที่ใช้: ${item.chemical_used || "-"}`
//                         ).join("\n\n");
 
//                         console.log("UIDs to send:", uid);
//                         console.log("Text to send:", textSend);
 
//                         // ส่งข้อความแจ้งเตือนไปยัง acc_farmer
//                         RoyalGapLine.multicast([...(new Set(uid))], { type: "text", text: textSend });
//                     } catch (e) {
//                         console.error("Error sending Line message:", e);
//                     }
 
//                     con.end();
//                     res.send(result);
//                 }
//             );
//         }
//     } catch (err) {
//         con.end();
//         if (err == "not pass") {
//             res.redirect('/api/logout');
//         }
//     }
// });
 
	app.post('/api/admin/sendNotifyreport/get', async (req, res) => {
		console.log("Raw body received:", JSON.stringify(req.body, null, 2));
	
		let username = req.session.user_username;
		let password = req.session.user_password;
	
		if (!username || !password) {
			res.redirect('/api/logout');
			return;
		}
	
		let con = Database.createConnection(listDB);
		console.log("Received selectedData:", req.body.selectedData);
		console.log("Received minCount:", req.body.minCount);
	
		try {
			const auth = await apifunc.auth(con, username, password, res, "admin");
			if (auth['result'] === "pass") {
				const { selectedData, minCount } = req.body;
	
				// บันทึกค่า minCount ลงในตาราง statistic
				con.query(
					`INSERT INTO statistic (role, count_day, id_role)
					VALUES (?, ?, ?)
					ON DUPLICATE KEY UPDATE count_day = VALUES(count_day)`,
					["admin", minCount, auth['data']['id']],
					(err) => {
						if (err) {
							console.error("Database error while inserting minCount:", err);
							dbpacket.dbErrorReturn(con, err, res);
							return;
						}
					}
				);
	
				// ดึงข้อมูล uid_line ของ acc_farmer
				con.query(
					`SELECT af.uid_line
					FROM formchemical fc
					LEFT JOIN pests p ON fc.insect = p.pest_name
					LEFT JOIN formplant fp ON fc.id_plant = fp.id
					LEFT JOIN housefarm hf ON fp.id_farm_house = hf.id_farm_house
					LEFT JOIN acc_farmer af ON hf.uid_line = af.uid_line
					WHERE af.station = ?
					LIMIT 25;`,
					[auth['data']['station_admin']],
					async (err, result) => { // ใช้ async เพราะต้อง fetch chemical data
						if (err) {
							console.error("Database error while retrieving farmers:", err);
							dbpacket.dbErrorReturn(con, err, res);
							return;
						}
	
						try {
							console.log("✅ Query Result (Farmers):", result);
							let uid = result.map(row => row.uid_line);
	
							// **ดึงข้อมูลสารเคมีของแต่ละ pest_id**
							for (let item in selectedData) {
								selectedData[item]["chemical_used"] = await new Promise((resolve) => {
									con.query(
										`
										SELECT 
											pc.pest_id AS pest_id,
											pc.chemical_id AS chemical_id,
											p.pest_name AS pest_name,
											c.name AS chemical_name,
											c.name_formula AS chemical_formula
										FROM pest_chemical AS pc
										LEFT JOIN pests AS p ON p.pest_id = pc.pest_id
										LEFT JOIN chemical_list AS c ON c.id = pc.chemical_id
										WHERE pc.pest_id = ? AND pc.status = 1
										`, 
										[selectedData[item].id], 
										(err, results) => {
											if (err) {
												console.error("Database query error:", err);
												con.end();
												res.status(500).json({ error: "Database query failed" });
												return;
											}
						
											if (results.length === 0) {
												console.log("No data found");
												con.end();
												res.status(404).json({ message: "No data found" });
												return;
											}
						
											// กรองข้อมูล: ถ้า name และ name_formula ซ้ำกันให้ใช้แค่ name
											const uniqueChemicalNames = new Set();
											results.forEach(item => {
												if (!uniqueChemicalNames.has(item.chemical_name)) {
													uniqueChemicalNames.add(item.chemical_name);
												}
											});
						
											// แปลงเป็น string พร้อมส่งไปยัง frontend
											const chemicalNames = Array.from(uniqueChemicalNames).join(", ");
						
											resolve(chemicalNames)
										}
									);
								})
								console.log(`🔍 Retrieved Chemical for Pest ${item.pest_name} (ID: ${item.pest_id}):`, item.chemical_used);
							}
	
							//  **สร้างข้อความแจ้งเตือน**
							let textSend = selectedData.map(item =>
							`📢 ประกาศ: ขณะนี้ตรวจพบโรคพืช/ศัตรูพืช ${item.pest_name} ${item.count}จำนวน ระบาดในพื้นที่\n` +
							`ขอเตือนเกษตรกรที่ปลูก ${item.name_plants}\n` +
							`ถ้าพบว่าเป็น ${item.pest_name} ให้ใช้สารเคมี ${item.chemical_used} กำจัด`
						).join("\n\n");
	
							const uidSend = [...(new Set(uid))]
							console.log("📢 UIDs to send:", uidSend);
							console.log("📨 Text Message to Send:\n", textSend);
	
							//  **ส่งข้อความแจ้งเตือน**
							con.end();
							MessageLineTemplate.sendPestAlert(RoyalGapLine, uidSend, selectedData)
								.catch((e) => console.error("Error sending Line message:", e.originalError?.response?.data || e.message));
	
						} catch (e) {
						con.end();
						console.error("Error sending Line message:", e);
						}
						res.send(result);
					}
				);
			}
		} catch (err) {
			con.end();
			console.error("❌ Authentication or unexpected error:", err);
			if (err == "not pass") {
				res.redirect('/api/logout');
			}
		}
	});

	// gapv3
	app.get('/api/admin/user-access-logs' , async (req , res)=>{
		let username = req.session.user_username
		let password = req.session.user_password
		
		if(username === '' || password === '') {
			res.redirect('/api/logout')
			return 0
		}
	
		let con = Database.createConnection(listDB)
	
		try {
			const auth = await apifunc.auth(con , username , password , res , "admin")
			if(auth['result'] === "pass") {
				con.end()

				const { station_id , user_type , st , et } = req.query

				const user_mapping = {
					table : "",
					table_id : "",
					fullname : ""
				}
				const arr_where = []
				const arr_params = []

				switch(Number(user_type)) {
					case RoyalGapEnv.access_type.doctor :
						user_mapping.table = "acc_doctor u"
						user_mapping.table_id = "u.id_table_doctor"
						user_mapping.fullname = "u.fullname_doctor"
						station_id && arr_where.push("u.station_doctor = ?") && arr_params.push(station_id)
						break;
					case RoyalGapEnv.access_type.farmer :
						user_mapping.table = "acc_farmer u"
						user_mapping.table_id = "u.id_table"
						user_mapping.fullname = "u.fullname"
						station_id && arr_where.push("u.station = ?") && arr_params.push(station_id)
						break;
				}

				arr_where.push("ual.user_type = ?")
				arr_params.push(user_type)

				if (!user_mapping.table || !user_mapping.table_id || !user_mapping.fullname) {
					return res.status(400).json({
						status: "error",
						message: "Invalid user type"
					})
				}

				try {
					const user_access_logs = await pool.executeQuery(
						`
							SELECT 
                CONCAT(ual.user_id , ual.user_type) as id,
								${user_mapping.table_id} AS user_id , 
								${user_mapping.fullname} AS fullname , 
								(
									SELECT access_date
									FROM user_access_logs ual2
									WHERE ual2.user_id = ual.user_id AND ual2.user_type = ual.user_type
									ORDER BY ual2.access_date DESC
									LIMIT 1
								) as access_date ,
								COUNT(*) AS total_access
							FROM user_access_logs ual
							LEFT JOIN ${user_mapping.table} ON ual.user_id = ${user_mapping.table_id}
							WHERE ${arr_where.join(" AND ")} AND ual.access_date BETWEEN ? AND ?
							GROUP BY ual.user_id , ual.user_type
							ORDER BY ual.access_date DESC
						`,
						[...arr_params , new Date(Number(st)) , new Date(Number(et))]
					)

          const count_access_date = await pool.executeQuery(
            `
              SELECT ual.access_date , COUNT(*) as access_date_count
              FROM user_access_logs ual
              LEFT JOIN ${user_mapping.table} ON ual.user_id = ${user_mapping.table_id}
							WHERE ${arr_where.join(" AND ")} AND ual.access_date BETWEEN ? AND ?
              GROUP BY ual.access_date
              ORDER BY ual.access_date ASC
            `,
            [...arr_params , new Date(Number(st)) , new Date(Number(et))]
          )

					return res.status(200).json({
						status: "success",
						user_access_logs: user_access_logs,
            chart_access_logs : count_access_date
					})
				} catch (error) {
					console.error("Error fetching user access logs:", error);
					return res.status(500).json({
						status: "error",
						message: "Database query error"
					});
				}
			}
		} catch (err) {
			con.end()
			if(err == "not pass") {
				res.redirect('/api/logout')
			}
		}
	})

	app.get('/api/admin/admin-access-logs', async (req, res) => {
		let username = req.session.user_username
		let password = req.session.user_password

		if (!username || !password) {
			res.redirect('/api/logout')
			return
		}

		let con = Database.createConnection(listDB)

		try {
			const auth = await apifunc.auth(con, username, password, res, "admin")
			if (auth['result'] === "pass") {
				con.end()

				const { st, et } = req.query

				try {
					const admin_access_logs = await pool.executeQuery(
						`SELECT
							a.id,
							a.fullname_admin AS fullname,
							MAX(l.date) AS access_date,
							COUNT(l.id) AS total_access
						FROM log_admin l
						JOIN admin a ON a.id = l.admin_id
						WHERE l.date BETWEEN ? AND ?
						GROUP BY a.id, a.fullname_admin
						ORDER BY total_access DESC`,
						[new Date(Number(st)), new Date(Number(et))]
					)

					const chart_access_logs = await pool.executeQuery(
						`SELECT
							DATE(date) AS access_date,
							COUNT(DISTINCT admin_id) AS access_date_count
						FROM log_admin
						WHERE date BETWEEN ? AND ?
						GROUP BY DATE(date)
						ORDER BY access_date ASC`,
						[new Date(Number(st)), new Date(Number(et))]
					)

					return res.status(200).json({
						status: "success",
						admin_access_logs,
						chart_access_logs
					})
				} catch (error) {
					console.error("Error fetching admin access logs:", error)
					return res.status(500).json({ status: "error", message: "Database query error" })
				}
			}
		} catch (err) {
			con.end()
			if (err == "not pass") res.redirect('/api/logout')
		}
	})

	// activity log: one user's page views and clicks (docs/superpowers/specs/2026-12-08-activity-log-design.md)
	app.post('/api/admin/activity/get', async (req, res) => {
		let username = req.session.user_username
		let password = req.session.user_password

		if (!username || !password) {
			res.redirect('/api/logout')
			return
		}

		let con = Database.createConnection(listDB)

		try {
			const auth = await apifunc.auth(con, username, password, res, "admin")
			if (auth['result'] === "pass") {
				con.end()

				const { user_type, user_id, st, et, page } = req.body || {}
				const toDate = (value) => new Date(typeof value === "string" && isNaN(Number(value)) ? value : Number(value))
				const start = toDate(st)
				const end = toDate(et)
				const userType = Number(user_type)
				const userId = Number(user_id)

				if (![1, 2, 3].includes(userType) || !Number.isInteger(userId) || isNaN(start) || isNaN(end)) {
					return res.status(400).json({ status: "error", message: "Invalid parameters" })
				}

				try {
					const rows = await queryTimeline(
						(sql, params) => pool.executeQuery(sql, params),
						{ user_type: userType, user_id: userId, st: start, et: end, page: Math.max(0, Number(page) || 0) }
					)
					return res.status(200).json({ status: "success", rows, hasMore: rows.length === TIMELINE_PAGE })
				} catch (error) {
					console.error("Error fetching activity timeline:", error)
					return res.status(500).json({ status: "error", message: "Database query error" })
				}
			}
		} catch (err) {
			con.end()
			if (err == "not pass") res.redirect('/api/logout')
		}
	})

	const sendNotifyToDoctor = async (id_table , stationSend , msg) => {
		let con = Database.createConnection(listDB)
		con.connect( async ( err )=>{
			if(!err) {
				const Uid_line_send = await new Promise( async (resole , reject)=>{
					const uid_send = new Array
					await new Promise( async (resole , reject)=>{
						const ObjectProfile = await new Promise((resole , reject)=>{
							con.query(
								`
								SELECT uid_line_doctor
								FROM acc_doctor
								WHERE station_doctor = ? and status_account = 1 and status_delete = 0
								` , [stationSend] , 
								(err , doctor) => {
									resole(doctor)
								}
							)
						})
						if(ObjectProfile.length > 0) {
							const List_uid = ObjectProfile.map((val)=>val.uid_line_doctor).filter((val)=>val)
							uid_send.push(...List_uid)
						}
						resole("")
					})
					resole(new Set(uid_send))
				})
				con.query(
					`
					INSERT notify_doctor 
					(id_table_farmer , id_read , notify , station ) VALUES (? , ? , ? , ? )
					` , [id_table , '{}' , msg , stationSend] , 
					(err , result) => {
						con.end()
					}
				)
				
				socket.to(`notify-${stationSend}`).emit("update")
				if(Uid_line_send.size != 0) {
					line.multicast([...Uid_line_send] , {type : "text" , text : `${msg}`})
						.catch(e=>{})
				}
			}
		})
	}

  // Helper to resolve greenhouse ID by form GAP ID
  const getGreenhouseIdByFromGapID = async (formGapId) => {
      const greenhouse = await pool.executeQuery(
          `
              SELECT fp.id_farm_house
              FROM housefarm hf 
              LEFT JOIN formplant fp ON fp.id_farm_house = hf.id_farm_house
              WHERE fp.id = ?
              LIMIT 1
          ` ,
          [formGapId]
      )
      return greenhouse[0].id_farm_house
  }

  // --- Admin duplicate of Doctor GAP Detail APIs ---

  app.get('/api/admin/form/get/detail', async (req, res) => {
      let adminUsername = req.session.user_username;
      let adminPassword = req.session.user_password;

      if (!adminUsername || !adminPassword || !apifunc.authCsurf("admin", req, res)) {
          res.redirect('/api/logout');
          return 0;
      }

      let con = Database.createConnection(listDB);

      try {
          const result = await apifunc.auth(con, adminUsername, adminPassword, res, "admin");
          if (result['result'] === "pass") {
              const TypeForm = (req.query.type === '0') ? "plant" : (req.query.type === '1') ? "fertilizer" : "chemical";
              const subjectWhereID = (req.query.type === '0') ? "id" : (req.query.type === '1') ? "id_plant" : "id_plant";

              con.query(
                  `
                  SELECT ${FORM_DETAIL_COLUMNS[`form${TypeForm}`]} ,
                  (
                      SELECT COUNT(status)
                      FROM editform
                      WHERE status = 0 and type_form = ? and id_form = form${TypeForm}.id
                  ) as countStatus
                  FROM form${TypeForm}
                  WHERE ${subjectWhereID} = ?
                  ` , [TypeForm, req.query.id_form],
                  async (err, forms) => {
                      if (err) {
                          dbpacket.dbErrorReturn(con, err, res);
                          console.log("select form");
                      }

                      const formsData = []

                      if (!forms.length) {
                          con.end()
                          res.send(formsData)
                      }

                      forms.forEach(async (form) => {
                          const userData = req.query.type === '0' ? await new Promise((resolve) => {
                              con.query(
                                  `
                                      SELECT id_table as id_farmer , fullname as fullname
                                      FROM acc_farmer , 
                                      (
                                          SELECT link_user
                                          FROM housefarm
                                          WHERE id_farm_house = ?
                                      ) as house
                                      WHERE acc_farmer.link_user = house.link_user
                                      ORDER BY date_register
                                      LIMIT 1
                                  ` , [form.id_farm_house],
                                  (err, users) => {
                                      if (err) {
                                          dbpacket.dbErrorReturn(con, err, res);
                                          console.log("select user");
                                      }

                                      resolve(users[0] || {})
                                  }
                              )
                          }) : {}

                          const plantData = req.query.type === '0' ? await new Promise((resolve) => {
                              con.query(
                                  `
                                      SELECT type_plant as type_main
                                      FROM plant_list
                                      WHERE name = ?
                                      LIMIT 1
                                  ` , [form.name_plant],
                                  (err, plants) => {
                                      if (err) {
                                          dbpacket.dbErrorReturn(con, err, res);
                                          console.log("select user");
                                      }

                                      resolve(plants[0] || {})
                                  }
                              )
                          }) : {}

                          const houseFarmData = req.query.type === '0' ? await new Promise((resolve) => {
                              con.query(
                                  `
                                      SELECT location as location_house
                                      FROM housefarm
                                      WHERE id_farm_house = ?
                                      LIMIT 1
                                  ` , [form.id_farm_house],
                                  (err, houseFarm) => {
                                      if (err) {
                                          dbpacket.dbErrorReturn(con, err, res);
                                          console.log("select house");
                                      }

                                      resolve(houseFarm[0] || {})
                                  }
                              )
                          }) : {}

                          formsData.push({
                              ...form,
                              ...userData,
                              ...plantData,
                              ...houseFarmData
                          })

                          if (forms.length === formsData.length) {
                              con.end()
                              res.send(formsData)
                          }
                      })

                  }
              )
          }
      } catch (err) {
          con.end()
          if (err == "not pass") {
              res.redirect('/api/logout')
          }
      }
  })

  app.get('/api/admin/form/get/sensor', async (req, res) => {
      let adminUsername = req.session.user_username;
      let adminPassword = req.session.user_password;
      if (!adminUsername || !adminPassword || !apifunc.authCsurf("admin", req, res)) {
          res.redirect('/api/logout');
          return 0;
      }

      const { houseFarm } = req.query;
      if (!houseFarm) return res.status(400).json({ error: "missing_param", message: "houseFarm is required" });

      const sql = `
          SELECT swh.greenhouse_id, swh.device_id, swh.status, swh.create_timestamp
          FROM sensor_weather_greenhouse swh
          WHERE swh.greenhouse_id = ?
          LIMIT 1;
      `;
      const [rows] = await pool.executeQuery(sql, [houseFarm]);

      if (Array.isArray(rows)) {
          if (!rows.length) return res.status(404).json({ error: "not_found", message: `ไม่พบข้อมูล greenhouse_id: ${houseFarm}` });
          return res.json(rows[0]);
      } else if (rows) {
          return res.json(rows);
      } else {
          return res.status(404).json({ error: "not_found", message: `ไม่พบข้อมูล greenhouse_id: ${houseFarm}` });
      }
  });

  app.get('/api/admin/form/get/farmer', async (req, res) => {
      let username = req.session.user_username;
      let password = req.session.user_password;

      if (username === '' || password === '' || !apifunc.authCsurf("admin", req, res)) {
          res.redirect('/api/logout')
          return 0
      }

      let con = Database.createConnection(listDB)

      try {
          const result = await apifunc.auth(con, username, password, res, "admin")
          if (result['result'] === "pass") {
              con.query(
                  `
                  SELECT acc_farmer.id_farmer , acc_farmer.fullname , acc_farmer.img , acc_farmer.tel_number ,
                      acc_farmer.date_register , acc_farmer.date_doctor_confirm , acc_farmer.text_location , acc_farmer.location
                  FROM acc_farmer ,
                      (
                          SELECT link_user
                          FROM housefarm , 
                          (
                              SELECT id_farm_house
                              FROM formplant
                              WHERE id = ?
                          ) as plant
                          WHERE housefarm.id_farm_house = plant.id_farm_house
                      ) as house
                  WHERE acc_farmer.link_user = house.link_user AND register_auth != 2
                  ORDER BY date_register DESC , register_auth DESC
                  LIMIT 1
                  ` , [req.query.id_form],
                  (err, result) => {
                      if (err) {
                          dbpacket.dbErrorReturn(con, err, res);
                          console.log("get profile");
                          return 0;
                      }

                      result.map(val => {
                          val.img = val.img.toString()
                          return val
                      })
                      con.end()
                      res.send(result)
                  }
              )
          }
      } catch (err) {
          con.end()
          if (err == "not pass") {
              res.redirect('/api/logout')
          }
      }
  })

  app.get('/api/admin/form/manage/get', async (req, res) => {
      let adminUsername = req.session.user_username;
      let adminPassword = req.session.user_password;

      if (!adminUsername || !adminPassword || !apifunc.authCsurf("admin", req, res)) {
          res.redirect('/api/logout')
          return 0
      }

      let con = Database.createConnection(listDB)

      try {
          const result = await apifunc.auth(con, adminUsername, adminPassword, res, "admin")
          if (result['result'] === "pass") {
              const TypePage = req.query.typePage === "success_detail" || req.query.typePage === "report_detail" || req.query.typePage === "check_form_detail" || req.query.typePage === "check_plant_detail" ?
                  req.query.typePage : "";

              const Order = req.query.typePage === "success_detail" ? "date_of_doctor DESC"
                  : req.query.typePage === "report_detail" ? "date_report"
                      : "date_check";

              if (TypePage) {
                  con.query(
                      `
                          SELECT ${MANAGE_DETAIL_COLUMNS[TypePage]} , 
                          (
                              IF(${TypePage}.id_admin != 0 AND ${TypePage}.id_admin IS NOT NULL,
                                  (SELECT fullname_admin FROM admin WHERE id = ${TypePage}.id_admin),
                                  (SELECT fullname_doctor FROM acc_doctor WHERE id_table_doctor = ${TypePage}.id_table_doctor)
                              )
                          ) as name_doctor ,
                          (
                              IF(${TypePage}.id_admin != 0 AND ${TypePage}.id_admin IS NOT NULL,
                                  (SELECT username FROM admin WHERE id = ${TypePage}.id_admin),
                                  (SELECT id_doctor FROM acc_doctor WHERE id_table_doctor = ${TypePage}.id_table_doctor)
                              )
                          ) as id_doctor ,
                          (
                              IF(${TypePage}.id_admin != 0 AND ${TypePage}.id_admin IS NOT NULL,
                                  (${TypePage}.id_admin = ?),
                                  (FALSE)
                              )
                          ) as check_doctor
                          FROM ${TypePage}
                          WHERE id_plant = ?
                          ORDER BY ${Order}
                      ` , [result.data.id, req.query.id_plant],
                      (err, result) => {
                          if (err) {
                              dbpacket.dbErrorReturn(con, err, res);
                              console.log("get manage");
                              return 0;
                          }

                          if (TypePage === "success_detail" || TypePage === "check_plant_detail") {
                              con.query(
                                  `
                                  SELECT 
                                  ${TypePage === "success_detail" ?
                                      `
                                      (
                                          SELECT EXISTS (
                                              SELECT id
                                              FROM check_plant_detail
                                              WHERE id_plant = ? and state_check = 0
                                              LIMIT 1
                                          )
                                      ) as check_plant_before 
                                      , 
                                      (
                                          SELECT EXISTS (
                                              SELECT id
                                              FROM check_plant_detail
                                              WHERE id_plant = ? and state_check = 1
                                              LIMIT 1
                                          )
                                      ) as check_plant_after ,
                                      (
                                          SELECT EXISTS (
                                              SELECT id
                                              FROM success_detail
                                              WHERE id_plant = ? and type_success = 1
                                              LIMIT 1
                                          )
                                      ) as Check_success_after
                                      ` :
                                      TypePage === "check_plant_detail" ?
                                          `
                                      (
                                          SELECT EXISTS (
                                              SELECT id
                                              FROM success_detail
                                              WHERE id_plant = ? and type_success = 0
                                              LIMIT 1
                                          )
                                      ) as check_success_before 
                                      , 
                                      (
                                          SELECT EXISTS (
                                              SELECT id
                                              FROM success_detail
                                              WHERE id_plant = ? and type_success = 1
                                              LIMIT 1
                                          )
                                      ) as check_success_after ,
                                      (
                                          SELECT EXISTS (
                                              SELECT id
                                              FROM check_plant_detail
                                              WHERE id_plant = ? and state_check = 1
                                              LIMIT 1
                                          )
                                      ) as check_plant_after
                                      `
                                          : ""
                                  }
                                  ` , [req.query.id_plant, req.query.id_plant, req.query.id_plant],
                                  (err, optionCheck) => {
                                      if (err) {
                                          dbpacket.dbErrorReturn(con, err, res);
                                          console.log("get manage");
                                          return 0;
                                      }

                                      con.end()
                                      res.send({
                                          list: result,
                                          option: optionCheck
                                      })
                                  }
                              )
                          } else {
                              con.end()
                              res.send({
                                  list: result,
                                  option: []
                              })
                          }
                      }
                  )
              }
          }
      } catch (err) {
          con.end()
          if (err == "not pass") {
              res.redirect('/api/logout')
          }
      }
  })

  app.get('/api/admin/name', (req, res) => {
      let adminUsername = req.session.user_username;
      let adminPassword = req.session.user_password;

      if (!adminUsername || !adminPassword || !apifunc.authCsurf("admin", req, res)) {
          res.redirect('/api/logout')
          return 0
      }

      let con = Database.createConnection(listDB)

      apifunc.auth(con, adminUsername, adminPassword, res, "admin").then((result) => {
          con.end()
          res.send(result['data'].fullname)
      }).catch((err) => {
          con.end()
          res.redirect('/api/logout')
      })
  })

  app.post('/api/admin/form/export', async (req, res) => {
      let adminUsername = req.session.user_username;
      let adminPassword = req.session.user_password;

      if (!adminUsername || !adminPassword || !apifunc.authCsurf("admin", req, res)) {
          res.redirect('/api/logout')
          return 0
      }

      let con = Database.createConnection(listDB)

      try {
          const result = await apifunc.auth(con, adminUsername, adminPassword, res, "admin")
          if (result['result'] === "pass") {
              const TextInsert = req.body.textInput ?? "";
              const TypePlant = req.body.typePlant ? [req.body.typePlant] : [];
              const Submit = [0, 1, 2, "0", "1", "2"].includes(req.body.statusForm) ? parseInt(req.body.statusForm) : null;
              const StatusFarmer = [0, 1, "0", "1"].includes(req.body.statusFarmer) ? parseInt(req.body.statusFarmer) : null;

              const TypeDate = (req.body.typeDate == 1) ? "date_success" : (req.body.typeDate == 0) ? "date_plant" : null;
              const StartDate = (new Date(req.body.StartDate).toString() !== "Invalid Date") ? req.body.StartDate : null;
              const EndDate = (new Date(req.body.EndDate).toString() !== "Invalid Date") ? req.body.EndDate : null;

              const OrderBy = (req.body.typeDate == 1) ? "date_success" : "date_plant";

              con.query(
                  `
                  SELECT fromInsert.* 
                  FROM formplant ,
                  (
                      SELECT ${FORMPLANT_COLUMNS_QUALIFIED} ,
                          (
                              SELECT type_plant
                              FROM plant_list
                              WHERE name = formplant.name_plant
                              LIMIT 1
                          ) as type_main ,
                          (
                              SELECT id_plant
                              FROM success_detail
                              WHERE id_plant = formplant.id and INSTR(id_success , ?)
                              GROUP BY id_plant
                              LIMIT 1
                          ) as success_id_plant
                      FROM formplant , 
                          (
                              SELECT id_farm_house
                              FROM housefarm , 
                                  (
                                      SELECT uid_line , link_user
                                      FROM acc_farmer
                                      WHERE ${StatusFarmer !== null ? `register_auth = ${StatusFarmer}` : "(register_auth = 0 OR register_auth = 1)"}
                                  ) as farmer
                              WHERE housefarm.uid_line = farmer.uid_line or housefarm.link_user = farmer.link_user
                          ) as house
                      WHERE formplant.id_farm_house = house.id_farm_house
                              ${TypePlant.length == 1 ? `and formplant.name_plant = ?` : ""}
                              ${Submit !== null ? `and formplant.state_status = ${Submit}` : ""}
                              ${(TypeDate !== null && StartDate !== null && EndDate !== null) ? `and ( UNIX_TIMESTAMP(formplant.${TypeDate}) >= UNIX_TIMESTAMP('${StartDate}') and UNIX_TIMESTAMP(formplant.${TypeDate}) <= UNIX_TIMESTAMP('${EndDate}') )` : ""}
                      ORDER BY ${OrderBy}
                  ) as fromInsert
                  WHERE formplant.id = fromInsert.id and ( INSTR(formplant.id , ?) or formplant.id = fromInsert.success_id_plant )
                  `
                  , [TextInsert, ...TypePlant, TextInsert],
                  async (err, listFarm) => {
                      if (err) {
                          dbpacket.dbErrorReturn(con, err, res);
                          console.log("select form");
                      }

                      const wordcut = require('thai-wordcut');
                      try { wordcut.init(); } catch (e) {}

                      const DataExport = listFarm ? await new Promise(async (resole, reject) => {
                          const Data = new Array
                          for (let val of listFarm) {
                              const Farmer = await new Promise((resole, reject) => {
                                  con.query(
                                      `
                                      SELECT acc_farmer.id_farmer , acc_farmer.fullname , 
                                          (
                                              SELECT name
                                              FROM station_list
                                              WHERE id = acc_farmer.station
                                          ) as station
                                      FROM acc_farmer , 
                                          (
                                              SELECT link_user
                                              FROM housefarm , 
                                              (
                                                  SELECT id_farm_house
                                                  FROM formplant
                                                  WHERE id = ?
                                              ) as plant
                                              WHERE housefarm.id_farm_house = plant.id_farm_house
                                          ) as house
                                      WHERE acc_farmer.link_user = house.link_user AND register_auth != 2
                                      ORDER BY date_register DESC , register_auth DESC
                                      LIMIT 1
                                      ` , [val.id],
                                      (err, result) => {
                                          resole(result)
                                      }
                                  )
                              })

                              const Fertirizer = await new Promise((resole, reject) => {
                                  con.query(
                                      `
                                          SELECT ${FORM_DETAIL_COLUMNS.formfertilizer}
                                          FROM formfertilizer
                                          WHERE id_plant = ?
                                      ` , [val.id],
                                      (err, result) => {
                                          const ResultEx = result.map((val, key) => {
                                              val.source = wordcut.cut(val.source)
                                              return val
                                          })
                                          resole(ResultEx)
                                      }
                                  )
                              })

                              const chemical = await new Promise((resole, reject) => {
                                  con.query(
                                      `
                                          SELECT ${FORM_DETAIL_COLUMNS.formchemical}
                                          FROM formchemical
                                          WHERE id_plant = ?
                                      ` , [val.id],
                                      (err, result) => {
                                          const ResultEx = result.map((val, key) => {
                                              val.source = wordcut.cut(val.source)
                                              return val
                                          })
                                          resole(ResultEx)
                                      }
                                  )
                              })

                              const Report = await new Promise((resole, reject) => {
                                  con.query(
                                      `
                                          SELECT ${MANAGE_DETAIL_COLUMNS.report_detail} , 
                                          (
                                              IF(id_admin != 0 AND id_admin IS NOT NULL,
                                                  (SELECT fullname_admin FROM admin WHERE id = id_admin),
                                                  (SELECT fullname_doctor FROM acc_doctor WHERE id_table_doctor = report_detail.id_table_doctor)
                                              )
                                          ) as name_doctor
                                          FROM report_detail
                                          WHERE id_plant = ?
                                      ` , [val.id],
                                      (err, result) => {
                                          const ResultEx = result.map((val, key) => {
                                              val.report_text = wordcut.cut(val.report_text)
                                              return val
                                          })
                                          resole(ResultEx)
                                      }
                                  )
                              })

                              const CheckForm = await new Promise((resole, reject) => {
                                  con.query(
                                      `
                                          SELECT ${MANAGE_DETAIL_COLUMNS.check_form_detail} , 
                                          (
                                              IF(id_admin != 0 AND id_admin IS NOT NULL,
                                                  (SELECT fullname_admin FROM admin WHERE id = id_admin),
                                                  (SELECT fullname_doctor FROM acc_doctor WHERE id_table_doctor = check_form_detail.id_table_doctor)
                                              )
                                          ) as name_doctor
                                          FROM check_form_detail
                                          WHERE id_plant = ?
                                      ` , [val.id],
                                      (err, result) => {
                                          const ResultEx = result.map((val, key) => {
                                              val.note_text = wordcut.cut(val.note_text)
                                              return val
                                          })
                                          resole(ResultEx)
                                      }
                                  )
                              })

                              const CheckPlant = await new Promise((resole, reject) => {
                                  con.query(
                                      `
                                          SELECT ${MANAGE_DETAIL_COLUMNS.check_plant_detail} , 
                                          (
                                              IF(id_admin != 0 AND id_admin IS NOT NULL,
                                                  (SELECT fullname_admin FROM admin WHERE id = id_admin),
                                                  (SELECT fullname_doctor FROM acc_doctor WHERE id_table_doctor = check_plant_detail.id_table_doctor)
                                              )
                                          ) as name_doctor
                                          FROM check_plant_detail
                                          WHERE id_plant = ?
                                      ` , [val.id],
                                      (err, result) => {
                                          resole(result)
                                      }
                                  )
                              })

                              Data.push({
                                  dataForm: val,
                                  farmer: Farmer,
                                  ferti: Fertirizer,
                                  chemi: chemical,
                                  report: Report,
                                  checkForm: CheckForm,
                                  checkPlant: CheckPlant
                              })
                          }
                          con.end()
                          resole(Data)
                      }) : []

                      res.send(DataExport)
                  }
              )
          }
      } catch (err) {
          con.end()
          if (err == "not pass") {
              res.redirect('/api/logout')
          }
      }
  })

  app.post('/api/admin/form/manage/success/insert', async (req, res) => {
      let adminUsername = req.session.user_username;
      let adminPassword = req.body.password;

      if (!adminUsername || !apifunc.authCsurf("admin", req, res)) {
          res.redirect('/api/logout')
          return 0
      }

      let con = Database.createConnection(listDB)

      try {
          const result = await apifunc.auth(con, adminUsername, adminPassword, res, "admin")
          if (result['result'] === "pass") {
              const { id_plant } = req.body
              const CheckInsert = req.body.type == 1 ? await new Promise((resole, reject) => {
                  con.query(
                      `
                          SELECT (
                              SELECT EXISTS (
                                  SELECT id
                                  FROM check_plant_detail
                                  WHERE id_plant = ? and state_check = 0
                              )
                          ) as ResultAfter
                      ` , [req.body.id_plant],
                      (err, result) => {
                          resole(parseInt(result[0].ResultAfter))
                      }
                  )
              }) : req.body.type == 0 ? await new Promise((resole, reject) => {
                  con.query(
                      `
                          SELECT (
                              SELECT EXISTS (
                                  SELECT id
                                  FROM check_plant_detail
                                  WHERE id_plant = ? and state_check = 1
                              )
                          ) as ResultBefore
                      ` , [req.body.id_plant],
                      (err, result) => {
                          resole(!parseInt(result[0].ResultBefore))
                      }
                  )
              }) : "";

              const CheckSuccess = await new Promise((resole, reject) => {
                  con.query(
                      `
                      SELECT
                      (
                          SELECT EXISTS (
                              SELECT id
                              FROM success_detail
                              WHERE id_plant = ? and type_success = 1
                              LIMIT 1
                          )
                      ) as Check_success_after
                      ` , [req.body.id_plant],
                      (err, resultCheck) => {
                          resole(parseInt(resultCheck[0].Check_success_after))
                      }
                  )
              })

              if (CheckInsert && !CheckSuccess) {
                  const Random = await new Promise(async (resole, reject) => {
                      while (true) {
                          let random = apifunc.generateID(4, "num")
                          let resultFound = await new Promise((resole, reject) => {
                              con.query(
                                  `
                                  SELECT id
                                  FROM success_detail
                                  WHERE id_success = ?
                                  ` , [random],
                                  (err, result) => {
                                      resole(result)
                                  }
                              )
                          })

                          if (resultFound.length === 0) {
                              resole(random)
                              break;
                          }
                      }
                  })

                  con.query(
                      `
                          INSERT success_detail
                          ( id_plant , id_success , id_table_doctor , type_success , date_of_farmer , id_admin )
                          VALUES 
                          ( ? , ? , ? , ? , '' , ?)
                      ` , [req.body.id_plant, Random, 0, req.body.type, result.data.id],
                      async (err, result) => {
                          if (err) {
                              dbpacket.dbErrorReturn(con, err, res);
                              console.log("get manage");
                              return 0;
                          }

                          await RoyalGapLine.pushMessageToFarmerByFormID(
                              id_plant,
                              pool,
                              (gapData, { url }) => {
                                  const { greenhouse_name, plant_name } = gapData || {}
                                  return MessageLineTemplate.farmerCard({
                                      theme: "harvest",
                                      subtitle: "จากเจ้าหน้าที่",
                                      rows: [
                                          ...MessageLineTemplate.gapRows(greenhouse_name, plant_name),
                                          { label: "ระยะ", value: req.body.type == 1 ? "หลังเก็บเกี่ยว" : "ก่อนเก็บเกี่ยว" },
                                          { label: "รหัสเก็บเกี่ยว", value: Random }
                                      ],
                                      highlight: { label: "สิ่งที่ต้องทำ", text: "กรุณาเก็บตัวอย่างผลผลิตตามรหัสด้านบน เพื่อส่งตรวจสอบ" },
                                      url
                                  })
                              },
                              {
                                  url: `${RoyalGapEnv.url_line.get_greenhouse}/${await getGreenhouseIdByFromGapID(id_plant)}/${id_plant}/s/h`
                              }
                          )

                          if (req.body.type == 0) {
                              con.query(
                                  `
                                  UPDATE formplant 
                                  SET state_status = 1
                                  WHERE id = ? and state_status = 0
                                  ` , [req.body.id_plant],
                                  (err, update) => {
                                      con.end()
                                      res.send("113")
                                  }
                              )
                          } else if (req.body.type == 1) {
                              con.end()
                              res.send("113")
                          }
                      }
                  )
              } else {
                  con.end()
                  res.send("not")
              }
          }
      } catch (err) {
          con.end()
          if (err == "not pass") {
              res.send("password")
          }
      }
  })

  app.post('/api/admin/form/manage/report/insert', async (req, res) => {
      let adminUsername = req.session.user_username;
      let adminPassword = req.body.password;

      if (!adminUsername || !apifunc.authCsurf("admin", req, res)) {
          res.redirect('/api/logout')
          return 0
      }

      let con = Database.createConnection(listDB)
      try {
          const result = await apifunc.auth(con, adminUsername, adminPassword, res, "admin")
          if (result['result'] === "pass") {
              const { id_plant } = req.body
              const adminName = result.data.fullname_admin
              try {
                  const fs = require('fs');
                  const name = req.body.img_report ?
                      await new Promise((resole, reject) => {
                          const name_image = `${result.data.id}${req.body.id_plant}${new Date().getTime()}.jpg`
                          const Path = path.join(REPORT_IMAGE_DIR, name_image)
                          const base64Data = req.body.img_report.replace("data:image/jpeg;base64,", "")
                          const imageBuffer = Buffer.from(base64Data, 'base64');
                          fs.writeFile(Path, imageBuffer, (err) => {
                              console.log(err)
                              if (err) reject("not image")
                              else resole(name_image)
                          })
                      }) : ""

                  con.query(
                      `
                          INSERT report_detail
                          (id_plant , report_text , id_table_doctor , image_path , id_admin)
                          VALUES
                          (? , ? , ? , ? , ?)
                      ` , [req.body.id_plant, req.body.report_text, 0, name, result.data.id],
                      async (err) => {
                          if (!err) {
                              // ส่งเป็นการ์ดคำแนะนำ (รูปแนบอยู่ในการ์ด แตะเพื่อดูรูปเต็ม)
                              const adviceUrl = `${RoyalGapEnv.url_line.get_greenhouse}/${await getGreenhouseIdByFromGapID(id_plant)}/${id_plant}/r`
                              await RoyalGapLine.pushMessageToFarmerByFormID(
                                  id_plant,
                                  pool,
                                  (gapData) => {
                                      const { greenhouse_name, plant_name } = gapData || {}
                                      return MessageLineTemplate.adviceMessage({
                                          fromLabel: "เจ้าหน้าที่",
                                          senderName: adminName,
                                          greenhouseName: greenhouse_name,
                                          plantName: plant_name,
                                          advice: req.body.report_text,
                                          imageUrl: name ? `${hostServer}/doctor/report/${name}` : "",
                                          url: adviceUrl
                                      })
                                  },
                                  { url: adviceUrl }
                              )

                              con.end()
                              res.send("113")
                          } else {
                              con.end()
                              res.send("not")
                          }
                      }
                  )
              } catch (e) {
                  if (e === "not image") {
                      con.end()
                      res.send("not image")
                  }
              }
          }
      } catch (err) {
          con.end()
          if (err == "not pass") {
              res.send("password")
          }
      }
  })

  app.post('/api/admin/form/manage/report/edit', async (req, res) => {
      let adminUsername = req.session.user_username;
      let adminPassword = req.body.password;

      if (!adminUsername || !apifunc.authCsurf("admin", req, res)) {
          res.redirect('/api/logout')
          return 0
      }

      let con = Database.createConnection(listDB)
      try {
          const result = await apifunc.auth(con, adminUsername, adminPassword, res, "admin")
          if (result['result'] === "pass") {
              try {
                  const fs = require('fs');
                  const img_path = req.body.image_object != undefined ?
                      await new Promise((resole, reject) => {
                          con.query(
                              `
                              SELECT image_path
                              FROM report_detail
                              WHERE id_plant = ? and id = ?
                              ` , [req.body.id_plant, req.body.id],
                              async (err, resoleImg) => {
                                  if (!err) {
                                      const Path = REPORT_IMAGE_DIR + path.sep
                                      if (resoleImg[0] && resoleImg[0].image_path)
                                          try { fs.rmSync(Path + `${resoleImg[0].image_path}`) } catch (e) { }

                                      if (req.body.image_object) {
                                          const name_image = `${result.data.id}${req.body.id_plant}${new Date().getTime()}.jpg`
                                          const base64Data = req.body.image_object.replace("data:image/jpeg;base64,", "")
                                          const imageBuffer = Buffer.from(base64Data, 'base64');
                                          fs.writeFile(Path + name_image, imageBuffer, (err) => {
                                              if (err) reject("not image")
                                              else resole(name_image)
                                          })
                                      } else resole("")
                                  } else reject("not update")
                              }
                          )
                      }) : null;

                  if (req.body.report_text || img_path != null) {
                      // ใช้ placeholder ป้องกัน SQL injection (เดิมต่อ string และลบช่องว่างในข้อความทิ้ง)
                      const setClauses = []
                      const setParams = []
                      if (req.body.report_text) { setClauses.push("report_text = ?"); setParams.push(req.body.report_text) }
                      if (img_path != null) { setClauses.push("image_path = ?"); setParams.push(img_path) }
                      setClauses.push("id_admin = ?", "id_table_doctor = 0")
                      setParams.push(result.data.id)
                      const SET = setClauses.join(", ")

                      const old_report = await new Promise((resolve) => {
                          con.query(
                              `
                              SELECT id , report_text , image_path
                              FROM report_detail
                              WHERE id = ? 
                              LIMIT 1
                              ` , [req.body.id],
                              (err, oldData) => {
                                  if (err) {
                                      console.log("edit report");
                                      resolve(undefined)
                                      return;
                                  }

                                  resolve(oldData[0])
                              }
                          )
                      })

                      // ไม่พบคำแนะนำนี้ (เดิม server ล่มเพราะอ่าน property ของ undefined)
                      if (!old_report) {
                          con.end()
                          return res.send("not")
                      }

                      con.query(
                          `
                          UPDATE report_detail
                          SET ${SET}
                          WHERE id_plant = ? and id = ?
                          ` , [...setParams, req.body.id_plant, req.body.id],
                          (err, resultEdit) => {
                              if (err) {
                                  dbpacket.dbErrorReturn(con, err, res);
                                  console.log("edit report");
                                  return 0;
                              }

                              con.query(
                                  `
                                  INSERT INTO record_edit 
                                      ( edit_date , report_text , image_path , id_report_detail ) VALUES 
                                      ( ? , ? , ? , ? )
                                  ` , [new Date(), old_report.report_text, old_report.image_path, old_report.id],
                                  (err, resultEdit) => {
                                      if (err) {
                                          dbpacket.dbErrorReturn(con, err, res);
                                          console.log("edit report");
                                          return 0;
                                      }

                                      con.end()
                                      res.send("113")
                                  }
                              )
                          }
                      )
                  }
              } catch (e) {
                  console.log(e)
                  con.end()
                  res.send("not")
              }
          }
      } catch (err) {
          con.end()
          if (err == "not pass") {
              res.send("password")
          }
      }
  })

  app.post('/api/admin/form/manage/checkplant/insert', async (req, res) => {
      let adminUsername = req.session.user_username;
      let adminPassword = req.body.password;

      if (!adminUsername || !apifunc.authCsurf("admin", req, res)) {
          res.redirect('/api/logout')
          return 0
      }

      let con = Database.createConnection(listDB)
      try {
          const result = await apifunc.auth(con, adminUsername, adminPassword, res, "admin")
          if (result['result'] === "pass") {
              const { id_plant } = req.body
              const Check = await new Promise((resolve, reject) => {
                  con.query(
                      `
                      SELECT (
                          SELECT EXISTS (
                              SELECT id
                              FROM success_detail
                              WHERE type_success = ? and id_plant = ?
                          )
                      ) as check_success
                      ` , [req.body.stateCheck, id_plant],
                      (err, result) => {
                          resolve(result[0].check_success)
                      }
                  )
              })

              if (parseInt(Check)) {
                  const { statusCheck, stateCheck, report_text } = req.body
                  con.query(
                      `
                          INSERT check_plant_detail
                          (id_plant , status_check , state_check , note_text , id_table_doctor , id_admin)
                          VALUES
                          (? , ? , ? , ? , ? , ?)
                      ` , [id_plant, statusCheck, stateCheck, report_text, 0, result.data.id],
                      async (err, result) => {
                          if (!err) {
                              const { error } = await RoyalGapLine.pushMessageToFarmerByFormID(
                                  id_plant,
                                  pool,
                                  (gapData, { url }) => {
                                      const { greenhouse_name, plant_name } = gapData || {}
                                      return MessageLineTemplate.farmerCard({
                                          theme: "checkPlant",
                                          subtitle: "จากเจ้าหน้าที่",
                                          rows: [
                                              ...MessageLineTemplate.gapRows(greenhouse_name, plant_name),
                                              { label: "ระยะ", value: stateCheck == 1 ? "หลังเก็บเกี่ยว" : "ก่อนเก็บเกี่ยว" },
                                              { label: "คะแนนประเมิน", value: statusCheck }
                                          ],
                                          highlight: report_text ? { label: "ข้อความจากเจ้าหน้าที่", text: report_text } : null,
                                          url
                                      })
                                  },
                                  {
                                      url: `${RoyalGapEnv.url_line.get_greenhouse}/${await getGreenhouseIdByFromGapID(id_plant)}/${id_plant}/s/cp`
                                  }
                              )

                              console.log(error)
                              if (req.body.stateCheck == 1) {
                                  con.query(
                                      `
                                      UPDATE formplant 
                                      SET state_status = 2 , date_success = ?
                                      WHERE id = ? and state_status = 1
                                      ` , [new Date(), id_plant],
                                      (err, update) => {
                                          con.end()
                                          res.send("113")
                                      }
                                  )
                              } else {
                                  con.end()
                                  res.send("113")
                              }
                          }
                      }
                  )
              } else {
                  con.end()
                  res.send("not")
              }
          }
      } catch (err) {
          con.end()
          if (err == "not pass") {
              res.send("password")
          }
      }
  })

  app.post('/api/admin/form/manage/checkform/insert', async (req, res) => {
      let adminUsername = req.session.user_username;
      let adminPassword = req.body.password;

      if (!adminUsername || !apifunc.authCsurf("admin", req, res)) {
          res.redirect('/api/logout')
          return 0
      }

      let con = Database.createConnection(listDB)
      try {
          const result = await apifunc.auth(con, adminUsername, adminPassword, res, "admin")
          if (result['result'] === "pass") {
              const { id_plant } = req.body
              con.query(
                  `
                  SELECT EXISTS (
                      SELECT id
                      FROM check_form_detail
                      WHERE id_plant = ?
                  ) as CheckResult
                  ` , [id_plant],
                  (err, check) => {
                      if (err) {
                          dbpacket.dbErrorReturn(con, err, res);
                          console.log("insert form check");
                          return 0;
                      }

                      if (!parseInt(check[0].CheckResult)) {
                          const { statusCheck, report_text } = req.body
                          con.query(
                              `
                                  INSERT check_form_detail
                                  (id_plant , status_check , note_text , id_table_doctor , id_admin)
                                  VALUES
                                  (? , ? , ? , ? , ?)
                              ` , [id_plant, statusCheck, report_text, 0, result.data.id],
                              async (err, result) => {
                                  if (!err) {
                                      const { error } = await RoyalGapLine.pushMessageToFarmerByFormID(
                                          id_plant,
                                          pool,
                                          (gapData, { url }) => {
                                              const { greenhouse_name, plant_name } = gapData || {}
                                              const passed = Boolean(Number(statusCheck))
                                              return MessageLineTemplate.farmerCard({
                                                  theme: passed ? "checkFormPass" : "checkFormFail",
                                                  subtitle: "ตรวจโดยเจ้าหน้าที่",
                                                  rows: [
                                                      ...MessageLineTemplate.gapRows(greenhouse_name, plant_name),
                                                      { label: "ผลการตรวจ", value: passed ? "ผ่าน" : "ไม่ผ่าน" }
                                                  ],
                                                  highlight: report_text ? { label: "ข้อความจากเจ้าหน้าที่", text: report_text } : null,
                                                  url
                                              })
                                          },
                                          {
                                              url: `${RoyalGapEnv.url_line.get_greenhouse}/${await getGreenhouseIdByFromGapID(id_plant)}/${id_plant}/s/cf`
                                          }
                                      )

                                      console.log(error)
                                      con.end()
                                      res.send("113")
                                  } else {
                                      con.end()
                                      res.send("")
                                  }
                              }
                          )
                      } else {
                          con.end()
                          res.send("not")
                      }
                  }
              )
          }
      } catch (err) {
          con.end()
          if (err == "not pass") {
              res.send("password")
          }
      }
  })

  app.post('/api/admin/form/edit/get', async (req, res) => {
      let adminUsername = req.session.user_username;
      let adminPassword = req.session.user_password;

      if (!adminUsername || !adminPassword || !apifunc.authCsurf("admin", req, res)) {
          res.redirect('/api/logout')
          return 0
      }

      let con = Database.createConnection(listDB)

      try {
          const result = await apifunc.auth(con, adminUsername, adminPassword, res, "admin")
          if (result['result'] === "pass") {
              const type = req.body.id_edit ? "id_edit , editform.id_form , editform.id_doctor , editform.because , editform.date , editform.note , editform.status , editform.type_form" : "id_edit";
              const queryParams = req.body.id_edit ? [req.body.id_edit] : [];
              con.query(
                  ` 
                      SELECT editform.${type} , editform.id_doctor_edit , editform.id_admin
                      FROM editform
                      WHERE editform.id_form = ? and type_form = ? ${queryParams.length == 1 ? `and editform.id_edit = ?` : ""}
                      ORDER BY date DESC
                  `
                  , [req.body.id_form, req.body.type_form, ...queryParams],
                  (err, result) => {
                      if (err) {
                          dbpacket.dbErrorReturn(con, err, res);
                          console.log("select plant editform");
                          return 0;
                      }

                      if (req.body.id_edit) {
                          con.query(
                              `
                          SELECT id_detail , id_edit , subject_form , old_content , new_content FROM detailedit
                          WHERE id_edit = ?
                          ` , [req.body.id_edit],
                              (err, detail) => {
                                  if (err) {
                                      dbpacket.dbErrorReturn(con, err, res);
                                      console.log("select detailedit");
                                      return 0;
                                  }

                                  con.end()
                                  res.send({
                                      head: result[0],
                                      detail: detail
                                  })
                              }
                          )
                      } else {
                          con.end()
                          res.send(result)
                      }
                  })
          }
      } catch (err) {
          con.end()
          if (err == "not pass") {
              res.redirect('/api/logout')
          }
      }
  })

  app.put('/api/admin/form/edit/change/status', async (req, res) => {
      let adminUsername = req.session.user_username;
      let adminPassword = req.session.user_password;

      if (!adminUsername || !adminPassword || !apifunc.authCsurf("admin", req, res)) {
          res.redirect('/api/logout')
          return 0
      }

      let con = Database.createConnection(listDB)

      try {
          const result = await apifunc.auth(con, adminUsername, adminPassword, res, "admin")
          if (result['result'] === "pass") {
              const { id_plant, note, id_edit } = req.body
              con.query(
                  `
                      UPDATE editform
                      SET status = ? , note = ? , id_doctor = ? , id_admin = ?
                      WHERE id_edit = ?
                  ` , [req.body.status, note, 0, result.data.id, id_edit],
                  async (err, result) => {
                      if (!err) {
                          if (req.body.status == 2) {
                              const editDatas = await pool.executeQuery(
                                  `
                                      SELECT subject_form , old_content , new_content 
                                      FROM detailedit 
                                      WHERE id_edit = ?
                                  ` ,
                                  [id_edit]
                              )

                              await RoyalGapLine.pushMessageToFarmerByFormID(
                                  id_plant,
                                  pool,
                                  (gapData, { url }) => {
                                      const { greenhouse_name, plant_name } = gapData || {}
                                      return MessageLineTemplate.farmerCard({
                                          theme: "editRejected",
                                          rows: MessageLineTemplate.gapRows(greenhouse_name, plant_name),
                                          list: {
                                              label: "รายการที่ขอแก้ไข",
                                              items: editDatas.map(({ subject_form, old_content, new_content }) =>
                                                  `${RoyalGapEnv.fields[subject_form] || subject_form}: ${old_content || "-"} → ${new_content || "-"}`)
                                          },
                                          highlight: note ? { label: "หมายเหตุจากเจ้าหน้าที่", text: note } : null,
                                          url
                                      })
                                  },
                                  {
                                      url: `${RoyalGapEnv.url_line.get_greenhouse}/${await getGreenhouseIdByFromGapID(id_plant)}/${id_plant}/d`
                                  }
                              )

                              con.end()
                          } else con.end()
                          res.send("133")
                      } else {
                          con.end()
                          res.send("")
                      }
                  }
              )
          }
      } catch (err) {
          con.end()
          if (err == "not pass") {
              res.redirect('/api/logout')
          }
      }
  })
}


  // app.post('/api/admin/chkOver' , (req , res)=>{
  //   let username = req.session.user_username
  //   let password = req.session.user_password
  
  //   if(username === '' || password === '') {
  //     res.redirect('/api/logout')
  //     return 0
  //   }
  
  //   let con = Database.createConnection(listDB)
  
  //   apifunc.auth(con , username , password , res , "admin").then((result)=>{
  //     if(result['result'] === "pass") {
  //       if(req.body['ID']) {
  //         con.query(`SELECT id_doctor FROM acc_doctor WHERE id_doctor=?` , [req.body['ID']] , (err,result)=>{
  //           if(err) {
  //             dbpacket.dbErrorReturn(con , err , res)
  //             return 0
  //           }
  
  //           con.end()
            
  //           if(result[0]) res.send('over')
  //           else res.send('1')
  
  //         })
  //       } else {
  //         con.end()
  //         res.send('error ID')
  //       }
  //     }
  //   }).catch((err)=>{
  //     con.end()
  //     if(err == "not pass") {
  //       res.redirect('/api/logout')
  //     }
  //   })
  
  //   // con.connect((err) => {
  //   //   if(err) {
  //   //     dbpacket.dbErrorReturn(con , err , res)
  //   //     return 0
  //   //   }
  
  //   //   con.query(`SELECT * FROM admin WHERE username=? AND password=?` , [username , password] , (err , result)=>{
  //   //     if (err) {
  //   //       dbpacket.dbErrorReturn(con , err , res)
  //   //       return 0
  //   //     };
    
  //   //     if(result[0]){
    
  //   //       if(req.body['ID']) {
  //   //         con.query(`SELECT id_doctor FROM acc_doctor WHERE id_doctor=?` , [req.body['ID']] , (err,result)=>{
  //   //           if(err) {
  //   //             dbpacket.dbErrorReturn(con , err , res)
  //   //             return 0
  //   //           }
  
  //   //           con.end()
              
  //   //           if(result[0]) res.send('over')
  //   //           else res.send('1')
  
  //   //         })
  //   //       } else {
  //   //         con.end()
  //   //         res.send('error ID')
  //   //       }
    
  //   //     } else {
  //   //       con.end()
  //   //       res.redirect('/api/logout')
  //   //     }
  //   //   })
  //   // })
  // })
  
  // check action of user
  // app.post('/api/admin/checkUserAction' , (req , res)=> {
  //   let username = req.session.user_username ?? '';
  //   let password = req.body['password'] ?? '';
  
  //   if(username === '') {
  //     res.redirect('/api/logout')
  //     return 0
  //   }
  
  //   let con = Database.createConnection(listDB)
  
  //   con.connect((err)=>{
  //     if(err) {
  //       dbpacket.dbErrorReturn(con , err , res)
  //       return 0
  //     }
  
  //     con.query(`SELECT * FROM admin WHERE username=? AND password=SHA2( ? , 256)` , [username , password] , (err , result)=>{
  //       if (err) {
  //         dbpacket.dbErrorReturn(con , err , res)
  //         return 0
  //       };
    
  //       if(result[0]){
  //         console.log(req.session.checkADD)
  //         if(req.body['type'] == "add") 
  //             req.session.checkADD = 
  //                   {
  //                     value : process.env.KEY_SESSION + "add",
  //                     time : new Date().getTime()
  //                   }
  //         else if(req.body['type'] == "delete") 
  //             req.session.checkDelete = 
  //                   {
  //                     value : process.env.KEY_SESSION + "delete",
  //                     time : new Date().getTime()
  //                   }
  //         res.send('1')
  //       } else {
  //         res.send('incorrect')
  //       }
    
  //       con.end()
  //     })
  //   })
  // })


// import module express config
// const app = require('./apiDoctor')

// // module DB and connect DB
// const db = require('mysql')

// const dbpacket = require('./dbConfig')
// const listDB = dbpacket.listConfig()

// const apifunc = require('./apifunc')

// const HOST_CHECK = (process.argv[2] == process.env.BUILD) ? process.env.HOST_SERVER : process.env.HOST_NAMEDEV
// req
