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
    const components = container.componentManager.list();
    const vision = container.visionServiceClient && container.visionServiceClient.getStatus
        ? container.visionServiceClient.getStatus()
        : { health: 'Unknown', mode: 'fallback', modelId: 'yolo11n-coco', ready: false };
    return res.render('dashboard', {
        account: req.session.account,
        stats,
        camerasOnline: cameras.filter((camera) => camera.health === 'Online').length,
        recentActivity: stats.recentActivity || [],
        components,
        vision,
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
