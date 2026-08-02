const express = require('express');
const { createPageRoutes } = require('./pageRoutes');
const { createApiRoutes } = require('./apiRoutes');

function createRootRouter() {
    const router = express.Router();
    router.use('/', createPageRoutes());
    router.use('/api', createApiRoutes());
    return router;
}

module.exports = { createRootRouter };
