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
        if (level === 'ERROR') {
            console.error(line);
            return;
        }
        if (level === 'WARN') {
            console.warn(line);
            return;
        }
        console.log(line);
    }
}

module.exports = LoggingService;
