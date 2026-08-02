const express = require('express');
const pageController = require('../controllers/pageController');
const { requireAuth } = require('../middleware/authMiddleware');

function createPageRoutes() {
    const router = express.Router();
    router.get('/', (req, res) => {
        if (req.session && req.session.account) {
            return res.redirect('/dashboard');
        }
        return res.redirect('/login');
    });
    router.get('/login', pageController.showLogin);
    router.post('/login', pageController.login);
    router.post('/logout', requireAuth, pageController.logout);

    router.get('/dashboard', requireAuth, pageController.dashboard);
    router.get('/services', requireAuth, pageController.servicesPage);
    router.get('/cameras', requireAuth, pageController.camerasPage);
    router.get('/gates', requireAuth, pageController.gatesPage);
    router.get('/components', requireAuth, pageController.componentsPage);
    router.get('/dataset', requireAuth, pageController.datasetPage);
    router.get('/registry', requireAuth, pageController.registryPage);
    router.get('/history', requireAuth, pageController.historyPage);
    return router;
}

module.exports = { createPageRoutes };
