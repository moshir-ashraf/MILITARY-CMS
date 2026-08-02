function requireAuth(req, res, next) {
    const loginRequiredMessage = req.t ? req.t('auth.loginRequired') : 'Login required';
    if ((req.originalUrl || '').startsWith('/api/internal/')) {
        return next();
    }
    if (!req.session || !req.session.account) {
        if (req.path.startsWith('/api/')) {
            return res.status(401).json({ success: false, message: loginRequiredMessage });
        }
        return res.redirect('/login');
    }
    return next();
}

function requireRole(role) {
    return (req, res, next) => {
        const loginRequiredMessage = req.t ? req.t('auth.loginRequired') : 'Login required';
        const unauthorizedMessage = req.t ? req.t('auth.unauthorized') : 'Unauthorized';
        if ((req.originalUrl || '').startsWith('/api/internal/')) {
            return next();
        }
        if (!req.session || !req.session.account) {
            if (req.path.startsWith('/api/')) {
                return res.status(401).json({ success: false, message: loginRequiredMessage });
            }
            return res.redirect('/login');
        }
        if (req.session.account.role !== role) {
            if (req.path.startsWith('/api/')) {
                return res.status(403).json({ success: false, message: unauthorizedMessage });
            }
            return res.status(403).render('status', {
                statusCode: 403,
                title: 'Unauthorized',
                message: unauthorizedMessage,
                backUrl: '/dashboard',
                backLabel: 'Back',
                appName: req.t ? req.t('app.name') : 'Security Gate Analytics'
            });
        }
        return next();
    };
}

module.exports = {
    requireAuth,
    requireRole
};
