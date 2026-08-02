const fs = require('fs');
const path = require('path');

class ComponentManager {
    constructor({ eventBus, logger, storage, config, componentsPath }) {
        this.eventBus = eventBus;
        this.logger = logger;
        this.storage = storage;
        this.config = config;
        this.componentsPath = componentsPath;
        this.components = new Map();
    }

    async initialize() {
        await fs.promises.mkdir(this.componentsPath, { recursive: true });
        await this.discoverAndLoad();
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
                health: 'Healthy',
                statusMessage: 'Running',
                runtime: null
            };

            const installedModels = Array.isArray(this.config.getSystem().installedModels)
                ? this.config.getSystem().installedModels
                : [];
            const missingRequiredModel = state.requiredModels.some((name) => !installedModels.includes(name));
            if (state.requiredModels.length > 0 && missingRequiredModel) {
                state.health = 'Model Not Installed';
                state.statusMessage = 'Model Not Installed';
            } else if (state.enabled) {
                await this.startComponentRuntime(definition, state);
            }

            this.components.set(definition.id, { definition, state });
            await this.storage.updateOne('componentStateModel', { componentId: definition.id }, {
                componentId: definition.id,
                enabled: state.enabled,
                config: state.config
            }) || await this.storage.create('componentStateModel', {
                componentId: definition.id,
                enabled: state.enabled,
                config: state.config
            });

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
                    config: state.config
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
        if (entry.state.enabled) {
            await this.startComponentRuntime(entry.definition, entry.state);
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
