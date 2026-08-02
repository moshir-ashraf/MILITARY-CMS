function createLocalizationMiddleware() {
    return (req, res, next) => {
        req.locale = 'en';
        req.t = (key) => key;
        res.locals.locale = 'en';
        res.locals.dir = 'ltr';
        res.locals.supportedLocales = ['en'];
        res.locals.t = req.t;
        next();
    };
}

module.exports = {
    createLocalizationMiddleware
};
