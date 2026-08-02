const express = require('express');
const apiController = require('../controllers/apiController');
const { requireAuth } = require('../middleware/authMiddleware');

function createApiRoutes() {
    const router = express.Router();
    router.use(requireAuth);

    router.get('/dashboard/stats', apiController.getDashboardStats);
    router.get('/system', apiController.getSystemConfig);
    router.get('/internal/config', apiController.getInternalConfig);
    router.post('/internal/events', apiController.ingestInternalEvent);
    router.get('/alerts', apiController.listAlerts);

    router.get('/cameras', apiController.listCameras);
    router.post('/cameras', apiController.createCamera);
    router.patch('/cameras/:id', apiController.updateCamera);
    router.delete('/cameras/:id', apiController.deleteCamera);

    router.get('/gates', apiController.listGates);
    router.post('/gates', apiController.createGate);
    router.patch('/gates/:id', apiController.updateGate);
    router.delete('/gates/:id', apiController.deleteGate);

    router.get('/components', apiController.listComponents);
    router.get('/components/models/catalog', apiController.listComponentModelCatalog);
    router.post('/components/:id/toggle', apiController.toggleComponent);
    router.post('/components/:id/reload', apiController.reloadComponent);
    router.post('/components/:id/configure', apiController.configureComponent);
    router.post('/components/:id/install', apiController.installComponentModels);

    router.get('/dataset', apiController.listDataset);
    router.delete('/dataset/:id', apiController.deleteDataset);
    router.post('/dataset/settings', apiController.updateDatasetSettings);

    router.post('/vehicle-registry', apiController.createVehicleRegistry);
    router.get('/vehicle-registry', apiController.listVehicleRegistry);
    router.delete('/vehicle-registry/:id', apiController.deleteVehicleRegistry);
    router.get('/vehicle-visits', apiController.listVehicleVisits);
    router.get('/thumbnails/vehicles/:fileName', apiController.getVehicleThumbnail);
    router.post('/simulate/vehicle-crossing', apiController.simulateVehicleCrossing);
    router.post('/simulate/person-crossing', apiController.simulatePersonCrossing);
    return router;
}

module.exports = { createApiRoutes };
