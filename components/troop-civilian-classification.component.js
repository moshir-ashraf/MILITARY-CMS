module.exports = function troopCivilianClassificationComponent() {
    return {
        id: 'troop-civilian-classification',
        name: 'Troop/Civilian Classification',
        version: '1.0.0',
        defaultEnabled: false,
        defaultConfig: {},
        requiredModels: ['troop-civilian-cls-v1'],
        createRuntime() {
            return {
                async start() {},
                async stop() {}
            };
        }
    };
};
