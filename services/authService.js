const bcrypt = require('bcryptjs');
const { findUserByUsername, toSessionAccount } = require('../repositories/userRepository');

async function authenticateAccount(username, password) {
    const normalizedUsername = String(username || '').trim();
    const normalizedPassword = String(password || '');
    const account = findUserByUsername(normalizedUsername);
    if (!account) {
        return { status: 'INVALID_CREDENTIALS', account: null };
    }

    const validPassword = await bcrypt.compare(normalizedPassword, String(account.password_hash || ''));
    if (!validPassword) {
        return { status: 'INVALID_CREDENTIALS', account: null };
    }
    if (account.approved !== true) {
        return { status: 'AWAITING_APPROVAL', account: toSessionAccount(account) };
    }

    return { status: 'OK', account: toSessionAccount(account) };
}

module.exports = {
    authenticateAccount
};
