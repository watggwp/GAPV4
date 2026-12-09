import React, { useEffect, useRef, useState } from "react";
import {clientMo}  from "../../../assets/js/moduleClient";
import './assets/style/Login.scss'

import Doctor from "./Doctor";
import { PatternCheck, PopupDom, useLiff } from "../../../assets/js/module";
import env from "../../../env";
import { saveLastRole } from "./lastRole";

const Login = ({setMain , socket , isClick = 0}) => {
    // const [Body , setBody] = useState(<></>)
    const [InputUser , setInput] = useState("")
    const [getLoadUid , setLoadUid] = useState(false)

    const [getUidLine , setUidLine] = useState("")
    const [formPersonal , setFormPro] = useState(<></>)

    const [role , setrole] = useState("doctor")

    const Personal = useRef()
    const Body = useRef()

    const IconUser = useRef()
    const IconPw = useRef()
    const pw = useRef()
    const ErrorLogin = useRef()
    const Form = useRef()

    const list = document.querySelectorAll('.list');

 function activeLink() {
    list.forEach((item) =>
        item.classList.remove('active'));
    this.classList.add('active');
}

list.forEach((item) =>
    item.addEventListener('click', activeLink));

    let timeoutEmply = 0

    const [init , liff] = useLiff(process.env.REACT_APP_LIFF_DOCTOR)

    useEffect(()=>{
        if(isClick) window.history.pushState({} , null , '/doctor')
        FetchProfile()

        if(navigator.platform === "Win32") {
            Body.current.setAttribute("computer" , "")
        } else {
            Body.current.setAttribute("mobile" , "")
        }

        // ซ่อน #loading splash screen ทันทีที่ Login component mount
        clientMo.unLoadingPage()

        // แนบ event listener หลังจาก DOM mount แล้ว
        const list = document.querySelectorAll('.list');
        function activeLink() {
            list.forEach((item) => item.classList.remove('active'));
            this.classList.add('active');
        }
        list.forEach((item) => item.addEventListener('click', activeLink));
        return () => {
            list.forEach((item) => item.removeEventListener('click', activeLink));
        }
    } , [])

    const FetchProfile = () => {
        init.then( async ()=>{
            if(liff.isInClient()) {
                if(liff.isLoggedIn()) {
                    const profile = await liff.getProfile()
                    if(profile.userId) {
                        setUidLine(profile.userId)
                        const Uid = await clientMo.post("/api/doctor/checkline" , {id:profile.userId , accessToken:liff.getAccessToken()})
                        setInput(Uid)
                        setLoadUid(true)
                    }
                } 
                // else {
                //     liff.login()
                // }
            } else {
                setLoadUid(true)
            }
        }).catch(err=>{})
    }

    const submitFrom = (e = document.getElementById("")) => {
        ErrorLogin.current.style.transform = `translateY(${(Form.current.clientHeight/2) + 30}px)`
        ErrorLogin.current.removeAttribute("show")
        clearTimeout(timeoutEmply)
        if(e.target[0].value != '' && e.target[1].value != ''){
            setFormPro(<></>)
            clientMo.LoadingPage()
            
            const formData = {
                username : e.target[0].value,
                password : e.target[1].value,
                uid_line : getUidLine,
                line_access_token : getUidLine ? (liff.getAccessToken() || "") : "",
                role : role
            }

            setTimeout(()=>{
                clientMo.postForm('/api/doctor/auth' , formData).then((context)=>{
                    if(context === "pass") {
                        saveLastRole(formData.role)
                        socket.disconnect().connect()
                        setMain(<Doctor setMain={setMain} socket={socket} isClick={1} username={formData.username} password={formData.password}/>)
                    } else if(context === "account") {
                        ErrorLogin.current.innerHTML = "บัญชีถูกระงับ กรุณาติดต่อผู้ดูแลระบบ"
                        ErrorLogin.current.setAttribute("show" , "")
                        for(let x = 0; x < e.target.length-1; x++) {
                            let prevent = e.target[x].parentElement;
                            prevent.classList.remove('empty');
                            e.target[x].value = ''
                        }
                    } else if(context === "too_many_attempts") {
                        ErrorLogin.current.innerHTML = "ใส่รหัสผ่านผิดหลายครั้งเกินไป กรุณารอ 15 นาทีแล้วลองใหม่"
                        ErrorLogin.current.setAttribute("show" , "")
                    } else if(context.indexOf("wait") >= 0) {
                        let id = context.split(':')
                        setFormPro(<FormPersonal id_doctor={id[1]} Ref={Personal} setPopup={setFormPro} Err={ErrorLogin}
                                    main={{setMain : setMain , socket : socket}}/>)
                        for(let x = 0; x < e.target.length-1; x++) {
                            let prevent = e.target[x].parentElement;
                            e.target[x].blur()
                            prevent.classList.remove('empty');
                            e.target[x].value = ''
                        }
                    }
                    else {
                        ErrorLogin.current.innerHTML = "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง หรือ เลือกประเภทผู้ใช้ไม่ถูกต้อง"
                        ErrorLogin.current.setAttribute("show" , "")
                        for(let x = 0; x < e.target.length-1; x++) {
                            let prevent = e.target[x].parentElement;
                            e.target[x].blur()
                            prevent.classList.remove('empty');
                            e.target[x].value = ''
                        }
                    }
                    clientMo.unLoadingPage()
                })
            } , 1500)
        } else {
            let focus = true;
            for(let x = 0; x < e.target.length-1; x++) {
                let prevent = e.target[x].parentElement;
                if(e.target[x].value == "") {
                    if(focus) {
                        focus = false;
                        prevent.focus();
                    }

                    prevent.classList.add('empty')
                    e.target[x].previousElementSibling.children[0].setAttribute("emply" , "")
                }else{
                    prevent.classList.remove('empty');
                    e.target[x].previousElementSibling.children[0].removeAttribute("emply")
                }
            }
            timeoutEmply = setTimeout(()=>{
                IconUser.current.removeAttribute("emply")
                IconPw.current.removeAttribute("emply")
            } , 400)
        }
        e.preventDefault()
    }

    return (
        <>
            <PopupDom Ref={Personal} Body={formPersonal} zIndex={5} />
            <div style={{backgroundImage : `url(${env.Background})`}} ref={Body} className="login-doctor">
                <form ref={Form} autoComplete="off" onSubmit={submitFrom}>
                    <div className="Logo-App">
                        <img src={`${env.subpath_server}/logo2.png`}></img>
                        <span>หมอพืช</span>
                    </div>
                    <div class="navigation" id="tab">
                        <ul>
                            <li class="list active" id="Doctor" onClick={()=>{setrole("doctor")}}>
                                <a href="#">
                                    <span class="icon">👩🏻‍⚕️</span>
                                    <span class="text">หมอพืช</span>
                       
                     
                                    <span class="text-logo doctor-logo">หมอพืช</span>
                
                                </a>
                            </li>
                            <li class="list " id="Analyst"  onClick={()=>{setrole("analyst")}}>
                                <a href="#">
                                    <span class="icon">👩🏻‍🔬</span>
                                    <span class="text">นักวิเคราะห์สาร</span>
               
                                    <span class="text-logo analyst-logo">วิเคราะห์สาร</span>
           
                                </a>
                            </li>
                            <li class="list" id="Consultant"  onClick={()=>{setrole("consultant")}}>
                                <a href="#">
                                    <span class="icon">👩🏻‍💼</span>
                                    <span class="text">ที่ปรึกษา</span>
                                    <span class="text-logo consultant-logo">ที่ปรึกษา</span>
                                </a>
                            </li>
                            <li class="list" id="Protection"  onClick={()=>{setrole("protection")}}>
                                <a href="#">
                                    <span class="icon">💂</span>
                                    <span class="text">อารักขาพืช</span>
                                    <span class="text-logo protection-logo">อารักขาพืช</span>
                                </a>
                            </li>
                            <div class="indicator"></div>
                        </ul>
                    </div>
                    <label>
                        <span>
                            <svg ref={IconUser} xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24">
                                <path fill="currentColor" d="M12 4a4 4 0 0 1 4 4a4 4 0 0 1-4 4a4 4 0 0 1-4-4a4 4 0 0 1 4-4m0 10c4.42 0 8 1.79 8 4v2H4v-2c0-2.21 3.58-4 8-4Z"/>
                            </svg>
                        </span>
                        { getLoadUid ?
                            <input defaultValue={InputUser} id="username-doctor-login" autoComplete="off" type="text" name="username-doctor" placeholder="รหัสประจำตัวหมอพืช"/>
                            :
                            <input autoComplete="off" id="username-doctor-login" type="text" name="username-doctor" placeholder="รหัสประจำตัวหมอพืช"/>
                        }
                    </label>
                    <label>
                        <span>
                            <svg ref={IconPw} xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24">
                                <path fill="currentColor" d="M12 17a2 2 0 0 0 2-2a2 2 0 0 0-2-2a2 2 0 0 0-2 2a2 2 0 0 0 2 2m6-9a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2h1V6a5 5 0 0 1 5-5a5 5 0 0 1 5 5v2h1m-6-5a3 3 0 0 0-3 3v2h6V6a3 3 0 0 0-3-3Z"/>
                            </svg>
                        </span>
                        <input ref={pw} autoComplete="off" id="password-doctor-login" type="password" name="password-doctor" placeholder="รหัสผ่าน"/>
                    </label>
                    <button type="submit" className="bt-submit-form">เข้าสู่ระบบ</button>
                </form>
                <p ref={ErrorLogin} className="error-login"></p>
            </div>
        </>
    )
}

const FormPersonal = ({ main = {setMain : null , socket : null} , id_doctor , Ref , setPopup , Err}) => {
    const [ListStation , setListStation] = useState([])

    const firstname = useRef()
    const lastname = useRef()
    const station = useRef()
    const id_station = useRef()
    const password = useRef()


    const btConfirm = useRef()

    useEffect(()=>{
        FetchStation()
    } , [])

    const FetchStation = async () => {
        const Data = await clientMo.post("/api/doctor/station/list")
        setListStation(
            JSON.parse(Data)
        )
        Ref.current.style.opacity = "1"
        Ref.current.style.visibility = "visible"
    }

    // เมื่อเลือกจาก dropdown ให้เติมรหัสศูนย์ในฟิลด์
const handleStationChange = (event) => {
    const selectedStationId = event.target.value
    const selectedStation = ListStation.find(
        (station) => station.id === parseInt(selectedStationId)
    );
    if (selectedStation) {
        id_station.current.value = selectedStation.id_station; // เติมรหัสศูนย์
    } else {
        id_station.current.value = "" // ล้างค่า ถ้าไม่มีศูนย์ตรงกัน
    }
    checkValue(); // ตรวจสอบค่าเพื่อเปิดใช้งานปุ่มยืนยัน
};




    const close = () => {
        Ref.current.style.opacity = "0"
        Ref.current.style.visibility = "hidden"
        setTimeout(()=>{
            setPopup(<></>)
        } , 500)
    }

    const confirm = async () => {
        const first = firstname.current
        const last = lastname.current
        const sta = station.current
        const pw = password.current

        if(first.value && last.value && sta.value && pw.value) {
            clientMo.LoadingPage()
            setTimeout( async ()=>{
                const result = await clientMo.post('/api/doctor/savePersonal' , {
                    firstname:first.value,
                    lastname:last.value,
                    station:sta.value,
                    username:id_doctor,
                    password:pw.value
                })
                if(result === "pass"){
                    main.socket.disconnect().connect()
                    main.setMain(<Doctor isClick={1} setMain={main.setMain} socket={main.socket} username={id_doctor} password={pw.value}/>)
                } else if(result === "password") {
                    pw.setAttribute('err' , "")
                    pw.setAttribute('placeholder' , "รหัสผ่านไม่ถูกต้อง")
                    pw.value = ""
                } else if(result === "too_many_attempts") {
                    pw.setAttribute('err' , "")
                    pw.setAttribute('placeholder' , "ผิดหลายครั้งเกินไป รอ 15 นาที")
                    pw.value = ""
                } else if (result === "account") {
                    Err.current.innerHTML = "บัญชีถูกระงับ กรุณาติดต่อผู้ดูแลระบบ"
                    Err.current.setAttribute("show" , "")
                    close()
                }
    
                clientMo.unLoadingPage()
            } , 1000)
        }
    }

    const checkValue = () => {
        const first = firstname.current.value.trim()
        const last = lastname.current.value.trim()
        const sta = station.current.value
        const idsta = id_station.current.value
        const pw = password.current.value.trim()
    
        if (first && last && sta && idsta && pw) {
            btConfirm.current.setAttribute("confirm", "") // เปิดใช้งานปุ่ม
        } else {
            btConfirm.current.removeAttribute("confirm") // ปิดปุ่ม
        }
    }
    

    return (
        <section id="form-personal-doctor">
            <span className="head">ยืนยันตัวตนเจ้าหน้าที่</span>
            <div className="form">
                <div className="id">
                    <span>รหัสประตัวเจ้าหน้าที่</span>
                    <input readOnly value={id_doctor}></input>
                </div>
                <div className="profile">
                    <div className="input-field">
                        <span>ชื่อ</span>
                        <input onChange={checkValue} ref={firstname} placeholder="ภาษาไทย ไม่มีคำนำหน้า เช่น สมชาย"></input>
                    </div>
                    <div className="input-field">
                        <span>นามสกุล</span>
                        <input onChange={checkValue} ref={lastname} placeholder="ภาษาไทย เช่น สุขใจ"></input>
                    </div>
                    <div className="input-field">
                        <span>ศูนย์ปฏิบัติหน้าที่</span>
                        <select onChange={handleStationChange} ref={station} defaultValue={""}>
                            <option value={""} disabled>เลือกศูนย์</option>
                            {ListStation.map((val , key)=>(
                <option key={key} value={val.id}>{val.name}</option>
            ))}
                        </select>
                    </div>
                    <div className="input-field">
                        <span>รหัสศูนย์โครงการ</span>
                        <input readOnly
                            ref={id_station}
                            placeholder="รหัสศูนย์ปฏิบัติหน้าที่"
                            
                        />
                    </div>
                </div>
                <div className="password">
                    <input onChange={checkValue} ref={password} autoComplete="off" type="password" placeholder="รหัสผ่าน"/>
                </div>
            </div>
            <div className="bt">
                <button onClick={close} className="cancel">ยกเลิก</button>
                <button ref={btConfirm} onClick={confirm} className="submit">ยืนยัน</button>
            </div>
        </section>
    )
}

export default Login


    // componentDidMount() {
    //     let pathcheck = window.location.pathname.split("/").filter((val , index)=>(val != ""))
    //     // if(this.props.state && pathcheck[0] === "doctor" && pathcheck.length == 1) {
    //     //     window.history.replaceState({} , null , '/doctor')
    //     // }
    //     // else {
    //     //     window.history.pushState({} , null , '/doctor')
    //     // }
    //     // else window.history.replaceState({} , null , '/')
    // }
// const submitFrom = (e) => {
    //     if(e.target[0].value != '' && e.target[1].value != ''){
    //         this.setState({formPersonal : <></>})
    //         clientMo.rmAction('#loading' , 'hide' , 0)
    //         const formData = {
    //             username : e.target[0].value,
    //             password : e.target[1].value
    //         }

    //         setTimeout(()=>{
    //             clientMo.post('/api/doctor/auth' , formData).then((context)=>{
    //                 let errorLogin = document.querySelector('.error-login')
    //                 errorLogin.classList.add('hide')
    //                 errorLogin.innerHTML = ""
    //                 if(context == "pass") {
    //                     setMain(<Doctor type={1} socket={socket} main={setMain}/>)
                        
    //                 } else if (context == "account") {
    //                     errorLogin.classList.remove('hide')
    //                     errorLogin.innerHTML = "บัญชีถูกระงับ กรุณาติดต่อผู้ดูแลระบบ"
    //                     for(let x = 0; x < e.target.length-1; x++) {
    //                         e.target[x].removeAttribute('style')
    //                         document.querySelector('.content-user .label-login').classList.remove('moveOn')
    //                         document.querySelector('.content-pw .label-login').classList.remove('moveOn')
    //                         document.querySelector('.content-pw').removeAttribute('style')
    //                         e.target[x].value = ''
    //                     }
    //                 } else if (context.indexOf("wait") >= 0) {
    //                     let id = context.split(':')
    //                     document.querySelector("#box-login-doctor #form-personal").setAttribute("show" , "")
    //                     for(let x = 0; x < e.target.length-1; x++) {
    //                         e.target[x].removeAttribute('style')
    //                         document.querySelector('.content-user .label-login').classList.remove('moveOn')
    //                         document.querySelector('.content-pw .label-login').classList.remove('moveOn')
    //                         document.querySelector('.content-pw').removeAttribute('style')
    //                         e.target[x].value = ''
    //                     }
    //                     this.setState({
    //                         formPersonal : <FormPersonal id={id[1]} ele={this} main={this.props.main} socket={this.props.socket}/>
    //                     })
    //                 }
    //                 else {
    //                     errorLogin.classList.remove('hide')
    //                     errorLogin.innerHTML = "รหัสประจำตัวหรือรหัสผ่านไม่ถูกต้อง กรุณาลองอีกครั้ง."
    //                     for(let x = 0; x < e.target.length-1; x++) {
    //                         e.target[x].removeAttribute('style')
    //                         document.querySelector('.content-user .label-login').classList.remove('moveOn')
    //                         document.querySelector('.content-pw .label-login').classList.remove('moveOn')
    //                         document.querySelector('.content-pw').removeAttribute('style')
    //                         e.target[x].value = ''
    //                     }
    //                 }
    //                 clientMo.addAction('#loading' , 'hide' , 1500)
    //             })
    //         } , 1500)
    //     } else {
    //         for(let x = 0; x < e.target.length-1; x++) {
    //             (e.target[x].value == "") ? e.target[x].classList.add('empty') : e.target[x].classList.remove('empty');
    //         }
    //     }
    //     e.preventDefault()
    // }

    // return (
        // <div id="box-login-doctor">
        //     <div id="form-personal">{formPersonal}</div>
        //     <form autoComplete="off" onSubmit={submitFrom} className="content-login">
        //         <div className="Logo-App"><img width={150}  src="/logo2.png"></img></div>
        //         <label className="content-user">
        //             <span className="label-login">รหัสประจำตัวผู้ส่งเสริม</span>
        //             <input defaultValue={InputUser} autoComplete="off" onChange={changeValUs} className="inputForm" type="text" name="username" placeholder="รหัสประจำตัวผู้ส่งเสริม"/>
        //         </label>
        //         <label className="content-pw">
        //             <span className="label-login">รหัสผ่าน</span>
        //             <input autoComplete="off" onChange={changeValPw} className="inputForm" type="password" name="password" placeholder="รหัสผ่าน"/>
        //         </label>
        //         <button type="submit" className="bt-submit-form">เข้าสู่ระบบ</button>
        //         <p className="error-login hide"></p>
        //     </form>
        // </div>
    // )

    // class FormPersonal extends Component {
//     constructor(){
//         super();
//         this.state = {
//             error : <></>,
//             ListStation : <></>
//         }
//     }

//     componentDidMount(){
//         clientMo.post("/api/doctor/station/list").then((val)=>{
//             this.setState({
//                 ListStation : JSON.parse(val).map((val , key)=>(
//                     <option key={key} value={val.id}>{val.name_station}</option>
//                 ))
//             })
//         })
//     }

//     confirm = () => {
//         let firstname = document.querySelector("#box-login-doctor #form-personal #firstname")
//         let lastname = document.querySelector("#box-login-doctor #form-personal #lastname")
//         let station = document.querySelector("#box-login-doctor #form-personal #station")
//         let password = document.querySelector("#box-login-doctor #form-personal #password")

//         if(firstname.value && lastname.value && station.value && password.value) {
//             clientMo.rmAction('#loading' , 'hide' , 0)
//             document.querySelectorAll("#box-login-doctor #form-personal .field-personal").forEach((val , key) => {
//                 val.removeAttribute('request')
//             })
//             setTimeout(()=>{
//                 clientMo.post('/api/doctor/savePersonal' , {
//                     firstname:firstname.value,
//                     lastname:lastname.value,
//                     station:station.value,
//                     username:this.props.id,
//                     password:password.value
//                 }).then((result)=>{
//                     if(result === "pass"){
//                         this.props.main.setState({
//                             body : <Doctor type={1} main={this.props.main} socket={this.props.socket}/>
//                         })
//                     } else if(result === "password") {
//                         password.setAttribute('error' , "")
//                         password.setAttribute('placeholder' , "รหัสผ่านไม่ถูกต้อง")
//                         password.value = ""
//                     } else if (result === "account") {
//                         let eleError = document.querySelector('#box-login-doctor #form-personal #account-error')
//                         eleError.setAttribute("show" , "")
//                         this.setState({
//                             error : <ShowError ele={this}/>
//                         })
//                     }
    
//                     clientMo.unLoadingPage()
//                 })
//             } , 1500)
//         } else {
//             document.querySelectorAll("#box-login-doctor #form-personal .field-personal").forEach((val , key) => {
//                 (!val.value) ? val.setAttribute('request' , "") : val.removeAttribute('request')
//             })
//         }
//     }

//     cancel = () => {
//         document.querySelector("#box-login-doctor #form-personal").removeAttribute("show")
//         setTimeout(()=>{
//             this.props.ele.setState({
//                 formPersonal : <></>
//             })
//         } , 1000)
//     }

//     render(){
//         return(
//             <>
//             <div id="account-error">
//                 {this.state.error}
//             </div>
//             <div id="form">
//                 <div id="id-doctor">
//                     รหัสประจำตัว
//                     <input value={this.props.id} readOnly></input>
//                 </div>
//                 <div id="form-input">
//                     <div id="fullname">
//                         <div id="input-firstname">
//                             <span>ชื่อ</span>
//                             <input type="text" id="firstname" className="field-personal"></input>
//                         </div>
//                         <div id="input-lastname">
//                             <span>นามสกุล</span>
//                             <input type="text" id="lastname" className="field-personal"></input>
//                         </div>
//                     </div>
//                     <div id="station-farm">
//                         <span>ศูนย์ปฏิบัติหน้าที่</span>
//                         <select id="station" className="field-personal" defaultValue={0}>
//                             <option value={0}>เลือกศูนย์</option>
//                             {this.state.ListStation}
//                         </select>
//                         {/* <input type="text" id="station" className="field-personal"></input> */}
//                     </div>
//                 </div>
//                 <div id="field-password">
//                     <input id="password" placeholder="รหัสผ่าน" type="password" className="field-personal"></input>
//                 </div>
//                 <div id="confirm">
//                     <button id="bt-cancel" onClick={this.cancel}>ยกเลิก</button>
//                     <button id="bt-confirm" onClick={this.confirm}>บันทึกข้อมูล</button>
//                 </div>
//             </div>
//             </>
//         )
//     }
// }

// class ShowError extends Component {

//     confirm = () => {
//         document.querySelector("#box-login-doctor #form-personal").removeAttribute("show")
//         setTimeout(()=>{
//             this.props.ele.setState({
//                 formPersonal : <></>
//             })
//         } , 1000)
//     }

//     render() {
//         return(
//             <div id="error-account">
//                 <div>บัญชีถูกระงับ กรุณาติดต่อผู้ดูแลระบบ</div>
//                 <button onClick={this.confirm}>ตกลง</button>
//             </div>
//         )
//     }
// }