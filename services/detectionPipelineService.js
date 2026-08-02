class DetectionPipelineService {
    constructor({ eventBus, logger, visionServiceClient, gateManager }) {
        this.eventBus = eventBus;
        this.logger = logger;
        this.visionServiceClient = visionServiceClient;
        this.gateManager = gateManager;
        this.lastTrackPerGate = new Map();
    }

    async initialize() {
        this.eventBus.subscribe('camera.frame', (frame) => {
            this.handleFrame(frame).catch((error) => {
                this.logger.error('Frame pipeline failed', {
                    cameraId: frame.cameraId,
                    error: error.message
                });
            });
        });
    }

    async handleFrame(frame) {
        const detections = await this.visionServiceClient.analyzeFrame(frame);
        for (const detection of detections.vehicles) {
            const gate = this.gateManager.findById(frame.gateId);
            if (!gate) {
                continue;
            }
            if (detection.isParked === true) {
                continue;
            }
            const stateKey = `vehicle:${gate.id}`;
            const previous = this.lastTrackPerGate.get(stateKey);
            if (previous === detection.trackId) {
                continue;
            }
            this.lastTrackPerGate.set(stateKey, detection.trackId);
            this.eventBus.publish('vehicle.crossing.detected', {
                vehicleId: detection.trackId,
                gateId: gate.id,
                cameraId: frame.cameraId,
                direction: gate.direction,
                confidence: detection.confidence,
                thumbnailPath: detection.thumbnailPath || ''
            });
        }

        for (const detection of detections.people) {
            const gate = this.gateManager.findById(frame.gateId);
            if (!gate) {
                continue;
            }
            const stateKey = `person:${gate.id}`;
            const previous = this.lastTrackPerGate.get(stateKey);
            if (previous === detection.trackId) {
                continue;
            }
            this.lastTrackPerGate.set(stateKey, detection.trackId);
            this.eventBus.publish('person.crossing.detected', {
                personTrackId: detection.trackId,
                gateId: gate.id,
                cameraId: frame.cameraId,
                direction: gate.direction,
                confidence: detection.confidence,
                datasetImageBase64: detection.datasetImageBase64 || ''
            });
        }
    }
}

module.exports = DetectionPipelineService;
