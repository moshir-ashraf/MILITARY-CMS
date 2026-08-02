class AlertManager {
    constructor({ eventBus, logger, storage }) {
        this.eventBus = eventBus;
        this.logger = logger;
        this.storage = storage;
    }

    async initialize() {
        const events = [
            'camera.offline',
            'camera.stream.stopped',
            'vision.unavailable',
            'component.failed',
            'component.unhealthy'
        ];
        events.forEach((eventName) => {
            this.eventBus.subscribe(eventName, (payload) => {
                this.createAlert({
                    type: eventName,
                    payload
                }).catch((error) => {
                    this.logger.error('Failed creating alert', { error: error.message, eventName });
                });
            });
        });
        this.logger.info('Alert manager initialized');
    }

    async createAlert({ type, payload }) {
        const alert = await this.storage.create('alertModel', {
            type,
            payload,
            acknowledged: false,
            createdAt: new Date().toISOString()
        });
        this.eventBus.publish('alert.created', { alert });
        return alert;
    }

    async listRecent(limit = 20) {
        const all = await this.storage.list('alertModel');
        return [...all]
            .sort((a, b) => new Date(b.createdAt || b.updatedAt || 0) - new Date(a.createdAt || a.updatedAt || 0))
            .slice(0, limit);
    }
}

module.exports = AlertManager;
