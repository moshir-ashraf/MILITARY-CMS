const { authenticateAccount } = require('../services/authService');

function normalizeUrl(value) {
    return String(value || '').trim().replace(/\/$/, '');
}

function resolveServiceEndpoints(req) {
    const container = getContainer(req);
    const system = container && container.config && container.config.getSystem ? container.config.getSystem() : {};
    const visionConfig = system.visionService || {};
    const workerHost = String(process.env.WORKER_HOST || '').trim();
    const workerPort = String(process.env.WORKER_PORT || '').trim();
    const visionHost = String(process.env.VISION_HOST || '').trim();
    const visionPort = String(process.env.VISION_PORT || '').trim();
    const workerUrl = normalizeUrl(process.env.WORKER_SERVICE_ENDPOINT || (workerHost && workerPort ? `http://${workerHost}:${workerPort}` : ''));
    const visionUrl = normalizeUrl(process.env.VISION_SERVICE_ENDPOINT || (visionHost && visionPort ? `http://${visionHost}:${visionPort}` : visionConfig.endpoint || ''));
    return {
        appUrl: '/dashboard',
        servicesUrl: '/services',
        workerUrl,
        visionUrl
    };
}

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
    const serviceLinks = resolveServiceEndpoints(req);
    return res.render('dashboard', {
        account: req.session.account,
        stats,
        camerasOnline: cameras.filter((camera) => camera.health === 'Online').length,
        recentActivity: stats.recentActivity || [],
        components,
        vision,
        serviceLinks,
        appName: req.t('app.name')
    });
}

function servicesPage(req, res) {
    const container = getContainer(req);
    const logs = container.logger && container.logger.readRecentEntries ? container.logger.readRecentEntries(18) : [];
    const vision = container.visionServiceClient && container.visionServiceClient.getStatus
        ? container.visionServiceClient.getStatus()
        : { health: 'Unknown', mode: 'fallback', modelId: 'yolo11n-coco', ready: false };
    const serviceLinks = resolveServiceEndpoints(req);
    return res.render('services', {
        account: req.session.account,
        appName: req.t('app.name'),
        serviceLinks,
        logs,
        appStatus: {
            name: 'UI App',
            health: 'Running',
            details: 'Dashboard and API shell'
        },
        workerStatus: {
            name: 'Worker',
            health: 'Configured',
            details: serviceLinks.workerUrl || 'Set WORKER_SERVICE_ENDPOINT in .env'
        },
        visionStatus: {
            name: 'Vision',
            health: vision.health || 'Unknown',
            details: `${vision.mode || 'fallback'} · ${vision.modelId || ''}`.trim()
        }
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

function registryPage(req, res) {
    return res.render('registry', {
        account: req.session.account,
        appName: req.t('app.name')
    });
}

function historyPage(req, res) {
    return res.render('history', {
        account: req.session.account,
        appName: req.t('app.name')
    });
}

module.exports = {
    showLogin,
    login,
    logout,
    dashboard,
    servicesPage,
    camerasPage,
    gatesPage,
    componentsPage,
    datasetPage,
    registryPage,
    historyPage
};
