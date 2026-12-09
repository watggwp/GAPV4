module.exports = function WebSocketServ (server , sessionMiddleware , origins , Database , listDB , apifunc) {
    // const WebSoc = require('ws')
    // const Socket = new WebSoc.Server({server})

    // let Push = new Map()
    
    const {Server} = require('socket.io')
    const io = new Server(server , {
        cors: {
            origin: origins,
            methods: ['GET', 'POST'],
            credentials: true,
        }
    })
    io.engine.use(sessionMiddleware);
    
    // ใช้ session ที่ได้ตอน handshake เท่านั้น ไม่รับ username/password จาก client
    const sessionOf = (socket_client) => socket_client.request.session || {}
    const isAdmin = (socket_client) => Boolean(sessionOf(socket_client).user_username)
    const isDoctor = (socket_client) => Boolean(sessionOf(socket_client).user_doctor && sessionOf(socket_client).pass_doctor)

    io.on("connection" , (socket_client)=>{
        //admin
        socket_client.on("connect-doctor-list" , ()=>{
            if (!isAdmin(socket_client)) return
            socket_client.join("admin:doctor:list")
        })

        socket_client.on("unconnect-doctor-list" , ()=>{
            socket_client.leave("admin:doctor:list")
        })

        //doctor
        socket_client.on("connect-account" , async ()=>{
            try {
                if (!isDoctor(socket_client)) return

                const JsonOB = {
                    user_doctor : sessionOf(socket_client).user_doctor ,
                    pass_doctor : sessionOf(socket_client).pass_doctor
                }

                const id_table = await UpdateTimeOnline(io , JsonOB.user_doctor , JsonOB.pass_doctor , "online")
                socket_client.data.username = JsonOB.user_doctor
                socket_client.data.password = JsonOB.pass_doctor
                socket_client.data.auth = "doctor"
                socket_client.join(onlineRoom(JsonOB.user_doctor))
                if(id_table) io.to("admin:doctor:list").emit("update-online" , id_table , "online")
            } catch(e) {
                console.log(e)
            }
        })

        socket_client.on("disconnect-account" , async () => {
            const username = socket_client.data.username
            const password = socket_client.data.password
            if(username && password && socket_client.data.auth == "doctor") {
                const time_end = new Date().getTime()

                socket_client.leave(onlineRoom(username))
                const id_table = await UpdateTimeOnline(io , username , password , time_end)
                if(id_table) io.to("admin:doctor:list").emit("update-online" , id_table , time_end)
                delete socket_client.data.username , delete socket_client.data.password;
            }
        })

        socket_client.on("connect msg" , (uid_line)=>{
            if (!isDoctor(socket_client) || typeof uid_line !== "string") return
            socket_client.join(uid_line)
        })

        socket_client.on("disconnect msg" , (uid_line)=>{
            socket_client.leave(uid_line)
        })

        socket_client.on("connect_notify_doctor" , (station)=>{
            if (!isDoctor(socket_client)) return
            socket_client.join(`notify-${station}`)
        })

        socket_client.on("disconnect_notify_doctor" , (station)=>{
            socket_client.leave(`notify-${station}`)
        })


        socket_client.on("disconnect" , async () => {
            const username = socket_client.data.username
            const password = socket_client.data.password
            if(username && password && socket_client.data.auth == "doctor") {
                const time_end = new Date().getTime()

                socket_client.leave(onlineRoom(username))
                const id_table = await UpdateTimeOnline(io , username , password , time_end)
                if(id_table) io.to("admin:doctor:list").emit("update-online" , id_table , time_end)
                delete socket_client.data.username , delete socket_client.data.password;
            }
        })
    })

    // ห้องนับจำนวนแท็บที่หมอเปิดอยู่ (เดิมใช้ "username:password" เป็นชื่อห้อง)
    const onlineRoom = (username) => `doctor-online:${username}`

    // end() ไม่มี callback จะโยน error ถ้าการเชื่อมต่อปิดไปแล้ว (เช่นต่อ DB ไม่ได้) จน backend crash
    // ใส่ callback ไว้รับ error นั้นแทน ส่วนการเชื่อมต่อที่ยังเปิดอยู่ก็ยังปิดแบบปกติเหมือนเดิม
    const ignoreCloseError = () => {}

    const UpdateTimeOnline = async (socket_io , username , password , status) => {
        return await new Promise((resole)=> {
            const clientID = socket_io.sockets.adapter.rooms.get(onlineRoom(username)) ?? new Set()
            if(!clientID.size) {
                const db = Database.createConnection(listDB)
                apifunc.auth(db , username , password , null , "acc_doctor")
                .then( async (result)=>{
                    await new Promise((resole)=>{
                        db.query(
                            `
                            UPDATE acc_doctor SET time_online = '${status}'
                            WHERE id_table_doctor = ?
                            ` , [ result.data.id_table_doctor ] , (err)=>{
                                resole()
                            }
                        )
                    })

                    db.end(ignoreCloseError)
                    resole(result.data.id_table_doctor)
                }).catch((err)=>{
                    db.end(ignoreCloseError)
                    resole("")
                })
            } else resole("")
        })
    }

    const dbCheck = Database.createConnection(listDB)
    dbCheck.connect((err) => {
        if (!err) {
            dbCheck.query(
                `
                UPDATE acc_doctor SET time_online = '${new Date().getTime()}'
                WHERE time_online = "online"
                ` , (err)=>{
                    dbCheck.end(ignoreCloseError)
                }
            )
        } else dbCheck.end(ignoreCloseError)
    });


    return io
    // io.on("connect" , (socket)=>{
    //     socket.on("open PagePush" , ()=>{
    //         socket.emit('push list' , JSON.stringify(Array.from(Push)))
    //         socket.join('page push')
    //     })
    //     socket.on("close PagePush" , ()=>{
    //         socket.leave("page push")
    //     })
        
    //     // open detail
    //     socket.on("open detail on pagePush" , (msg)=>{
    //         Push.set(socket.id,JSON.parse(msg)['id'])
    //         socket.to("page push").emit('push list' , JSON.stringify(Array.from(Push)))
    //     })
    //     socket.on("close detail on pagePush" , (msg)=>{
    //         Push.delete(socket.id)
    //         socket.to("page push").emit('push list' , JSON.stringify(Array.from(Push)))
    //         socket.emit('push list' , JSON.stringify(Array.from(Push)))
    //     })

    //     socket.on("disconnect" , ()=>{
    //         if(Push.has(socket.id)) { //update push page
    //             Push.delete(socket.id)
    //             socket.to("page push").emit('push list' , JSON.stringify(Array.from(Push)))
    //         }
    //     })
    // })

    // Socket.on('connection' , (ws , req)=>{
    //     ws.on('message' , (message)=>{
    //         message = JSON.parse(message)
    //         if(message['type'] == "connect") {
    //             if(message['value'] == "push"){
    //                 ws.send(JSON.stringify(Array.from(Push)))
    //                 ws.connect = "push"
    //             }

    //         } else if(message['type'] == "unconnect") {
    //             delete ws.connect
    //         }
            
    //         else {
    //             if(message['type'] == "push"){
    //                 if(message['command'] == "off") Push.set(message['id'],"on")
    //                 else if(message['command'] == "on") {
    //                     if(Push.has(message['id'])) Push.delete(message['id'])
    //                 }
    //             }

    //             Socket.clients.forEach((client)=>{
    //                 if(client.connect == "push") {
    //                     client.send(JSON.stringify(Array.from(Push)))
    //                 }
    //             })

    //         }
    //         // console.log(Array.from(Push))
    //         // console.log(ws.connect)
    //     })
    // })
}