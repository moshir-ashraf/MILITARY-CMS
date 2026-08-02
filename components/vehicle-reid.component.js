module.exports = function vehicleReIdComponent() {
    return {
        id: 'vehicle-reid',
        name: 'Vehicle ReID',
        version: '1.0.0',
        defaultEnabled: false,
        defaultConfig: {
            similarityThreshold: 0.7
        },
        requiredModels: ['osnet-ain-x1-0'],
        supportedModels: ['osnet-ain-x1-0'],
        createRuntime() {
            return {
                async start() {},
                async stop() {}
            };
        }
    };
};
