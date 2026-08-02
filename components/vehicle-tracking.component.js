const fs = require('fs/promises');
const path = require('path');

function toNumber(value, fallback, minimum, maximum) {
    const parsed = Number(value);
    const safeValue = Number.isFinite(parsed) ? parsed : fallback;
    return Math.max(minimum, Math.min(maximum, safeValue));
}

function toBoolean(value, fallback) {
    if (typeof value === 'boolean') {
        return value;
    }
    if (typeof value === 'string') {
        const normalized = value.trim().toLowerCase();
        if (['true', '1', 'yes', 'on'].includes(normalized)) {
            return true;
        }
        if (['false', '0', 'no', 'off'].includes(normalized)) {
            return false;
        }
    }
    return fallback;
}

function buildTrackerYaml(config) {
    const maxLostFrames = toNumber(config.maxLostFrames, 24, 1, 300);
    const trackHighThreshold = toNumber(config.trackHighThreshold, 0.55, 0.05, 0.99);
    const trackLowThreshold = toNumber(config.trackLowThreshold, 0.1, 0.01, 0.95);
    const newTrackThreshold = toNumber(config.newTrackThreshold, 0.6, 0.05, 0.99);
    const matchThreshold = toNumber(config.matchThreshold, 0.8, 0.05, 0.99);
    const fuseScore = toBoolean(config.fuseScore, true);

    return [
        'tracker_type: bytetrack',
        `track_high_thresh: ${trackHighThreshold}`,
        `track_low_thresh: ${trackLowThreshold}`,
        `new_track_thresh: ${newTrackThreshold}`,
        `track_buffer: ${maxLostFrames}`,
        `match_thresh: ${matchThreshold}`,
        `fuse_score: ${fuseScore ? 'True' : 'False'}`,
        'mot20: False'
    ].join('\n') + '\n';
}

module.exports = function vehicleTrackingComponent() {
    return {
        id: 'vehicle-tracking',
        name: 'Vehicle Tracking',
        version: '1.1.0',
        defaultEnabled: true,
        defaultConfig: {
            maxLostFrames: 24,
            trackHighThreshold: 0.55,
            trackLowThreshold: 0.1,
            newTrackThreshold: 0.6,
            matchThreshold: 0.8,
            fuseScore: true
        },
        requiredModels: [],
        supportedModels: ['bytetrack'],
        createRuntime({ eventBus, logger, config, componentId, modelsPath }) {
            const trackerFilePath = path.join(modelsPath || path.join(__dirname, '..', 'models'), 'bytetrack.yaml');
            let unsubscribe = null;

            async function writeTrackerConfig(nextConfig) {
                const content = buildTrackerYaml(nextConfig || config || {});
                await fs.mkdir(path.dirname(trackerFilePath), { recursive: true });
                await fs.writeFile(trackerFilePath, content, 'utf8');
                logger.info('ByteTrack config updated', { componentId, trackerFilePath });
            }

            function onConfigUpdated(payload) {
                if (!payload || payload.componentId !== componentId) {
                    return;
                }
                writeTrackerConfig(payload.config || {}).catch((error) => {
                    logger.error('ByteTrack config update failed', {
                        componentId,
                        error: error.message
                    });
                    eventBus.publish('component.unhealthy', {
                        componentId,
                        message: `ByteTrack config update failed: ${error.message}`
                    });
                });
            }

            return {
                trackerFilePath,
                async start() {
                    await writeTrackerConfig(config || {});
                    unsubscribe = eventBus.subscribe('component.config.updated', onConfigUpdated);
                },
                async stop() {
                    if (unsubscribe) {
                        unsubscribe();
                        unsubscribe = null;
                    }
                }
            };
        }
    };
};
