const fs = require('fs');
const path = require('path');
const https = require('https');
const { pipeline } = require('stream/promises');
const { exec } = require('child_process');
const { promisify } = require('util');

const execAsync = promisify(exec);

class ComponentManager {
    constructor({ eventBus, logger, storage, config, componentsPath }) {
        this.eventBus = eventBus;
        this.logger = logger;
        this.storage = storage;
        this.config = config;
        this.componentsPath = componentsPath;
        this.components = new Map();
        this.modelsPath = path.join(path.dirname(this.componentsPath), 'models');
        this.modelCatalog = this.buildModelCatalog();
    }

    async initialize() {
        await fs.promises.mkdir(this.componentsPath, { recursive: true });
        await fs.promises.mkdir(this.modelsPath, { recursive: true });
        await this.discoverAndLoad();
        if (this.config.getSystem().autoInstallModels === true) {
            await this.autoInstallMissingModels();
        }
    }

    async discoverAndLoad() {
        const files = await fs.promises.readdir(this.componentsPath);
        const candidates = files.filter((name) => name.endsWith('.component.js'));
        for (const fileName of candidates) {
            const fullPath = path.join(this.componentsPath, fileName);
            await this.loadComponent(fullPath);
        }
    }

    async loadComponent(fullPath) {
        try {
            delete require.cache[require.resolve(fullPath)];
            const moduleFactory = require(fullPath);
            const definition = moduleFactory && typeof moduleFactory === 'function'
                ? moduleFactory()
                : moduleFactory;
            if (!definition || !definition.id) {
                return;
            }

            const persisted = await this.storage.findOne('componentStateModel', { componentId: definition.id });
            const state = {
                id: definition.id,
                name: definition.name || definition.id,
                version: definition.version || '0.0.0',
                enabled: persisted ? persisted.enabled : definition.defaultEnabled !== false,
                config: persisted && persisted.config ? persisted.config : (definition.defaultConfig || {}),
                requiredModels: Array.isArray(definition.requiredModels) ? definition.requiredModels : [],
                supportedModels: Array.isArray(definition.supportedModels) ? definition.supportedModels : [],
                health: 'Healthy',
                statusMessage: 'Running',
                runtime: null
            };

            if (state.requiredModels.length > 0 && this.hasMissingRequiredModels(state.requiredModels)) {
                state.health = 'Model Not Installed';
                state.statusMessage = 'Model Not Installed';
            } else if (state.enabled) {
                await this.startComponentRuntime(definition, state);
            }

            this.components.set(definition.id, { definition, state });
            await this.persistState(state);
            this.eventBus.publish('component.loaded', {
                componentId: definition.id,
                health: state.health
            });
            this.logger.info('Component loaded', { componentId: definition.id, health: state.health });
        } catch (error) {
            this.logger.error('Component load failed', { fullPath, error: error.message });
            this.eventBus.publish('component.failed', { fullPath, error: error.message });
        }
    }

    async startComponentRuntime(definition, state) {
        if (definition.createRuntime && typeof definition.createRuntime === 'function') {
            try {
                const runtime = definition.createRuntime({
                    eventBus: this.eventBus,
                    logger: this.logger,
                    config: state.config,
                    componentId: state.id,
                    modelsPath: this.modelsPath
                });
                if (runtime && runtime.start) {
                    await runtime.start();
                }
                state.runtime = runtime || null;
                state.health = 'Healthy';
                state.statusMessage = 'Running';
            } catch (error) {
                state.runtime = null;
                state.health = 'Degraded';
                state.statusMessage = `Runtime start failed: ${error.message}`;
                this.eventBus.publish('component.unhealthy', {
                    componentId: state.id,
                    message: state.statusMessage
                });
                this.logger.error('Component runtime start failed', {
                    componentId: state.id,
                    error: error.message
                });
            }
        }
    }

    list() {
        return Array.from(this.components.values()).map(({ state }) => ({
            id: state.id,
            name: state.name,
            version: state.version,
            enabled: state.enabled,
            health: state.health,
            statusMessage: state.statusMessage,
            requiredModels: state.requiredModels,
            missingRequiredModels: state.requiredModels.filter((modelId) => !this.isModelInstalled(modelId)),
            supportedModels: state.supportedModels,
            config: state.config
        }));
    }

    async setEnabled(componentId, enabled) {
        const entry = this.components.get(componentId);
        if (!entry) {
            return null;
        }
        entry.state.enabled = enabled === true;
        if (!entry.state.enabled && entry.state.runtime && entry.state.runtime.stop) {
            await entry.state.runtime.stop();
            entry.state.runtime = null;
        }
        if (entry.state.enabled && !this.hasMissingRequiredModels(entry.state.requiredModels)) {
            await this.startComponentRuntime(entry.definition, entry.state);
        }
        if (entry.state.enabled && this.hasMissingRequiredModels(entry.state.requiredModels)) {
            entry.state.health = 'Model Not Installed';
            entry.state.statusMessage = 'Model Not Installed';
        }
        await this.persistState(entry.state);
        this.eventBus.publish('component.toggled', { componentId, enabled: entry.state.enabled });
        return entry.state;
    }

    async reload(componentId) {
        const current = this.components.get(componentId);
        if (!current) {
            return null;
        }
        if (current.state.runtime && current.state.runtime.stop) {
            await current.state.runtime.stop();
        }
        await this.loadComponent(path.join(this.componentsPath, `${componentId}.component.js`));
        this.eventBus.publish('component.reloaded', { componentId });
        return this.components.get(componentId).state;
    }

    async updateConfig(componentId, patch) {
        const entry = this.components.get(componentId);
        if (!entry) {
            return null;
        }
        entry.state.config = {
            ...entry.state.config,
            ...(patch || {})
        };
        await this.persistState(entry.state);
        this.eventBus.publish('component.config.updated', { componentId, config: entry.state.config });
        return entry.state;
    }

    buildModelCatalog() {
        return {
            'yolo11n-coco': {
                id: 'yolo11n-coco',
                name: 'YOLO11n COCO',
                strategy: 'download',
                fileName: 'yolo11n.pt',
                url: 'https://github.com/ultralytics/assets/releases/download/v8.3.0/yolo11n.pt'
            },
            bytetrack: {
                id: 'bytetrack',
                name: 'ByteTrack',
                strategy: 'command',
                command: 'python -m pip install bytetrack'
            },
            'osnet-ain-x1-0': {
                id: 'osnet-ain-x1-0',
                name: 'OSNet-AIN x1.0',
                strategy: 'command',
                command: 'python -m pip install torchreid'
            },
            'paddleocr-en': {
                id: 'paddleocr-en',
                name: 'PaddleOCR English',
                strategy: 'command',
                command: 'python -m pip install paddleocr'
            },
            'troop-civilian-cls-v1': {
                id: 'troop-civilian-cls-v1',
                name: 'Troop/Civilian Custom Classifier',
                strategy: 'manual',
                note: 'Custom domain model. Place trained model in models/troop-civilian/ and mark installed.'
            }
        };
    }

    getModelCatalog() {
        return Object.values(this.modelCatalog);
    }

    hasMissingRequiredModels(requiredModels) {
        return requiredModels.some((modelId) => !this.isModelInstalled(modelId));
    }

    isModelInstalled(modelId) {
        const installedModels = Array.isArray(this.config.getSystem().installedModels)
            ? this.config.getSystem().installedModels
            : [];
        return installedModels.includes(modelId);
    }

    async markModelInstalled(modelId) {
        const system = this.config.getSystem();
        const current = Array.isArray(system.installedModels) ? system.installedModels : [];
        if (current.includes(modelId)) {
            return current;
        }
        const updated = [...current, modelId];
        await this.config.updateSystem({ installedModels: updated });
        return updated;
    }

    async installComponentModels(componentId, options = {}) {
        const execute = options.execute !== false;
        const entry = this.components.get(componentId);
        if (!entry) {
            return null;
        }
        const missing = entry.state.requiredModels.filter((modelId) => !this.isModelInstalled(modelId));
        const result = {
            componentId,
            installed: [],
            failed: [],
            instructions: []
        };
        for (const modelId of missing) {
            const spec = this.modelCatalog[modelId];
            if (!spec) {
                result.failed.push({ modelId, reason: 'No installer definition' });
                continue;
            }
            if (execute !== true) {
                result.instructions.push(spec);
                continue;
            }
            try {
                await this.installModel(spec);
                await this.markModelInstalled(modelId);
                result.installed.push(modelId);
            } catch (error) {
                result.failed.push({ modelId, reason: error.message });
            }
        }
        await this.reload(componentId);
        return result;
    }

    async installModel(spec) {
        if (spec.strategy === 'download') {
            const targetPath = path.join(this.modelsPath, spec.fileName);
            await this.downloadFile(spec.url, targetPath);
            return;
        }
        if (spec.strategy === 'command') {
            await execAsync(spec.command, { shell: true });
            return;
        }
        if (spec.strategy === 'manual') {
            throw new Error(spec.note || 'Manual model installation required');
        }
        throw new Error(`Unsupported install strategy: ${spec.strategy}`);
    }

    async autoInstallMissingModels() {
        const components = this.list();
        for (const item of components) {
            if (item.missingRequiredModels.length === 0) {
                continue;
            }
            const missingDownloadable = item.missingRequiredModels.filter((modelId) => {
                const spec = this.modelCatalog[modelId];
                return spec && spec.strategy === 'download';
            });
            if (missingDownloadable.length === 0) {
                continue;
            }
            const result = await this.installComponentModels(item.id, { execute: true });
            this.logger.info('Auto-install model result', result);
        }
    }

    async downloadFile(url, targetPath) {
        await new Promise((resolve, reject) => {
            const visit = (nextUrl) => {
                https.get(nextUrl, (res) => {
                    if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                        visit(res.headers.location);
                        return;
                    }
                    if (res.statusCode !== 200) {
                        reject(new Error(`Download failed status ${res.statusCode}`));
                        return;
                    }
                    const writer = fs.createWriteStream(targetPath);
                    pipeline(res, writer).then(resolve).catch(reject);
                }).on('error', reject);
            };
            visit(url);
        });
    }

    async persistState(state) {
        const updated = await this.storage.updateOne('componentStateModel', { componentId: state.id }, {
            componentId: state.id,
            enabled: state.enabled,
            config: state.config
        });
        if (!updated) {
            await this.storage.create('componentStateModel', {
                componentId: state.id,
                enabled: state.enabled,
                config: state.config
            });
        }
    }
}

module.exports = ComponentManager;
