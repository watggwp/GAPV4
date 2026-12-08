import React, { useEffect, useState } from "react";
import {clientMo}  from "../../../assets/js/moduleClient";
import env from "../../../env";
import { startActivityLog } from "../../../assets/js/activityLog";
import Login from "./Login";
import Admin from "./Admin";


import './assets/style/main.scss'

const MainAdmin = ({socket}) => {
    const [body , setBody] = useState(<></>)
    // const [Responsive , setRespon] = useState("")

    useEffect(()=>{
        startActivityLog('admin', { host: `${env.domain}${env.subpath_server}`, basename: env.subpath_server })
        // CheckSize()
        // window.addEventListener("resize" , CheckSize)
        clientMo.post('/api/admin/check').then((context)=>{
            if(context) setBody(<Admin setBodyFileMain={setBody} socket={socket}/>)
            else setBody(<Login setBodyFileMain={setBody} socket={socket}/>)
        })

        // return()=>{
        //     window.removeEventListener("resize" , CheckSize)
        // }
    },[])

    // const CheckSize = () => {
    //     let ScreenH = window.innerHeight
    //     let ScreenY = window.innerHeight
    //     if(ScreenH < ScreenY) setRespon("horizontal")
    //     else setRespon("vertical")
    // }

    return (
        <div 
            // axial={Responsive} 
            id="role-admin" 
            style={{
                height : "100%",
                width : "100%"
            }}
        >
            {body}
        </div>
    )
}

export default MainAdmin