const DEFAULT_CONFIG = {
    system: {
        datasetCollectionEnabled: false,
        datasetLimit: 1500,
        cameraHealthIntervalMs: 15000,
        streamFrameIntervalMs: 1200,
        installedModels: [],
        autoInstallModels: false,
        ffmpegPath: '',
        visionService: {
            endpoint: '',
            timeoutMs: 2500,
            pythonPath: '',
            modelPath: '',
            confidenceThreshold: 0.45,
            iouThreshold: 0.45
        }
    },
    cameras: [],
    gates: []
};

class RemoteConfigService {
    constructor({ baseUrl, logger, refreshIntervalMs = 10000 }) {
        this.baseUrl = this.normalizeBaseUrl(baseUrl);
        this.logger = logger;
        this.refreshIntervalMs = refreshIntervalMs;
        this.config = DEFAULT_CONFIG;
        this.timer = null;
    }

    normalizeBaseUrl(value) {
        const candidate = String(value || '').trim().replace(/\/$/, '');
        if (!candidate) {
            return '';
        }
        if (/^https?:\/\//i.test(candidate)) {
            return candidate;
        }
        return `http://${candidate}`;
    }

    async initialize() {
        await this.waitForInitialRefresh();
        this.timer = setInterval(() => {
            this.refresh().catch((error) => {
                this.logger && this.logger.warn ? this.logger.warn('Remote config refresh failed', { error: error.message }) : null;
            });
        }, this.refreshIntervalMs);
    }

    async waitForInitialRefresh() {
        const deadline = Date.now() + 30000;
        let lastError = null;
        while (Date.now() < deadline) {
            try {
                await this.refresh();
                return;
            } catch (error) {
                lastError = error;
                await new Promise((resolve) => setTimeout(resolve, 500));
            }
        }
        if (lastError) {
            throw lastError;
        }
    }

    async refresh() {
        if (!this.baseUrl) {
            return this.config;
        }
        const response = await fetch(`${this.baseUrl}/api/internal/config`);
        if (!response.ok) {
            throw new Error(`Remote config request failed with ${response.status}`);
        }
        const data = await response.json();
        const payload = data && typeof data === 'object' && Object.prototype.hasOwnProperty.call(data, 'data')
            ? data.data
            : data;
        const successValue = data && typeof data === 'object' ? data.success : null;
        const isSuccessful = data && (successValue === true || (successValue && typeof successValue === 'object' && successValue.status !== false));
        if (!isSuccessful) {
            throw new Error(data && data.message ? data.message : 'Remote config response invalid');
        }
        this.config = {
            system: {
                ...DEFAULT_CONFIG.system,
                ...((payload || {}).system || {}),
                visionService: {
                    ...DEFAULT_CONFIG.system.visionService,
                    ...(((payload || {}).system || {}).visionService || {})
                }
            },
            cameras: Array.isArray((payload || {}).cameras) ? payload.cameras : [],
            gates: Array.isArray((payload || {}).gates) ? payload.gates : []
        };
        return this.config;
    }

    getSystem() {
        return this.config.system;
    }

    getCameras() {
        return this.config.cameras;
    }

    getGates() {
        return this.config.gates;
    }

    async updateSystem() {
        throw new Error('Remote config is read-only from the worker');
    }

    async setCameras() {
        throw new Error('Remote config is read-only from the worker');
    }

    async setGates() {
        throw new Error('Remote config is read-only from the worker');
    }

    async stop() {
        if (this.timer) {
            clearInterval(this.timer);
            this.timer = null;
        }
    }
}

module.exports = RemoteConfigService;
