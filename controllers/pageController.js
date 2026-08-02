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
        appName: 'Security Gate Analytics'
    });
}

async function login(req, res) {
    const result = await authenticateAccount(req.body.username, req.body.password);
    if (result.status !== 'OK') {
        return res.status(401).render('login', {
            errorMessage: result.status === 'AWAITING_APPROVAL'
                ? 'Account awaiting approval.'
                : 'Invalid credentials.',
            appName: 'Security Gate Analytics'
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
    return res.render('dashboard', {
        account: req.session.account,
        stats,
        camerasOnline: cameras.filter((camera) => camera.health === 'Online').length,
        recentAlerts: alerts,
        components,
        appName: 'Security Gate Analytics'
    });
}

function camerasPage(req, res) {
    return res.render('cameras', {
        account: req.session.account,
        appName: 'Security Gate Analytics'
    });
}

function gatesPage(req, res) {
    return res.render('gates', {
        account: req.session.account,
        appName: 'Security Gate Analytics'
    });
}

function componentsPage(req, res) {
    return res.render('components', {
        account: req.session.account,
        appName: 'Security Gate Analytics'
    });
}

function datasetPage(req, res) {
    return res.render('dataset', {
        account: req.session.account,
        appName: 'Security Gate Analytics'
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
