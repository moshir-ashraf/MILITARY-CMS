function requireAuth(req, res, next) {
    if (!req.session || !req.session.account) {
        if (req.path.startsWith('/api/')) {
            return res.status(401).json({ success: false, message: 'Login required' });
        }
        return res.redirect('/login');
    }
    return next();
}

function requireRole(role) {
    return (req, res, next) => {
        if (!req.session || !req.session.account) {
            if (req.path.startsWith('/api/')) {
                return res.status(401).json({ success: false, message: 'Login required' });
            }
            return res.redirect('/login');
        }
        if (req.session.account.role !== role) {
            if (req.path.startsWith('/api/')) {
                return res.status(403).json({ success: false, message: 'Unauthorized' });
            }
            return res.status(403).render('status', {
                statusCode: 403,
                title: 'Unauthorized',
                message: 'You are not allowed to access this page.',
                backUrl: '/dashboard',
                backLabel: 'Back',
                appName: 'Security Gate Analytics'
            });
        }
        return next();
    };
}

module.exports = {
    requireAuth,
    requireRole
};
