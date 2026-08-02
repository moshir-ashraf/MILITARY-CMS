class StreamIngestionService {
    constructor({ eventBus, logger, cameraManager, config }) {
        this.eventBus = eventBus;
        this.logger = logger;
        this.cameraManager = cameraManager;
        this.config = config;
        this.workers = new Map();
    }

    async initialize() {
        this.eventBus.subscribe('camera.created', ({ camera }) => {
            if ((camera.adapter || 'rtsp') !== 'simulated') {
                return;
            }
            this.startWorker(camera).catch((error) => {
                this.logger.error('Failed starting camera worker', { cameraId: camera.id, error: error.message });
            });
        });
        this.eventBus.subscribe('camera.updated', ({ camera }) => {
            if ((camera.adapter || 'rtsp') !== 'simulated') {
                this.stopWorker(camera.id);
                return;
            }
            this.restartWorker(camera).catch((error) => {
                this.logger.error('Failed restarting camera worker', { cameraId: camera.id, error: error.message });
            });
        });
        this.eventBus.subscribe('camera.removed', ({ camera }) => {
            this.stopWorker(camera.id);
        });

        const cameras = this.cameraManager.list().filter((camera) => camera.enabled === true && camera.adapter === 'simulated');
        for (const camera of cameras) {
            await this.startWorker(camera);
        }
    }

    getStatus() {
        return Array.from(this.workers.values()).map((worker) => ({
            cameraId: worker.cameraId,
            running: worker.running,
            framesPublished: worker.framesPublished,
            lastFrameAt: worker.lastFrameAt
        }));
    }

    async restartWorker(camera) {
        this.stopWorker(camera.id);
        if (camera.enabled !== false) {
            await this.startWorker(camera);
        }
    }

    async startWorker(camera) {
        if (!camera || !camera.id || camera.enabled === false || camera.adapter !== 'simulated') {
            return;
        }
        if (this.workers.has(camera.id)) {
            return;
        }
        const worker = {
            cameraId: camera.id,
            running: true,
            framesPublished: 0,
            lastFrameAt: null,
            timer: null
        };
        const intervalMs = Number(this.config.getSystem().streamFrameIntervalMs || 1200);
        worker.timer = setInterval(async () => {
            if (worker.running !== true) {
                return;
            }
            const current = this.cameraManager.findById(camera.id);
            if (!current || current.enabled === false) {
                return;
            }
            const reachable = await this.cameraManager.checkRtspReachable(current.rtspUrl);
            if (!reachable) {
                return;
            }
            worker.framesPublished += 1;
            worker.lastFrameAt = new Date().toISOString();
            this.eventBus.publish('camera.frame', {
                frameId: `${current.id}-${Date.now()}`,
                cameraId: current.id,
                gateId: current.gateId || '',
                capturedAt: worker.lastFrameAt,
                rtspUrl: current.rtspUrl
            });
        }, intervalMs);
        this.workers.set(camera.id, worker);
        this.eventBus.publish('camera.stream.started', { cameraId: camera.id });
    }

    stopWorker(cameraId) {
        const worker = this.workers.get(cameraId);
        if (!worker) {
            return;
        }
        worker.running = false;
        if (worker.timer) {
            clearInterval(worker.timer);
        }
        this.workers.delete(cameraId);
        this.eventBus.publish('camera.stream.stopped', { cameraId });
    }

    stopAll() {
        for (const cameraId of Array.from(this.workers.keys())) {
            this.stopWorker(cameraId);
        }
    }
}

module.exports = StreamIngestionService;
