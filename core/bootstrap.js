const path = require('path');
const EventBus = require('../services/eventBus');
const LoggingService = require('../services/loggingService');
const ConfigurationService = require('../services/configurationService');
const StorageService = require('../services/storageService');
const ComponentManager = require('../services/componentManager');
const CameraManager = require('../services/cameraManager');
const GateManager = require('../services/gateManager');
const VisionServiceClient = require('../services/visionServiceClient');
const AlertManager = require('../services/alertManager');
const AnalyticsService = require('../services/analyticsService');
const DatasetCollectionService = require('../services/datasetCollectionService');
const StreamIngestionService = require('../services/streamIngestionService');
const RtspAdapterService = require('../services/rtspAdapterService');
const DetectionPipelineService = require('../services/detectionPipelineService');
const LocalVisionServiceHost = require('../services/localVisionServiceHost');

async function bootstrap({
    rootPath,
    enableLocalVisionServiceHost = true,
    enableRtspAdapter = true,
    enableSimulatedIngestion = true,
    enableHealthPolling = true,
    visionServiceEndpoint = ''
}) {
    const eventBus = new EventBus();
    const logger = new LoggingService({
        logFilePath: path.join(rootPath, 'data', 'logs', 'application.log')
    });
    const config = new ConfigurationService({
        configFilePath: path.join(rootPath, 'data', 'system-config.json')
    });
    await config.initialize();
    const configuredVisionEndpoint = String(visionServiceEndpoint || process.env.VISION_SERVICE_ENDPOINT || '').trim();
    if (configuredVisionEndpoint && config.getSystem().visionService.endpoint !== configuredVisionEndpoint) {
        await config.updateSystem({
            visionService: {
                ...config.getSystem().visionService,
                endpoint: configuredVisionEndpoint
            }
        });
    }

    const storage = new StorageService({
        rootPath: path.join(rootPath, 'data')
    });
    await storage.initialize();

    const componentManager = new ComponentManager({
        eventBus,
        logger,
        storage,
        config,
        componentsPath: path.join(rootPath, 'components')
    });

    const cameraManager = new CameraManager({
        eventBus,
        logger,
        config,
        enableHealthPolling
    });

    const gateManager = new GateManager({
        eventBus,
        logger,
        config
    });

    const localVisionServiceHost = enableLocalVisionServiceHost
        ? new LocalVisionServiceHost({
            logger,
            rootPath,
            config
        })
        : null;

    const visionServiceClient = new VisionServiceClient({
        eventBus,
        logger,
        config,
        componentManager,
        endpoint: localVisionServiceHost ? localVisionServiceHost.endpoint : ''
    });

    const alertManager = new AlertManager({
        eventBus,
        logger,
        storage
    });

    const analyticsService = new AnalyticsService({
        eventBus,
        logger,
        storage
    });

    const datasetCollectionService = new DatasetCollectionService({
        eventBus,
        logger,
        storage,
        config,
        datasetRootPath: path.join(rootPath, 'data', 'dataset')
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

    if (localVisionServiceHost) {
        await localVisionServiceHost.initialize();
    }

    const detectionPipelineService = new DetectionPipelineService({
        eventBus,
        logger,
        visionServiceClient,
        gateManager
    });

    await componentManager.initialize();
    await cameraManager.initialize();
    await gateManager.initialize();
    await visionServiceClient.initialize();
    await alertManager.initialize();
    await analyticsService.initialize();
    await datasetCollectionService.initialize();
    // Initialize RTSP adapter (preferred real ingestion)
    if (enableRtspAdapter) {
        await rtspAdapterService.initialize();
    }
    if (enableSimulatedIngestion) {
        await streamIngestionService.initialize();
    }
    await detectionPipelineService.initialize();

    return {
        eventBus,
        logger,
        config,
        localVisionServiceHost,
        storage,
        componentManager,
        cameraManager,
        gateManager,
        visionServiceClient,
        alertManager,
        analyticsService,
        datasetCollectionService,
        streamIngestionService,
        rtspAdapterService: enableRtspAdapter ? rtspAdapterService : null,
        detectionPipelineService
    };
}

module.exports = { bootstrap };
