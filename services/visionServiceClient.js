class VisionServiceClient {
    constructor({ eventBus, logger, config }) {
        this.eventBus = eventBus;
        this.logger = logger;
        this.config = config;
        this.health = 'Unknown';
    }

    async initialize() {
        this.health = 'Degraded';
        this.eventBus.publish('vision.health', { status: this.health });
        this.logger.warn('Vision service client initialized in degraded mode');
    }

    getStatus() {
        return this.health;
    }

    async emitFailure(reason) {
        this.health = 'Degraded';
        this.eventBus.publish('vision.unavailable', { reason: reason || 'Unknown vision error' });
    }
}

module.exports = VisionServiceClient;
