class AnalyticsService {
    constructor({ eventBus, logger, storage }) {
        this.eventBus = eventBus;
        this.logger = logger;
        this.storage = storage;
    }

    async initialize() {
        this.logger.info('Analytics service initialized');
        this.eventBus.subscribe('vehicle.crossing.detected', (payload) => {
            this.recordVehicleCrossing(payload).catch((error) => {
                this.logger.error('Vehicle crossing persistence failed', { error: error.message });
            });
        });
        this.eventBus.subscribe('person.crossing.detected', (payload) => {
            this.recordPersonCrossing(payload).catch((error) => {
                this.logger.error('Person crossing persistence failed', { error: error.message });
            });
        });
    }

    async recordVehicleCrossing(payload) {
        if (payload.isParked === true) {
            return { error: 'IGNORED_PARKED_VEHICLE' };
        }
        const direction = String(payload.direction || 'entry').toLowerCase();
        const nowIso = new Date().toISOString();
        const registryMatch = await this.resolveVehicleRegistryMatch(payload);
        const event = await this.storage.create('vehicleEventModel', {
            vehicleId: String(payload.vehicleId || '').trim() || `vehicle-${Date.now()}`,
            gateId: String(payload.gateId || '').trim(),
            cameraId: String(payload.cameraId || '').trim(),
            direction,
            confidence: Number(payload.confidence || 0),
            thumbnailPath: String(payload.thumbnailPath || '').trim(),
            registryId: registryMatch ? registryMatch._id : '',
            registryPlate: registryMatch ? registryMatch.plate : '',
            registryOwner: registryMatch ? registryMatch.owner : '',
            registryDepartment: registryMatch ? registryMatch.department : '',
            registryMatchReason: registryMatch ? registryMatch.matchReason : '',
            timestamp: nowIso
        });

        if (direction === 'entry') {
            const insideRecord = await this.storage.findOne('vehicleInsideModel', { vehicleId: event.vehicleId });
            if (!insideRecord) {
                await this.storage.create('vehicleInsideModel', {
                    vehicleId: event.vehicleId,
                    enteredAt: nowIso,
                    gateId: event.gateId,
                    cameraId: event.cameraId,
                    confidence: event.confidence,
                    thumbnailPath: event.thumbnailPath,
                    registryId: event.registryId,
                    registryPlate: event.registryPlate,
                    registryOwner: event.registryOwner,
                    registryDepartment: event.registryDepartment
                });
            }
        }

        if (direction === 'exit') {
            const inside = await this.storage.findOne('vehicleInsideModel', { vehicleId: event.vehicleId });
            if (inside) {
                await this.storage.create('vehicleVisitModel', {
                    vehicleId: event.vehicleId,
                    registryId: inside.registryId || event.registryId || '',
                    registryPlate: inside.registryPlate || event.registryPlate || '',
                    registryOwner: inside.registryOwner || event.registryOwner || '',
                    registryDepartment: inside.registryDepartment || event.registryDepartment || '',
                    enteredAt: inside.enteredAt,
                    exitedAt: nowIso,
                    durationSeconds: Math.max(0, Math.floor((new Date(nowIso) - new Date(inside.enteredAt)) / 1000)),
                    entryGateId: inside.gateId,
                    exitGateId: event.gateId,
                    entryCameraId: inside.cameraId,
                    exitCameraId: event.cameraId,
                    entryThumbnailPath: inside.thumbnailPath || '',
                    exitThumbnailPath: event.thumbnailPath || inside.thumbnailPath || '',
                    confidence: Math.max(Number(inside.confidence || 0), Number(event.confidence || 0))
                });
                await this.storage.deleteOne('vehicleInsideModel', { vehicleId: event.vehicleId });
            }
        }

        this.eventBus.publish('vehicle.crossed', { event });
        return { event };
    }

    async recordPersonCrossing(payload) {
        const direction = String(payload.direction || 'entry').toLowerCase();
        const event = await this.storage.create('personEventModel', {
            personTrackId: String(payload.personTrackId || '').trim() || `person-${Date.now()}`,
            gateId: String(payload.gateId || '').trim(),
            cameraId: String(payload.cameraId || '').trim(),
            direction,
            timestamp: new Date().toISOString(),
            confidence: Number(payload.confidence || 0)
        });
        this.eventBus.publish('person.crossed', { event });
        if (payload.datasetImageBase64) {
            this.eventBus.publish('person.track.updated', {
                trackId: event.personTrackId,
                cameraId: event.cameraId,
                gateId: event.gateId,
                confidence: event.confidence,
                imageBase64: payload.datasetImageBase64,
                timestamp: event.timestamp
            });
        }
        return { event };
    }

    async registerVehicle(payload) {
        const vehicle = await this.storage.create('vehicleRegistryModel', {
            plate: String(payload.plate || '').trim(),
            owner: String(payload.owner || '').trim(),
            department: String(payload.department || '').trim(),
            notes: String(payload.notes || '').trim(),
            trackIds: Array.isArray(payload.trackIds)
                ? payload.trackIds.map((value) => String(value || '').trim()).filter(Boolean)
                : [],
            images: Array.isArray(payload.images) ? payload.images : []
        });
        return vehicle;
    }

    async resolveVehicleRegistryMatch(payload) {
        const vehicleId = String(payload.vehicleId || '').trim();
        const plate = String(payload.plate || '').trim();
        const registry = await this.storage.list('vehicleRegistryModel');
        const directMatch = registry.find((row) => {
            const trackIds = Array.isArray(row.trackIds) ? row.trackIds : [];
            return (vehicleId && trackIds.includes(vehicleId)) || (plate && String(row.plate || '').trim().toLowerCase() === plate.toLowerCase());
        });
        if (!directMatch) {
            return null;
        }
        return {
            ...directMatch,
            matchReason: vehicleId && Array.isArray(directMatch.trackIds) && directMatch.trackIds.includes(vehicleId)
                ? 'trackId'
                : 'plate'
        };
    }

    async getDashboardStats() {
        const vehiclesInside = await this.storage.list('vehicleInsideModel');
        const vehicleEvents = await this.storage.list('vehicleEventModel');
        const personEvents = await this.storage.list('personEventModel');
        const today = new Date();
        const dayKey = `${today.getUTCFullYear()}-${today.getUTCMonth()}-${today.getUTCDate()}`;
        const isToday = (value) => {
            const date = new Date(value || 0);
            return `${date.getUTCFullYear()}-${date.getUTCMonth()}-${date.getUTCDate()}` === dayKey;
        };
        const entriesToday = vehicleEvents.filter((entry) => entry.direction === 'entry' && isToday(entry.timestamp)).length;
        const exitsToday = vehicleEvents.filter((entry) => entry.direction === 'exit' && isToday(entry.timestamp)).length;
        const peopleToday = personEvents.filter((entry) => isToday(entry.timestamp)).length;
        const recentActivity = [...vehicleEvents, ...personEvents]
            .sort((a, b) => new Date(b.timestamp || 0) - new Date(a.timestamp || 0))
            .slice(0, 15);
        return {
            vehiclesInside: vehiclesInside.length,
            vehicleEntriesToday: entriesToday,
            vehicleExitsToday: exitsToday,
            peopleEventsToday: peopleToday,
            recentActivity
        };
    }

    async listVehicleRegistry() {
        const rows = await this.storage.list('vehicleRegistryModel');
        return rows
            .map((row) => ({
                ...row,
                trackIds: Array.isArray(row.trackIds) ? row.trackIds : [],
                images: Array.isArray(row.images) ? row.images : []
            }))
            .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    }

    async listVehicleVisits(limit = 100) {
        const rows = await this.storage.list('vehicleVisitModel');
        const registry = await this.storage.list('vehicleRegistryModel');
        return rows
            .sort((a, b) => new Date(b.exitedAt || 0) - new Date(a.exitedAt || 0))
            .slice(0, limit)
            .map((row) => {
                const registryMatch = this.matchRegistryRow(registry, row);
                return {
                    ...row,
                    registryId: row.registryId || (registryMatch ? registryMatch._id : ''),
                    registryPlate: row.registryPlate || (registryMatch ? registryMatch.plate : ''),
                    registryOwner: row.registryOwner || (registryMatch ? registryMatch.owner : ''),
                    registryDepartment: row.registryDepartment || (registryMatch ? registryMatch.department : ''),
                    registryImages: registryMatch ? registryMatch.images || [] : []
                };
            });
    }

    matchRegistryRow(registry, visitRow) {
        const vehicleId = String(visitRow.vehicleId || '').trim();
        const direct = registry.find((row) => row._id === visitRow.registryId);
        if (direct) {
            return direct;
        }
        return registry.find((row) => {
            const trackIds = Array.isArray(row.trackIds) ? row.trackIds : [];
            return vehicleId && trackIds.includes(vehicleId);
        }) || null;
    }
}

module.exports = AnalyticsService;
