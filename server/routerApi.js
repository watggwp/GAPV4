'use strict';

module.exports = function router(app) {
    // router admin
    app.get('/admin' , (req, res) => {
        res.sendFile(__dirname.replace('\server' , '/build/admin/index.html'));
    });
    app.get('/admin/list' , (req, res) => {
        res.sendFile(__dirname.replace('\server' , '/build/admin/index.html'));
    });
    app.get('/admin/data' , (req, res) => {
        res.sendFile(__dirname.replace('\server' , '/build/admin/index.html'));
    });
    app.get('/admin/report' , (req, res) => {
        res.sendFile(__dirname.replace('\server' , '/build/admin/index.html'));
    });
    app.get('/admin/group' , (req, res) => {
        res.sendFile(__dirname.replace('\server' , '/build/admin/index.html'));
    });
    app.get('/admin/schedules' , (req, res) => {
        res.sendFile(__dirname.replace('\server' , '/build/admin/index.html'));
    });
    app.get('/admin/schedules/:station_id' , (req, res) => {
        res.sendFile(__dirname.replace('\server' , '/build/admin/index.html'));
    });
    app.get('/admin/schedules/:station_id/:plant_id' , (req, res) => {
        res.sendFile(__dirname.replace('\server' , '/build/admin/index.html'));
    });
    app.get('/admin/station' , (req, res) => {
        res.sendFile(__dirname.replace('\server' , '/build/admin/index.html'));
    });
    app.get('/admin/weather-station' , (req, res) => {
        res.sendFile(__dirname.replace('\server' , '/build/admin/index.html'));
    });
    app.get('/admin/form-plant' , (req, res) => {
        res.sendFile(__dirname.replace('\server' , '/build/admin/index.html'));
    });
 
    // router doctor
    app.get('/doctor' , (req, res) => {
        res.sendFile(__dirname.replace('\server' , '/build/doctor/index.html'));
    });
    app.get('/doctor/list' , (req, res) => {
        res.sendFile(__dirname.replace('\server' , '/build/doctor/index.html'));
    });
    app.get('/doctor/push' , (req, res) => {
        res.sendFile(__dirname.replace('\server' , '/build/doctor/index.html'));
    });
 
    // farmer
    app.get('/doctor/farmer' , (req, res) => {
        res.sendFile(__dirname.replace('\server' , '/build/doctor/index.html'));
    });
    app.get('/doctor/farmer/ap' , (req, res) => {
        res.sendFile(__dirname.replace('\server' , '/build/doctor/index.html'));
    });
    app.get('/doctor/farmer/wt' , (req, res) => {
        res.sendFile(__dirname.replace('\server' , '/build/doctor/index.html'));
    });
    app.get('/doctor/farmer/ap/:id_farmer' , (req, res) => {
        res.sendFile(__dirname.replace('\server' , '/build/doctor/index.html'));
    });
    app.get('/doctor/farmer/wt/:id_farmer' , (req, res) => {
        res.sendFile(__dirname.replace('\server' , '/build/doctor/index.html'));
    });
    app.get('/doctor/schedules' , (req, res) => {
        res.sendFile(__dirname.replace('\server' , '/build/doctor/index.html'));
    });
    app.get('/doctor/schedules/:schedule_id' , (req, res) => {
        res.sendFile(__dirname.replace('\server' , '/build/doctor/index.html'));
    });
    // farmer
 
    // form
    app.get('/doctor/form' , (req, res) => {
        res.sendFile(__dirname.replace('\server' , '/build/doctor/index.html'));
    });
    app.get('/doctor/data' , (req, res) => {
        res.sendFile(__dirname.replace('\server' , '/build/doctor/index.html'));
    });
    // form
 
    app.get('/doctor/export' , (req, res) => {
        res.sendFile(__dirname.replace('\server' , '/build/doctor/index.html'));
    });
    app.get('/doctor/listformfarm/approve' , (req, res) => {
        res.sendFile(__dirname.replace('\server' , '/build/doctor/index.html'));
    });
    app.get('/doctor/listformfarm/wait' , (req, res) => {
        res.sendFile(__dirname.replace('\server' , '/build/doctor/index.html'));
    });
    app.get('/doctor/logout' , (req, res) => {
        res.sendFile(__dirname.replace('\server' , '/build/doctor/index.html'));
    });
 
    // router farmer
    app.get('/farmer/signup' , (req, res) => {
        res.sendFile(__dirname.replace('\server' , '/build/farmer/index.html'));
    });

    app.get('/farmer/houses' , (req, res) => {
        res.sendFile(__dirname.replace('\server' , '/build/farmer/index.html'));
    });
    app.get('/farmer/houses/:greenhouse_id' , (req, res) => {
        res.sendFile(__dirname.replace('\server' , '/build/farmer/index.html'));
    });

    app.get('/farmer/house' , (req, res) => {
        res.sendFile(__dirname.replace('\server' , '/build/farmer/index.html'));
    });

    app.get('/farmer/weather-station' , (req, res) => {
        res.sendFile(__dirname.replace('\server' , '/build/farmer/index.html'));
    });

    app.get('/farmer/gap' , (req, res) => {
        res.sendFile(__dirname.replace('\server' , '/build/farmer/index.html'));
    });
    
    app.get('/farmer/form' , (req, res) => {
        res.sendFile(__dirname.replace('\server' , '/build/farmer/index.html'));
    });
    app.get('/farmer/form/:id_farm' , (req, res) => {
        res.sendFile(__dirname.replace('\server' , '/build/farmer/index.html'));
    });
    app.get('/farmer/form/:id_farm/information' , (req, res) => {
        res.sendFile(__dirname.replace('\server' , '/build/farmer/index.html'));
    });
    app.get('/farmer/form/:id_farm/cards' , (req, res) => {
        res.sendFile(__dirname.replace('\server' , '/build/farmer/index.html'));
    });
    app.get('/farmer/form/:id_farm/:id_form_plant/:page' , (req, res) => {
        res.sendFile(__dirname.replace('\server' , '/build/farmer/index.html'));
    });
    app.get('/farmer/form/:id_farm/:id_form_plant/:page/:sub_page' , (req, res) => {
        res.sendFile(__dirname.replace('\server' , '/build/farmer/index.html'));
    });
}