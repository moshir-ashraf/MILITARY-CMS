module.exports = function vehicleDetectionComponent() {
    return {
        id: 'vehicle-detection',
        name: 'Vehicle Detection',
        version: '1.0.0',
        defaultEnabled: true,
        defaultConfig: {
            confidenceThreshold: 0.45
        },
        requiredModels: ['yolo11n-coco'],
        supportedModels: ['yolo11n-coco'],
        createRuntime() {
            return {
                async start() {},
                async stop() {}
            };
        }
    };
};
