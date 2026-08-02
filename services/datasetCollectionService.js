const fs = require('fs/promises');
const path = require('path');

class DatasetCollectionService {
    constructor({ eventBus, logger, storage, config, datasetRootPath }) {
        this.eventBus = eventBus;
        this.logger = logger;
        this.storage = storage;
        this.config = config;
        this.datasetRootPath = datasetRootPath;
        this.savedTracks = new Set();
    }

    async initialize() {
        await fs.mkdir(this.datasetRootPath, { recursive: true });
        this.eventBus.subscribe('person.track.updated', (payload) => {
            this.capture(payload).catch((error) => {
                this.logger.error('Dataset capture failed', { error: error.message });
            });
        });
        this.logger.info('Dataset collection service initialized');
    }

    async capture(payload) {
        const systemConfig = this.config.getSystem();
        if (systemConfig.datasetCollectionEnabled !== true) {
            return;
        }
        const trackId = String(payload.trackId || '').trim();
        if (!trackId || this.savedTracks.has(trackId)) {
            return;
        }
        const items = await this.storage.list('datasetImageModel');
        const limit = Number(systemConfig.datasetLimit || 1500);
        if (items.length >= limit) {
            return;
        }
        if (!payload.imageBase64) {
            return;
        }

        const fileName = `${Date.now()}-${trackId}.jpg`;
        const fullPath = path.join(this.datasetRootPath, fileName);
        const bytes = Buffer.from(String(payload.imageBase64), 'base64');
        await fs.writeFile(fullPath, bytes);
        await this.storage.create('datasetImageModel', {
            fileName,
            filePath: fullPath,
            trackId,
            cameraId: payload.cameraId || '',
            gateId: payload.gateId || '',
            confidence: Number(payload.confidence || 0),
            timestamp: payload.timestamp || new Date().toISOString(),
            label: ''
        });
        this.savedTracks.add(trackId);
        this.eventBus.publish('dataset.image.captured', { trackId, fileName });
    }

    async list() {
        const rows = await this.storage.list('datasetImageModel');
        return rows.sort((a, b) => new Date(b.timestamp || 0) - new Date(a.timestamp || 0));
    }

    async delete(id) {
        const row = await this.storage.findOne('datasetImageModel', { _id: id });
        if (!row) {
            return null;
        }
        try {
            await fs.unlink(row.filePath);
        } catch (error) {
            this.logger.warn('Dataset image file missing at delete', { filePath: row.filePath });
        }
        await this.storage.deleteOne('datasetImageModel', { _id: id });
        return row;
    }

    async updateSettings(patch) {
        const next = {
            datasetCollectionEnabled: patch.datasetCollectionEnabled === true,
            datasetLimit: Number(patch.datasetLimit || 1500)
        };
        return this.config.updateSystem(next);
    }
}

module.exports = DatasetCollectionService;
