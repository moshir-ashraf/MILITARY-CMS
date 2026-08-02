const path = require('path');
const EventBus = require('./eventBus');
const LoggingService = require('./loggingService');
const RemoteConfigService = require('./remoteConfigService');
const CameraManager = require('./cameraManager');
const GateManager = require('./gateManager');
const VisionServiceClient = require('./visionServiceClient');
const StreamIngestionService = require('./streamIngestionService');
const RtspAdapterService = require('./rtspAdapterService');
const DetectionPipelineService = require('./detectionPipelineService');
const HttpEventBridge = require('./httpEventBridge');

async function bootstrapWorker({ rootPath, uiApiBaseUrl, visionServiceEndpoint }) {
    const eventBus = new EventBus();
    const logger = new LoggingService({
        logFilePath: path.join(rootPath, 'data', 'logs', 'worker.log')
    });
    const config = new RemoteConfigService({
        baseUrl: uiApiBaseUrl,
        logger
    });
    await config.initialize();

    const cameraManager = new CameraManager({
        eventBus,
        logger,
        config,
        enableHealthPolling: true
    });
    const gateManager = new GateManager({
        eventBus,
        logger,
        config
    });
    const visionServiceClient = new VisionServiceClient({
        eventBus,
        logger,
        config,
        componentManager: { modelsPath: path.join(rootPath, 'models') },
        endpoint: visionServiceEndpoint || ''
    });
    const streamIngestionService = new StreamIngestionService({
        eventBus,
        logger,
        cameraManager,
        config
    });
    const rtspAdapterService = new RtspAdapterService({
        eventBus,
        logger,
        cameraManager,
        config
    });
    const detectionPipelineService = new DetectionPipelineService({
        eventBus,
        logger,
        visionServiceClient,
        gateManager
    });
    const eventBridge = new HttpEventBridge({
        eventBus,
        logger,
        baseUrl: uiApiBaseUrl,
        eventNames: [
            'camera.offline',
            'camera.recovered',
            'camera.stream.started',
            'camera.stream.stopped',
            'vision.unavailable',
            'component.failed',
            'component.unhealthy',
            'vehicle.crossing.detected',
            'person.crossing.detected'
        ]
    });

    await eventBridge.initialize();
    await cameraManager.initialize();
    await gateManager.initialize();
    await visionServiceClient.initialize();
    await rtspAdapterService.initialize();
    await streamIngestionService.initialize();
    await detectionPipelineService.initialize();

    return {
        eventBus,
        logger,
        config,
        cameraManager,
        gateManager,
        visionServiceClient,
        streamIngestionService,
        rtspAdapterService,
        detectionPipelineService,
        eventBridge,
        async shutdown() {
            if (cameraManager && cameraManager.stop) {
                cameraManager.stop();
            }
            if (config && config.stop) {
                await config.stop();
            }
            if (eventBridge && eventBridge.stop) {
                await eventBridge.stop();
            }
            if (rtspAdapterService && rtspAdapterService.stopAll) {
                await rtspAdapterService.stopAll();
            }
        }
    };
}

module.exports = { bootstrapWorker };
