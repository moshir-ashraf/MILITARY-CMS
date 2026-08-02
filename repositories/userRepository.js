const fs = require('fs');
const path = require('path');

const USERS_FILE = path.join(__dirname, '..', 'data', 'users.json');

function readUsersFile() {
    const raw = fs.readFileSync(USERS_FILE, 'utf8');
    const parsed = JSON.parse(raw || '{}');
    return Array.isArray(parsed.users) ? parsed.users : [];
}

function findUserByUsername(username) {
    const normalized = String(username || '').trim();
    return readUsersFile().find((user) => user.username === normalized) || null;
}

function toSessionAccount(user) {
    if (!user) {
        return null;
    }
    return {
        username: user.username,
        displayName: user.displayName || user.username,
        role: user.role
    };
}

module.exports = {
    findUserByUsername,
    toSessionAccount
};
