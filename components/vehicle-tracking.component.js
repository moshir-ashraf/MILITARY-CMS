module.exports = function vehicleTrackingComponent() {
    return {
        id: 'vehicle-tracking',
        name: 'Vehicle Tracking',
        version: '1.0.0',
        defaultEnabled: true,
        defaultConfig: {
            maxLostFrames: 24
        },
        requiredModels: ['bytetrack'],
        supportedModels: ['bytetrack'],
        createRuntime() {
            return {
                async start() {},
                async stop() {}
            };
        }
    };
};
