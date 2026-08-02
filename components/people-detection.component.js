module.exports = function peopleDetectionComponent() {
    return {
        id: 'people-detection',
        name: 'People Detection',
        version: '1.0.0',
        defaultEnabled: true,
        defaultConfig: {
            confidenceThreshold: 0.5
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
