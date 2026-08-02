class VisionServiceClient {
    constructor({ eventBus, logger, config }) {
        this.eventBus = eventBus;
        this.logger = logger;
        this.config = config;
        this.health = 'Unknown';
    }

    async initialize() {
        this.health = 'Healthy';
        this.eventBus.publish('vision.health', { status: this.health });
        this.logger.info('Vision service client initialized');
    }

    getStatus() {
        return this.health;
    }

    async emitFailure(reason) {
        this.health = 'Degraded';
        this.eventBus.publish('vision.unavailable', { reason: reason || 'Unknown vision error' });
    }

    async analyzeFrame(frame) {
        try {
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
}

module.exports = VisionServiceClient;
