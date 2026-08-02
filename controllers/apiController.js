const path = require('path');
const Result = require('../shared/Result');

function getContainer(req) {
    return req.app.locals.container;
}

function sendResult(res, result, statusCode) {
    return res.status(statusCode || 200).json(result);
}

async function installComponentModels(req, res) {
    const c = getContainer(req);
    const execute = (req.body || {}).execute !== false;
    const result = await c.componentManager.installComponentModels(String(req.params.id || ''), { execute });
    if (!result) {
        return sendResult(res, Result.fail('Component not found'), 404);
    }
    return sendResult(res, Result.success({ result }), 200);
}

async function getDashboardStats(req, res) {
    const c = getContainer(req);
    const stats = await c.analyticsService.getDashboardStats();
    const cameras = c.cameraManager.list();
    const alerts = await c.alertManager.listRecent(10);
    return sendResult(res, Result.success({
        camerasOnline: cameras.filter((camera) => camera.health === 'Online').length,
        vehiclesInside: stats.vehiclesInside,
        vehicleEntriesToday: stats.vehicleEntriesToday,
        vehicleExitsToday: stats.vehicleExitsToday,
        peopleEventsToday: stats.peopleEventsToday,
        recentActivity: stats.recentActivity || [],
        recentAlerts: alerts,
        components: c.componentManager.list(),
        streamWorkers: c.streamIngestionService.getStatus(),
        rtspWorkers: c.rtspAdapterService && c.rtspAdapterService.getStatus
            ? c.rtspAdapterService.getStatus()
            : [],
        dependencies: c.rtspAdapterService && c.rtspAdapterService.getRuntimeInfo
            ? c.rtspAdapterService.getRuntimeInfo()
            : { ffmpegExecutable: '', ffmpegAvailable: false }
    }));
}

function getSystemConfig(req, res) {
    const c = getContainer(req);
    return sendResult(res, Result.success({ system: c.config.getSystem() }));
}

function getInternalConfig(req, res) {
    const c = getContainer(req);
    return sendResult(res, Result.success({
        system: c.config.getSystem(),
        cameras: c.config.getCameras(),
        gates: c.config.getGates()
    }));
}

function ingestInternalEvent(req, res) {
    const c = getContainer(req);
    const eventName = String((req.body || {}).eventName || '').trim();
    const payload = (req.body || {}).payload || {};
    if (!eventName) {
        return sendResult(res, Result.fail('eventName is required'), 400);
    }
    c.eventBus.publish(eventName, payload);
    return sendResult(res, Result.success({ queued: true }));
}

function listCameras(req, res) {
    const c = getContainer(req);
    return sendResult(res, Result.success({ items: c.cameraManager.list() }));
}

async function createCamera(req, res) {
    const c = getContainer(req);
    const record = await c.cameraManager.create(req.body || {});
    return sendResult(res, Result.success({ item: record }), 201);
}

async function updateCamera(req, res) {
    const c = getContainer(req);
    const item = await c.cameraManager.update(String(req.params.id || ''), req.body || {});
    if (!item) {
        return sendResult(res, Result.fail('Camera not found'), 404);
    }
    return sendResult(res, Result.success({ item }));
}

async function deleteCamera(req, res) {
    const c = getContainer(req);
    const item = await c.cameraManager.remove(String(req.params.id || ''));
    if (!item) {
        return sendResult(res, Result.fail('Camera not found'), 404);
    }
    return sendResult(res, Result.success({ deleted: true }));
}

function listGates(req, res) {
    const c = getContainer(req);
    return sendResult(res, Result.success({ items: c.gateManager.list() }));
}

async function createGate(req, res) {
    const c = getContainer(req);
    const record = await c.gateManager.create(req.body || {});
    return sendResult(res, Result.success({ item: record }), 201);
}

async function updateGate(req, res) {
    const c = getContainer(req);
    const item = await c.gateManager.update(String(req.params.id || ''), req.body || {});
    if (!item) {
        return sendResult(res, Result.fail('Gate not found'), 404);
    }
    return sendResult(res, Result.success({ item }));
}

async function deleteGate(req, res) {
    const c = getContainer(req);
    const item = await c.gateManager.remove(String(req.params.id || ''));
    if (!item) {
        return sendResult(res, Result.fail('Gate not found'), 404);
    }
    return sendResult(res, Result.success({ deleted: true }));
}

function listComponents(req, res) {
    const c = getContainer(req);
    return sendResult(res, Result.success({ items: c.componentManager.list() }));
}

function listComponentModelCatalog(req, res) {
    const c = getContainer(req);
    return sendResult(res, Result.success({ items: c.componentManager.getModelCatalog() }));
}

async function toggleComponent(req, res) {
    const c = getContainer(req);
    const item = await c.componentManager.setEnabled(String(req.params.id || ''), req.body.enabled === true);
    if (!item) {
        return sendResult(res, Result.fail('Component not found'), 404);
    }
    return sendResult(res, Result.success({ item }));
}

async function reloadComponent(req, res) {
    const c = getContainer(req);
    const item = await c.componentManager.reload(String(req.params.id || ''));
    if (!item) {
        return sendResult(res, Result.fail('Component not found'), 404);
    }
    return sendResult(res, Result.success({ item }));
}

async function configureComponent(req, res) {
    const c = getContainer(req);
    const item = await c.componentManager.updateConfig(String(req.params.id || ''), req.body.config || {});
    if (!item) {
        return sendResult(res, Result.fail('Component not found'), 404);
    }
    return sendResult(res, Result.success({ item }));
}

async function listAlerts(req, res) {
    const c = getContainer(req);
    const alerts = await c.alertManager.listRecent(50);
    return sendResult(res, Result.success({ items: alerts }));
}

async function listDataset(req, res) {
    const c = getContainer(req);
    const rows = await c.datasetCollectionService.list();
    return sendResult(res, Result.success({ items: rows }));
}

async function deleteDataset(req, res) {
    const c = getContainer(req);
    const row = await c.datasetCollectionService.delete(String(req.params.id || ''));
    if (!row) {
        return sendResult(res, Result.fail('Image not found'), 404);
    }
    return sendResult(res, Result.success({ deleted: true }));
}

async function updateDatasetSettings(req, res) {
    const c = getContainer(req);
    const settings = await c.datasetCollectionService.updateSettings(req.body || {});
    return sendResult(res, Result.success({ settings }));
}

async function createVehicleRegistry(req, res) {
    const c = getContainer(req);
    const item = await c.analyticsService.registerVehicle(req.body || {});
    return sendResult(res, Result.success({ item }), 201);
}

async function deleteVehicleRegistry(req, res) {
    const c = getContainer(req);
    const item = await c.storage.deleteOne('vehicleRegistryModel', { _id: String(req.params.id || '') });
    if (!item) {
        return sendResult(res, Result.fail('Vehicle not found'), 404);
    }
    return sendResult(res, Result.success({ deleted: true }));
}

async function listVehicleRegistry(req, res) {
    const c = getContainer(req);
    const items = await c.analyticsService.listVehicleRegistry();
    return sendResult(res, Result.success({ items }));
}

async function listVehicleVisits(req, res) {
    const c = getContainer(req);
    const limit = Math.max(1, Math.min(500, Number(req.query.limit || 100)));
    const items = await c.analyticsService.listVehicleVisits(limit);
    return sendResult(res, Result.success({ items }));
}

function getVehicleThumbnail(req, res) {
    const fileName = path.basename(String(req.params.fileName || '').trim());
    if (!fileName) {
        return sendResult(res, Result.fail('File name required'), 400);
    }
    const fullPath = path.join(__dirname, '..', 'data', 'thumbnails', 'vehicles', fileName);
    return res.sendFile(fullPath, (error) => {
        if (error) {
            res.status(404).json(Result.fail('Thumbnail not found'));
        }
    });
}

async function simulateVehicleCrossing(req, res) {
    const c = getContainer(req);
    const gateId = String((req.body || {}).gateId || '').trim();
    if (!gateId) {
        return sendResult(res, Result.fail('gateId is required'), 400);
    }
    const payload = req.body || {};
    if (payload.isParked === true) {
        return sendResult(res, Result.success({ ignored: true }));
    }
    c.eventBus.publish('vehicle.crossing.detected', payload);
    return sendResult(res, Result.success({ queued: true }), 202);
}

async function simulatePersonCrossing(req, res) {
    const c = getContainer(req);
    const gateId = String((req.body || {}).gateId || '').trim();
    if (!gateId) {
        return sendResult(res, Result.fail('gateId is required'), 400);
    }
    c.eventBus.publish('person.crossing.detected', req.body || {});
    return sendResult(res, Result.success({ queued: true }), 202);
}

module.exports = {
    getDashboardStats,
    getSystemConfig,
    getInternalConfig,
    ingestInternalEvent,
    listCameras,
    createCamera,
    updateCamera,
    deleteCamera,
    listGates,
    createGate,
    updateGate,
    deleteGate,
    listComponents,
    listComponentModelCatalog,
    toggleComponent,
    reloadComponent,
    configureComponent,
    installComponentModels,
    listAlerts,
    listDataset,
    deleteDataset,
    updateDatasetSettings,
    createVehicleRegistry,
    deleteVehicleRegistry,
    listVehicleRegistry,
    listVehicleVisits,
    getVehicleThumbnail,
    simulateVehicleCrossing,
    simulatePersonCrossing
};
