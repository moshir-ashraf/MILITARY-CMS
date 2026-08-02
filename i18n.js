const fs = require('fs');
const path = require('path');

const LOCALES_DIR = path.join(__dirname, 'locales');
const SUPPORTED_LOCALES = ['en', 'ar'];
const DEFAULT_LOCALE = 'ar';

function loadLocale(locale) {
    try {
        const filePath = path.join(LOCALES_DIR, `${locale}.json`);
        return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch (error) {
        return {};
    }
}

const dictionaries = SUPPORTED_LOCALES.reduce((acc, locale) => {
    acc[locale] = loadLocale(locale);
    return acc;
}, {});

function resolveLocale(value) {
    const input = String(value || '').trim().toLowerCase();
    return SUPPORTED_LOCALES.includes(input) ? input : DEFAULT_LOCALE;
}

function getByPath(root, key) {
    return key.split('.').reduce((acc, part) => {
        if (acc && Object.prototype.hasOwnProperty.call(acc, part)) {
            return acc[part];
        }
        return null;
    }, root);
}

function formatTemplate(value, params) {
    return Object.keys(params || {}).reduce((acc, key) => {
        return acc.replace(new RegExp(`{{\\s*${key}\\s*}}`, 'g'), String(params[key]));
    }, value);
}

function translate(locale, key, params) {
    const dictionary = dictionaries[resolveLocale(locale)] || {};
    const value = getByPath(dictionary, key);
    if (typeof value === 'string') {
        return formatTemplate(value, params || {});
    }
    return key;
}

function createLocalizationMiddleware() {
    return (req, res, next) => {
        if (req.query && req.query.lang) {
            req.session.locale = resolveLocale(req.query.lang);
        }
        const activeLocale = resolveLocale(req.session && req.session.locale);
        req.locale = activeLocale;
        req.t = (key, params) => translate(activeLocale, key, params);
        res.locals.locale = activeLocale;
        res.locals.dir = activeLocale === 'ar' ? 'rtl' : 'ltr';
        res.locals.supportedLocales = SUPPORTED_LOCALES;
        res.locals.t = req.t;
        next();
    };
}

module.exports = { createLocalizationMiddleware };
