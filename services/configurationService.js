const fs = require('fs/promises');
const path = require('path');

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

class ConfigurationService {
    constructor({ configFilePath }) {
        this.configFilePath = configFilePath;
        this.config = null;
    }

    async initialize() {
        await fs.mkdir(path.dirname(this.configFilePath), { recursive: true });
        try {
            const raw = await fs.readFile(this.configFilePath, 'utf8');
            this.config = this.mergeDefaults(JSON.parse(raw || '{}'));
        } catch (error) {
            this.config = this.mergeDefaults({});
            await this.persist();
        }
    }

    mergeDefaults(value) {
        const source = value && typeof value === 'object' ? value : {};
        return {
            system: {
                ...DEFAULT_CONFIG.system,
                ...(source.system || {}),
                visionService: {
                    ...DEFAULT_CONFIG.system.visionService,
                    ...((source.system || {}).visionService || {})
                }
            },
            cameras: Array.isArray(source.cameras) ? source.cameras : [],
            gates: Array.isArray(source.gates) ? source.gates : []
        };
    }

    get() {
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

    async updateSystem(patch) {
        this.config.system = {
            ...this.config.system,
            ...patch
        };
        await this.persist();
        return this.config.system;
    }

    async setCameras(cameras) {
        this.config.cameras = Array.isArray(cameras) ? cameras : [];
        await this.persist();
        return this.config.cameras;
    }

    async setGates(gates) {
        this.config.gates = Array.isArray(gates) ? gates : [];
        await this.persist();
        return this.config.gates;
    }

    async persist() {
        await fs.writeFile(this.configFilePath, `${JSON.stringify(this.config, null, 2)}\n`, 'utf8');
    }
}

module.exports = ConfigurationService;
