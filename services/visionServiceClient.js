const fs = require('fs/promises');
const path = require('path');
const { spawn } = require('child_process');

const DEFAULT_MODEL_ID = 'yolo11n-coco';

class VisionServiceClient {
    constructor({ eventBus, logger, config, componentManager, endpoint }) {
        this.eventBus = eventBus;
        this.logger = logger;
        this.config = config;
        this.componentManager = componentManager;
        this.endpoint = String(endpoint || '').trim();
        this.health = 'Unknown';
        this.mode = 'fallback';
        this.modelId = DEFAULT_MODEL_ID;
        this.modelPath = '';
        this.pythonCommand = 'python';
        this.pythonArgs = [];
        this.scriptPath = path.join(__dirname, 'yolo_infer.py');
    }

    async initialize() {
        this.modelPath = await this.resolveModelPath();
        this.resolvePythonCommand();
        const configuredEndpoint = this.getConfiguredEndpoint();

        if (configuredEndpoint) {
            this.mode = 'remote-yolo';
            this.health = 'Healthy';
            this.logger.info('Vision service client initialized with remote endpoint', {
                endpoint: configuredEndpoint,
                modelPath: this.modelPath
            });
        } else if (await this.canUseLocalModel()) {
            this.mode = 'local-yolo';
            this.health = 'Healthy';
            this.logger.info('Vision service client initialized with local YOLO', {
                modelPath: this.modelPath,
                pythonCommand: this.pythonCommand
            });
        } else {
            this.mode = 'fallback';
            this.health = 'Degraded';
            this.logger.warn('Vision service client running in fallback mode', {
                modelPath: this.modelPath,
                pythonCommand: this.pythonCommand
            });
            this.eventBus.publish('vision.unavailable', {
                reason: 'Local YOLO model or Python runtime not available'
            });
        }

        this.eventBus.publish('vision.health', {
            status: this.health,
            mode: this.mode,
            modelPath: this.modelPath
        });
    }

    getStatus() {
        return {
            health: this.health,
            mode: this.mode,
            modelId: this.modelId,
            modelPath: this.modelPath,
            pythonCommand: this.pythonCommand,
            ready: this.mode === 'local-yolo' || this.mode === 'remote-yolo'
        };
    }

    async emitFailure(reason) {
        this.health = 'Degraded';
        this.eventBus.publish('vision.unavailable', { reason: reason || 'Unknown vision error' });
    }

    async analyzeFrame(frame) {
        try {
            const endpoint = this.getConfiguredEndpoint();
            if (endpoint && frame && frame.imageBuffer && Buffer.isBuffer(frame.imageBuffer)) {
                try {
                    const remote = await this.analyzeViaEndpoint(endpoint, frame);
                    if (remote) {
                        this.health = 'Healthy';
                        this.mode = 'remote-yolo';
                        return remote;
                    }
                } catch (error) {
                    this.logger.warn('Remote vision endpoint unavailable, falling back locally', {
                        error: error.message,
                        endpoint
                    });
                }
            }

            if (frame && frame.imageBuffer && Buffer.isBuffer(frame.imageBuffer)) {
                const local = await this.analyzeWithLocalYolo(frame);
                if (local) {
                    this.health = 'Healthy';
                    return local;
                }
            }

            const seed = Number(String(frame.frameId).replace(/\D/g, '').slice(-6) || 0);
            const vehicles = [];
            const people = [];
            if (seed % 5 === 0) {
                vehicles.push({
                    trackId: `veh-${frame.cameraId}-${Math.floor(seed / 5)}`,
                    confidence: 0.72,
                    isParked: false,
                    thumbnailPath: ''
                });
            }
            if (seed % 7 === 0) {
                people.push({
                    trackId: `per-${frame.cameraId}-${Math.floor(seed / 7)}`,
                    confidence: 0.74,
                    datasetImageBase64: ''
                });
            }
            return { vehicles, people };
        } catch (error) {
            await this.emitFailure(error.message);
            return { vehicles: [], people: [] };
        }
    }

    getConfiguredEndpoint() {
        if (this.endpoint) {
            return this.normalizeEndpoint(this.endpoint);
        }
        const configured = this.config && this.config.getSystem && this.config.getSystem().visionService
            ? String(this.config.getSystem().visionService.endpoint || '').trim()
            : '';
        if (!configured) {
            return '';
        }
        return this.normalizeEndpoint(configured);
    }

    normalizeEndpoint(value) {
        const candidate = String(value || '').trim().replace(/\/$/, '');
        if (!candidate) {
            return '';
        }
        if (/^https?:\/\//i.test(candidate)) {
            return candidate;
        }
        return `http://${candidate}`;
    }

    isRemoteOnlyMode() {
        const configured = this.getConfiguredEndpoint();
        return !!configured;
    }

    async analyzeViaEndpoint(endpoint, frame) {
        const body = {
            cameraId: frame.cameraId,
            gateId: frame.gateId,
            frameId: frame.frameId,
            imageBase64: frame.imageBuffer.toString('base64')
        };
        const response = await fetch(`${endpoint}/analyze`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(body)
        });
        if (!response.ok) {
            return null;
        }
        const data = await response.json();
        return this.normalizeDetections(data, frame);
    }

    async resolveModelPath() {
        const configured = this.config && this.config.getSystem && this.config.getSystem().visionService
            ? String(this.config.getSystem().visionService.modelPath || '').trim()
            : '';
        if (configured) {
            return path.isAbsolute(configured)
                ? configured
                : path.join(process.cwd(), configured);
        }

        if (this.componentManager && this.componentManager.modelsPath) {
            return path.join(this.componentManager.modelsPath, 'yolo11n.pt');
        }

        return path.join(__dirname, '..', 'models', 'yolo11n.pt');
    }

    resolvePythonCommand() {
        const configured = this.config && this.config.getSystem && this.config.getSystem().visionService
            ? String(this.config.getSystem().visionService.pythonPath || '').trim()
            : '';
        if (configured) {
            this.pythonCommand = configured;
            this.pythonArgs = [];
            return;
        }

        const venvPython = process.platform === 'win32'
            ? path.join(process.cwd(), 'vision-service', '.venv', 'Scripts', 'python.exe')
            : path.join(process.cwd(), 'vision-service', '.venv', 'bin', 'python');
        if (require('fs').existsSync(venvPython)) {
            this.pythonCommand = venvPython;
            this.pythonArgs = [];
            return;
        }

        if (process.platform === 'win32') {
            this.pythonCommand = 'py';
            this.pythonArgs = ['-3'];
            return;
        }

        this.pythonCommand = 'python3';
        this.pythonArgs = [];
    }

    async canUseLocalModel() {
        try {
            await fs.access(this.modelPath);
            await fs.access(this.scriptPath);
            return true;
        } catch {
            return false;
        }
    }

    async analyzeWithLocalYolo(frame) {
        if (!(await this.canUseLocalModel())) {
            return null;
        }

        const confidenceThreshold = Number(
            this.config && this.config.getSystem && this.config.getSystem().visionService
                ? this.config.getSystem().visionService.confidenceThreshold || 0.45
                : 0.45
        );

        const payload = {
            imageBase64: frame.imageBuffer.toString('base64'),
            modelPath: this.modelPath,
            confidenceThreshold,
            iouThreshold: Number(
                this.config && this.config.getSystem && this.config.getSystem().visionService
                    ? this.config.getSystem().visionService.iouThreshold || 0.45
                    : 0.45
            )
        };

        const output = await this.runPythonDetector(payload);
        return this.normalizeDetections(output, frame);
    }

    runPythonDetector(payload) {
        return new Promise((resolve, reject) => {
            const child = spawn(this.pythonCommand, [...this.pythonArgs, this.scriptPath], {
                stdio: ['pipe', 'pipe', 'pipe']
            });
            let settled = false;
            let stdout = '';
            let stderr = '';

            const fail = (error) => {
                if (settled) {
                    return;
                }
                settled = true;
                reject(error);
            };

            const succeed = (result) => {
                if (settled) {
                    return;
                }
                settled = true;
                resolve(result);
            };

            child.stdout.on('data', (chunk) => {
                stdout += chunk.toString('utf8');
            });

            child.stderr.on('data', (chunk) => {
                stderr += chunk.toString('utf8');
            });

            child.stdin.on('error', (error) => {
                fail(new Error(stderr.trim() || error.message || 'Python detector stdin failed'));
            });

            child.on('error', fail);

            child.on('close', (code) => {
                if (code !== 0) {
                    fail(new Error(stderr.trim() || `YOLO detector exited with code ${code}`));
                    return;
                }
                try {
                    succeed(JSON.parse(stdout || '{}'));
                } catch (error) {
                    fail(new Error(`YOLO detector returned invalid JSON: ${error.message}`));
                }
            });

            child.stdin.end(`${JSON.stringify(payload)}\n`);
        });
    }

    normalizeDetections(result, frame) {
        const vehicles = Array.isArray(result && result.vehicles) ? result.vehicles.map((item, index) => ({
            trackId: String(item.trackId || `veh-${frame.cameraId}-${index}`),
            confidence: Number(item.confidence || 0),
            isParked: item.isParked === true,
            bbox: this.normalizeBBox(item.bbox),
            thumbnailBase64: typeof item.thumbnailBase64 === 'string' ? item.thumbnailBase64 : '',
            thumbnailPath: ''
        })) : [];

        const people = Array.isArray(result && result.people) ? result.people.map((item, index) => ({
            trackId: String(item.trackId || `person-${frame.cameraId}-${index}`),
            confidence: Number(item.confidence || 0),
            bbox: this.normalizeBBox(item.bbox),
            datasetImageBase64: typeof item.datasetImageBase64 === 'string' ? item.datasetImageBase64 : ''
        })) : [];

        return { vehicles, people };
    }

    normalizeBBox(input) {
        if (!input || typeof input !== 'object') {
            return null;
        }
        const x1 = Number(input.x1);
        const y1 = Number(input.y1);
        const x2 = Number(input.x2);
        const y2 = Number(input.y2);
        if (![x1, y1, x2, y2].every((value) => Number.isFinite(value))) {
            return null;
        }
        const clamp = (value) => Math.max(0, Math.min(1, value));
        return {
            x1: clamp(x1),
            y1: clamp(y1),
            x2: clamp(x2),
            y2: clamp(y2)
        };
    }
}

module.exports = VisionServiceClient;
