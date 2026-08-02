require('dotenv').config({ override: true });

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const rootPath = path.join(__dirname, '..');
const servicePath = path.join(rootPath, 'vision-service', 'server.py');
const venvPython = process.platform === 'win32'
    ? path.join(rootPath, 'vision-service', '.venv', 'Scripts', 'python.exe')
    : path.join(rootPath, 'vision-service', '.venv', 'bin', 'python');

let executable = venvPython;
let args = [servicePath];

if (!fs.existsSync(executable)) {
    executable = process.platform === 'win32' ? 'py' : 'python3';
    args = process.platform === 'win32' ? ['-3', servicePath] : [servicePath];
}

const visionHost = process.env.VISION_HOST || '127.0.0.1';
const visionPort = process.env.VISION_PORT || '8088';

const child = spawn(executable, args, {
    cwd: rootPath,
    stdio: 'inherit',
    windowsHide: true,
    env: {
        ...process.env,
        VISION_HOST: visionHost,
        VISION_PORT: visionPort,
        VISION_MODEL_PATH: process.env.VISION_MODEL_PATH || path.join(rootPath, 'models', 'yolo11n.pt'),
        VISION_TRACKER_PATH: process.env.VISION_TRACKER_PATH || path.join(rootPath, 'models', 'bytetrack.yaml')
    }
});

child.on('exit', (code) => {
    process.exitCode = code || 0;
});