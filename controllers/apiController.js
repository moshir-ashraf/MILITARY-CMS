function getContainer(req) {
    return req.app.locals.container;
}

async function installComponentModels(req, res) {
    const c = getContainer(req);
    const execute = (req.body || {}).execute !== false;
    const result = await c.componentManager.installComponentModels(String(req.params.id || ''), { execute });
    if (!result) {
        return safeJson(res, { success: false, message: 'Component not found' }, 404);
    }
    return safeJson(res, { success: true, result });
}

function safeJson(res, payload, statusCode) {
    return res.status(statusCode || 200).json(payload);
}

async function getDashboardStats(req, res) {
    const c = getContainer(req);
    const stats = await c.analyticsService.getDashboardStats();
    const cameras = c.cameraManager.list();
    const alerts = await c.alertManager.listRecent(10);
    return safeJson(res, {
        success: true,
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
    });
}

function getSystemConfig(req, res) {
    const c = getContainer(req);
    return safeJson(res, { success: true, system: c.config.getSystem() });
}

function listCameras(req, res) {
    const c = getContainer(req);
    return safeJson(res, { success: true, items: c.cameraManager.list() });
}

async function createCamera(req, res) {
    const c = getContainer(req);
    const record = await c.cameraManager.create(req.body || {});
    return safeJson(res, { success: true, item: record }, 201);
}

async function updateCamera(req, res) {
    const c = getContainer(req);
    const item = await c.cameraManager.update(String(req.params.id || ''), req.body || {});
    if (!item) {
        return safeJson(res, { success: false, message: 'Camera not found' }, 404);
    }
    return safeJson(res, { success: true, item });
}

async function deleteCamera(req, res) {
    const c = getContainer(req);
    const item = await c.cameraManager.remove(String(req.params.id || ''));
    if (!item) {
        return safeJson(res, { success: false, message: 'Camera not found' }, 404);
    }
    return safeJson(res, { success: true });
}

function listGates(req, res) {
    const c = getContainer(req);
    return safeJson(res, { success: true, items: c.gateManager.list() });
}

async function createGate(req, res) {
    const c = getContainer(req);
    const record = await c.gateManager.create(req.body || {});
    return safeJson(res, { success: true, item: record }, 201);
}

async function updateGate(req, res) {
    const c = getContainer(req);
    const item = await c.gateManager.update(String(req.params.id || ''), req.body || {});
    if (!item) {
        return safeJson(res, { success: false, message: 'Gate not found' }, 404);
    }
    return safeJson(res, { success: true, item });
}

async function deleteGate(req, res) {
    const c = getContainer(req);
    const item = await c.gateManager.remove(String(req.params.id || ''));
    if (!item) {
        return safeJson(res, { success: false, message: 'Gate not found' }, 404);
    }
    return safeJson(res, { success: true });
}

function listComponents(req, res) {
    const c = getContainer(req);
    return safeJson(res, { success: true, items: c.componentManager.list() });
}

function listComponentModelCatalog(req, res) {
    const c = getContainer(req);
    return safeJson(res, { success: true, items: c.componentManager.getModelCatalog() });
}

async function toggleComponent(req, res) {
    const c = getContainer(req);
    const item = await c.componentManager.setEnabled(String(req.params.id || ''), req.body.enabled === true);
    if (!item) {
        return safeJson(res, { success: false, message: 'Component not found' }, 404);
    }
    return safeJson(res, { success: true, item });
}

async function reloadComponent(req, res) {
    const c = getContainer(req);
    const item = await c.componentManager.reload(String(req.params.id || ''));
    if (!item) {
        return safeJson(res, { success: false, message: 'Component not found' }, 404);
    }
    return safeJson(res, { success: true, item });
}

async function configureComponent(req, res) {
    const c = getContainer(req);
    const item = await c.componentManager.updateConfig(String(req.params.id || ''), req.body.config || {});
    if (!item) {
        return safeJson(res, { success: false, message: 'Component not found' }, 404);
    }
    return safeJson(res, { success: true, item });
}

async function listAlerts(req, res) {
    const c = getContainer(req);
    const alerts = await c.alertManager.listRecent(50);
    return safeJson(res, { success: true, items: alerts });
}

async function listDataset(req, res) {
    const c = getContainer(req);
    const rows = await c.datasetCollectionService.list();
    return safeJson(res, { success: true, items: rows });
}

async function deleteDataset(req, res) {
    const c = getContainer(req);
    const row = await c.datasetCollectionService.delete(String(req.params.id || ''));
    if (!row) {
        return safeJson(res, { success: false, message: 'Image not found' }, 404);
    }
    return safeJson(res, { success: true });
}

async function updateDatasetSettings(req, res) {
    const c = getContainer(req);
    const settings = await c.datasetCollectionService.updateSettings(req.body || {});
    return safeJson(res, { success: true, settings });
}

async function createVehicleRegistry(req, res) {
    const c = getContainer(req);
    const item = await c.analyticsService.registerVehicle(req.body || {});
    return safeJson(res, { success: true, item }, 201);
}

async function listVehicleRegistry(req, res) {
    const c = getContainer(req);
    const items = await c.analyticsService.listVehicleRegistry();
    return safeJson(res, { success: true, items });
}

async function listVehicleVisits(req, res) {
    const c = getContainer(req);
    const limit = Math.max(1, Math.min(500, Number(req.query.limit || 100)));
    const items = await c.analyticsService.listVehicleVisits(limit);
    return safeJson(res, { success: true, items });
}

async function simulateVehicleCrossing(req, res) {
    const c = getContainer(req);
    const gateId = String((req.body || {}).gateId || '').trim();
    if (!gateId) {
        return safeJson(res, { success: false, message: 'gateId is required' }, 400);
    }
    const payload = req.body || {};
    if (payload.isParked === true) {
        return safeJson(res, { success: true, ignored: true });
    }
    c.eventBus.publish('vehicle.crossing.detected', payload);
    return safeJson(res, { success: true, queued: true }, 202);
}

async function simulatePersonCrossing(req, res) {
    const c = getContainer(req);
    const gateId = String((req.body || {}).gateId || '').trim();
    if (!gateId) {
        return safeJson(res, { success: false, message: 'gateId is required' }, 400);
    }
    c.eventBus.publish('person.crossing.detected', req.body || {});
    return safeJson(res, { success: true, queued: true }, 202);
}

module.exports = {
    getDashboardStats,
    getSystemConfig,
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
    listVehicleRegistry,
    listVehicleVisits,
    simulateVehicleCrossing,
    simulatePersonCrossing
};
