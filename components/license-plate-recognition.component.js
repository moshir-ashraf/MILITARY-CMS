module.exports = function licensePlateRecognitionComponent() {
    return {
        id: 'license-plate-recognition',
        name: 'License Plate Recognition',
        version: '1.0.0',
        defaultEnabled: false,
        defaultConfig: {
            language: 'en'
        },
        requiredModels: ['lpr-ocr-v1'],
        createRuntime() {
            return {
                async start() {},
                async stop() {}
            };
        }
    };
};
