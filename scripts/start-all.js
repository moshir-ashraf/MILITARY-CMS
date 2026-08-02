require('dotenv').config({ override: true });

const { spawn } = require('child_process');
const path = require('path');

const rootPath = path.join(__dirname, '..');
const uiHost = process.env.HOST || process.env.UI_HOST || '127.0.0.1';
const uiPort = String(process.env.PORT || process.env.UI_PORT || '30004');
const workerHost = process.env.WORKER_HOST || '127.0.0.1';
const workerPort = String(process.env.WORKER_PORT || '3001');
const visionHost = process.env.VISION_HOST || '127.0.0.1';
const visionPort = String(process.env.VISION_PORT || '8088');

function normalizeHttpUrl(value, fallback) {
    const candidate = String(value || fallback || '').trim().replace(/\/$/, '');
    if (!candidate) {
        return '';
    }
    if (/^https?:\/\//i.test(candidate)) {
        return candidate;
    }
    return `http://${candidate}`;
}

const uiApiBaseUrl = normalizeHttpUrl(process.env.UI_API_BASE_URL, `http://${uiHost}:${uiPort}`);
const visionServiceEndpoint = normalizeHttpUrl(process.env.VISION_SERVICE_ENDPOINT, `http://${visionHost}:${visionPort}`);

function spawnProcess(name, command, args, extraEnv) {
    const child = spawn(command, args, {
        cwd: rootPath,
        env: {
            ...process.env,
            ...extraEnv
        },
        stdio: 'inherit',
        windowsHide: true
    });
    child.on('exit', (code, signal) => {
        if (code === 0) {
            return;
        }
        console.error(`${name} exited with code ${code} signal ${signal || 'null'}`);
        process.exitCode = 1;
    });
    return child;
}

const uiProcess = spawnProcess('ui', process.execPath, [path.join(rootPath, 'app.js')], {
    CMS_SPLIT_SERVICES: '1',
    ENABLE_LOCAL_VISION_SERVICE: '0',
    ENABLE_RTSP_ADAPTER: '0',
    ENABLE_SIMULATED_INGESTION: '0',
    DISABLE_CAMERA_HEALTH: '1',
    HOST: uiHost,
    PORT: uiPort,
    VISION_SERVICE_ENDPOINT: visionServiceEndpoint
});

const visionProcess = spawnProcess('vision', process.execPath, [path.join(rootPath, 'scripts', 'start-vision.js')], {
    VISION_HOST: visionHost,
    VISION_PORT: visionPort
});

const workerProcess = spawnProcess('worker', process.execPath, [path.join(rootPath, 'scripts', 'start-worker.js')], {
    UI_API_BASE_URL: uiApiBaseUrl,
    WORKER_HOST: workerHost,
    WORKER_PORT: workerPort,
    VISION_SERVICE_ENDPOINT: visionServiceEndpoint
});

function shutdown() {
    for (const child of [workerProcess, visionProcess, uiProcess]) {
        try {
            child.kill('SIGTERM');
        } catch {
        }
    }
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
