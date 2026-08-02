require('dotenv').config();

const path = require('path');
const express = require('express');
const session = require('express-session');
const { createLocalizationMiddleware } = require('./i18n');
const { createRootRouter } = require('./routes');
const { bootstrap } = require('./core/bootstrap');

async function start() {
    const app = express();
    const host = process.env.HOST || '0.0.0.0';
    const port = Number(process.env.PORT || 3000);

    app.set('view engine', 'ejs');
    app.set('views', path.join(__dirname, 'views'));

    app.use('/public', express.static(path.join(__dirname, 'public')));
    app.use('/assets', express.static(path.join(__dirname, 'assests')));
    app.use(express.urlencoded({ extended: true }));
    app.use(express.json({ limit: '2mb' }));
    app.use(session({
        name: process.env.SESSION_NAME || 'security-gate.sid',
        secret: process.env.SESSION_SECRET || 'security-gate-secret',
        resave: false,
        saveUninitialized: false,
        cookie: {
            maxAge: Number(process.env.SESSION_MAX_AGE_MS || 86400000)
        }
    }));
    app.use(createLocalizationMiddleware());

    const container = await bootstrap({
        rootPath: __dirname
    });
    app.locals.container = container;
    app.locals.inlineBrandIconDataUrl = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%230b3b5a'/%3E%3Cpath d='M18 18h28v28H18z' fill='%2306b6d4'/%3E%3Cpath d='M24 24h16v4H24zm0 8h16v4H24zm0 8h10v4H24z' fill='white'/%3E%3C/svg%3E";

    app.use(createRootRouter());

    app.use((req, res) => {
        res.status(404).render('status', {
            statusCode: 404,
            title: req.t('status.notFoundTitle'),
            message: req.t('status.notFoundMessage'),
            backUrl: req.session && req.session.account ? '/dashboard' : '/login',
            backLabel: req.t('common.back'),
            appName: req.t('app.name')
        });
    });

    app.use((error, req, res, next) => {
        if (res.headersSent) {
            return next(error);
        }
        console.error(error);
        return res.status(500).render('status', {
            statusCode: 500,
            title: req.t('status.serverErrorTitle'),
            message: req.t('status.serverErrorMessage'),
            backUrl: req.session && req.session.account ? '/dashboard' : '/login',
            backLabel: req.t('common.back'),
            appName: req.t('app.name')
        });
    });

    const server = app.listen(port, host, () => {
        console.log(`Security Gate Analytics running on http://${host}:${port}`);
    });

    async function shutdown() {
        try {
            if (container.localVisionServiceHost && container.localVisionServiceHost.stop) {
                await container.localVisionServiceHost.stop();
            }
        } catch (error) {
            console.error('Failed stopping local vision service', error);
        }
        try {
            server.close(() => process.exit(0));
        } catch {
            process.exit(0);
        }
    }

    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
}

start().catch((error) => {
    console.error('Failed to start application', error);
    process.exitCode = 1;
});
