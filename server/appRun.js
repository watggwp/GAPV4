const ngrok = require("@ngrok/ngrok")

const appConfig = require("./configExpress")
const { startMqttBridge } = require("./mqtt/mqttBridge")
module.exports = function appRun(username , password){
    console.log("Starting server...")
    const app = appConfig(username , password , 
        process.env.URL_SERVER_CONTAINER || process.env.URL_SERVER
    ) 
    const Port = parseInt(process.env.REACT_APP_API_PORT ?? "80")
    app.listen( Port , "0.0.0.0" , async function () {
        console.log('Start on port '+Port+' !!!\n');

        // เริ่มหลังเว็บพร้อมรับ request แล้ว เพราะ bridge ยิงข้อมูลเข้า API ของตัวเอง
        startMqttBridge(Port)

        if(process.env.NGROK_URL) {
            const listener = await ngrok.forward({
                addr: Port,
                domain: process.env.NGROK_URL,
                authtoken_from_env : true,
                onStatusChange: status => console.log("status", status),
                onLogEvent: log => console.log("ngrok log:", log)
            });
            
            console.log('NGROK Connected url:', listener.url())
        }
    });
}