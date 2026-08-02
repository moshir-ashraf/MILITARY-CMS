module.exports = function troopCivilianClassificationComponent() {
    return {
        id: 'troop-civilian-classification',
        name: 'Troop/Civilian Classification',
        version: '1.0.0',
        defaultEnabled: false,
        defaultConfig: {
            modelPath: 'models/troop-civilian/model.onnx',
            confidenceThreshold: 0.6
        },
        requiredModels: ['troop-civilian-cls-v1'],
        supportedModels: ['troop-civilian-cls-v1'],
        createRuntime() {
            return {
                async start() {},
                async stop() {}
            };
        }
    };
};
