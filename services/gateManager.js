const mapObject = require('../utils/Mapper');

class GateManager {
    constructor({ eventBus, logger, config }) {
        this.eventBus = eventBus;
        this.logger = logger;
        this.config = config;
    }

    async initialize() {
        this.logger.info('Gate manager initialized');
    }

    list() {
        return this.config.getGates();
    }

    async create(payload) {
        const gates = this.config.getGates();
        const record = {
            id: String(Date.now()),
            name: String(payload.name || '').trim(),
            direction: String(payload.direction || 'entry').trim(),
            crossingLine: payload.crossingLine && typeof payload.crossingLine === 'object'
                ? payload.crossingLine
                : { x1: 0.2, y1: 0.5, x2: 0.8, y2: 0.5 },
            detectionSettings: payload.detectionSettings && typeof payload.detectionSettings === 'object'
                ? payload.detectionSettings
                : {},
            cameraIds: Array.isArray(payload.cameraIds) ? payload.cameraIds : []
        };
        mapObject(record, payload, record);
        gates.push(record);
        await this.config.setGates(gates);
        this.eventBus.publish('gate.created', { gate: record });
        return record;
    }

    async update(id, patch) {
        const gates = this.config.getGates();
        const index = gates.findIndex((gate) => gate.id === id);
        if (index === -1) {
            return null;
        }
        gates[index] = {
            ...gates[index],
            ...patch
        };
        mapObject(gates[index], patch, gates[index]);
        await this.config.setGates(gates);
        this.eventBus.publish('gate.updated', { gate: gates[index] });
        return gates[index];
    }

    async remove(id) {
        const gates = this.config.getGates();
        const index = gates.findIndex((gate) => gate.id === id);
        if (index === -1) {
            return null;
        }
        const [removed] = gates.splice(index, 1);
        await this.config.setGates(gates);
        this.eventBus.publish('gate.removed', { gate: removed });
        return removed;
    }

    findById(id) {
        return this.config.getGates().find((gate) => gate.id === id) || null;
    }

    findByCameraId(cameraId) {
        return this.config.getGates().find((gate) => Array.isArray(gate.cameraIds) && gate.cameraIds.includes(cameraId)) || null;
    }
}

module.exports = GateManager;
