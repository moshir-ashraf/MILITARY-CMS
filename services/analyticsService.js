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
        const event = await this.storage.create('vehicleEventModel', {
            vehicleId: String(payload.vehicleId || '').trim() || `vehicle-${Date.now()}`,
            gateId: String(payload.gateId || '').trim(),
            cameraId: String(payload.cameraId || '').trim(),
            direction,
            confidence: Number(payload.confidence || 0),
            thumbnailPath: String(payload.thumbnailPath || '').trim(),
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
                    confidence: event.confidence
                });
            }
        }

        if (direction === 'exit') {
            const inside = await this.storage.findOne('vehicleInsideModel', { vehicleId: event.vehicleId });
            if (inside) {
                await this.storage.create('vehicleVisitModel', {
                    vehicleId: event.vehicleId,
                    enteredAt: inside.enteredAt,
                    exitedAt: nowIso,
                    durationSeconds: Math.max(0, Math.floor((new Date(nowIso) - new Date(inside.enteredAt)) / 1000)),
                    entryGateId: inside.gateId,
                    exitGateId: event.gateId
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
            images: Array.isArray(payload.images) ? payload.images : []
        });
        return vehicle;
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
        return this.storage.list('vehicleRegistryModel');
    }

    async listVehicleVisits(limit = 100) {
        const rows = await this.storage.list('vehicleVisitModel');
        return rows
            .sort((a, b) => new Date(b.exitedAt || 0) - new Date(a.exitedAt || 0))
            .slice(0, limit);
    }
}

module.exports = AnalyticsService;
