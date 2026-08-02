const fs = require('fs');
const path = require('path');

class LoggingService {
    constructor({ logFilePath }) {
        this.logFilePath = logFilePath;
        fs.mkdirSync(path.dirname(logFilePath), { recursive: true });
    }

    info(message, details) {
        this.write('INFO', message, details);
    }

    warn(message, details) {
        this.write('WARN', message, details);
    }

    error(message, details) {
        this.write('ERROR', message, details);
    }

    write(level, message, details) {
        const timestamp = new Date().toISOString();
        const payload = {
            timestamp,
            level,
            message,
            details: details || null
        };
        const line = JSON.stringify(payload);
        fs.appendFileSync(this.logFilePath, `${line}\n`, 'utf8');
    }

    readRecentEntries(limit = 20) {
        try {
            const raw = fs.readFileSync(this.logFilePath, 'utf8');
            const lines = raw.trim().split(/\r?\n/).filter(Boolean);
            return lines.slice(Math.max(lines.length - Math.max(1, Number(limit) || 20), 0)).map((line) => {
                try {
                    return JSON.parse(line);
                } catch {
                    return {
                        timestamp: '',
                        level: 'INFO',
                        message: line,
                        details: null
                    };
                }
            });
        } catch {
            return [];
        }
    }
}

module.exports = LoggingService;
