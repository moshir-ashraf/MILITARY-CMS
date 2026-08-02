const fs = require('fs/promises');
const path = require('path');
const { spawn } = require('child_process');

class LocalVisionServiceHost {
    constructor({ logger, rootPath, config }) {
        this.logger = logger;
        this.rootPath = rootPath;
        this.config = config;
        this.process = null;
        this.ready = false;
        this.endpoint = '';
    }

    async initialize() {
        const servicePath = path.join(this.rootPath, 'vision-service', 'server.py');
        const healthPath = path.join(this.rootPath, 'vision-service', '.vision-service-running');
        const settings = this.config.getSystem().visionService || {};

        this.endpoint = String(settings.endpoint || '').trim() || 'http://127.0.0.1:8088';
        if (String(settings.endpoint || '').trim()) {
            this.ready = true;
            this.logger.info('Vision service endpoint already configured', { endpoint: this.endpoint });
            return;
        }

        try {
            await fs.access(servicePath);
        } catch {
            this.logger.warn('Local vision service script not found', { servicePath });
            return;
        }

        const command = await this.resolveLauncherCommand();
        if (!command) {
            this.logger.warn('No local Python launcher available for vision service');
            return;
        }

        const args = command.kind === 'uv'
            ? ['run', 'python', servicePath]
            : command.kind === 'py'
                ? ['-3', servicePath]
                : [servicePath];

        this.process = spawn(command.executable, args, {
            cwd: this.rootPath,
            env: {
                ...process.env,
                VISION_HOST: '127.0.0.1',
                VISION_PORT: '8088',
                VISION_MODEL_PATH: path.join(this.rootPath, 'models', 'yolo11n.pt'),
                VISION_TRACKER_PATH: path.join(this.rootPath, 'models', 'bytetrack.yaml')
            },
            stdio: ['ignore', 'pipe', 'pipe'],
            windowsHide: true
        });

        this.process.stdout.on('data', (chunk) => {
            this.logger.info('vision-service', { line: String(chunk).trim() });
        });

        this.process.stderr.on('data', (chunk) => {
            const line = String(chunk).trim();
            if (line) {
                this.logger.warn('vision-service', { line });
            }
        });

        this.process.on('exit', (code, signal) => {
            this.ready = false;
            this.process = null;
            this.logger.warn('Local vision service exited', { code, signal });
            try {
                require('fs').unlinkSync(healthPath);
            } catch {
            }
        });

        try {
            await this.waitUntilReady();
            this.ready = true;
            this.logger.info('Local vision service started', { endpoint: this.endpoint });
        } catch (error) {
            this.logger.warn('Local vision service did not become ready, continuing with fallback', {
                endpoint: this.endpoint,
                error: error.message
            });
        }
    }

    async resolveLauncherCommand() {
        if (await this.commandExists('uv')) {
            return { executable: 'uv', kind: 'uv' };
        }
        if (await this.commandExists('py')) {
            return { executable: 'py', kind: 'py' };
        }
        if (await this.commandExists('python3')) {
            return { executable: 'python3', kind: 'python3' };
        }
        if (await this.commandExists('python')) {
            return { executable: 'python', kind: 'python' };
        }
        return null;
    }

    commandExists(command) {
        return new Promise((resolve) => {
            const checker = process.platform === 'win32' ? 'where' : 'command -v';
            const probe = process.platform === 'win32'
                ? spawn('where', [command], { stdio: 'ignore' })
                : spawn('sh', ['-c', `${checker} ${command}`], { stdio: 'ignore' });
            probe.on('error', () => resolve(false));
            probe.on('exit', (code) => resolve(code === 0));
        });
    }

    waitUntilReady() {
        return new Promise((resolve, reject) => {
            const startedAt = Date.now();
            const attempt = async () => {
                try {
                    const response = await fetch(`${this.endpoint}/health`);
                    if (response.ok) {
                        resolve();
                        return;
                    }
                } catch {
                }

                if (Date.now() - startedAt > 30000) {
                    reject(new Error('Vision service did not become ready in time'));
                    return;
                }

                setTimeout(attempt, 500);
            };
            attempt();
        });
    }

    async stop() {
        if (!this.process) {
            return;
        }
        const proc = this.process;
        this.process = null;
        this.ready = false;
        try {
            proc.kill('SIGTERM');
        } catch {
        }
    }
}

module.exports = LocalVisionServiceHost;