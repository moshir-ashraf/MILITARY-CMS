const { authenticateAccount } = require('../services/authService');

function getContainer(req) {
    return req.app.locals.container;
}

function showLogin(req, res) {
    if (req.session && req.session.account) {
        return res.redirect('/dashboard');
    }
    return res.render('login', {
        errorMessage: null,
        appName: req.t('app.name')
    });
}

async function login(req, res) {
    const result = await authenticateAccount(req.body.username, req.body.password);
    if (result.status !== 'OK') {
        return res.status(401).render('login', {
            errorMessage: result.status === 'AWAITING_APPROVAL'
                ? req.t('auth.awaitingApproval')
                : req.t('auth.invalidCredentials'),
            appName: req.t('app.name')
        });
    }
    req.session.account = result.account;
    return res.redirect('/dashboard');
}

function logout(req, res) {
    req.session.destroy(() => {
        res.redirect('/login');
    });
}

async function dashboard(req, res) {
    const container = getContainer(req);
    const stats = await container.analyticsService.getDashboardStats();
    const cameras = container.cameraManager.list();
    const alerts = await container.alertManager.listRecent(10);
    const components = container.componentManager.list();
    const registry = await container.analyticsService.listVehicleRegistry();
    const visits = await container.analyticsService.listVehicleVisits(20);
    const dependencies = container.rtspAdapterService && container.rtspAdapterService.getRuntimeInfo
        ? container.rtspAdapterService.getRuntimeInfo()
        : { ffmpegExecutable: '', ffmpegAvailable: false };
    return res.render('dashboard', {
        account: req.session.account,
        stats,
        camerasOnline: cameras.filter((camera) => camera.health === 'Online').length,
        recentAlerts: alerts,
        recentActivity: stats.recentActivity || [],
        vehicleRegistry: registry,
        recentVisits: visits,
        components,
        dependencies,
        appName: req.t('app.name')
    });
}

function camerasPage(req, res) {
    return res.render('cameras', {
        account: req.session.account,
        appName: req.t('app.name')
    });
}

function gatesPage(req, res) {
    return res.render('gates', {
        account: req.session.account,
        appName: req.t('app.name')
    });
}

function componentsPage(req, res) {
    return res.render('components', {
        account: req.session.account,
        appName: req.t('app.name')
    });
}

function datasetPage(req, res) {
    return res.render('dataset', {
        account: req.session.account,
        appName: req.t('app.name')
    });
}

module.exports = {
    showLogin,
    login,
    logout,
    dashboard,
    camerasPage,
    gatesPage,
    componentsPage,
    datasetPage
};
