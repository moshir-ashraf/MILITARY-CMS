const net = require('net');
const mapObject = require('../utils/Mapper');

class CameraManager {
    constructor({ eventBus, logger, config, enableHealthPolling = true }) {
        this.eventBus = eventBus;
        this.logger = logger;
        this.config = config;
        this.enableHealthPolling = enableHealthPolling !== false;
        this.health = new Map();
        this.streamState = new Map();
        this.timer = null;
    }

    async initialize() {
        this.eventBus.subscribe('camera.stream.started', ({ cameraId }) => {
            this.streamState.set(cameraId, 'Running');
        });
        this.eventBus.subscribe('camera.stream.stopped', ({ cameraId }) => {
            this.streamState.set(cameraId, 'Stopped');
        });
        this.eventBus.subscribe('camera.offline', ({ camera }) => {
            if (camera && camera.id) {
                this.health.set(camera.id, 'Offline');
            }
        });
        this.eventBus.subscribe('camera.recovered', ({ camera }) => {
            if (camera && camera.id) {
                this.health.set(camera.id, 'Online');
            }
        });
        if (this.enableHealthPolling !== true) {
            return;
        }
        await this.refreshHealth();
        const intervalMs = Number(this.config.getSystem().cameraHealthIntervalMs || 15000);
        this.timer = setInterval(() => {
            this.refreshHealth().catch((error) => {
                this.logger.error('Camera health refresh failed', { error: error.message });
            });
        }, intervalMs);
    }

    list() {
        return this.config.getCameras().map((camera) => ({
            ...camera,
            adapter: camera.adapter === 'simulated' ? 'simulated' : 'rtsp',
            health: this.health.get(camera.id) || 'Unknown',
            streamState: this.streamState.get(camera.id) || 'Stopped'
        }));
    }

    async create(payload) {
        const cameras = this.config.getCameras();
        const adapter = String(payload.adapter || 'rtsp').trim().toLowerCase();
        const record = {
            id: String(Date.now()),
            name: String(payload.name || '').trim(),
            rtspUrl: String(payload.rtspUrl || '').trim(),
            gateId: String(payload.gateId || '').trim(),
            enabled: payload.enabled !== false,
            description: String(payload.description || '').trim(),
            adapter: adapter === 'simulated' ? 'simulated' : 'rtsp'
        };
        mapObject(record, payload, record);
        cameras.push(record);
        await this.config.setCameras(cameras);
        this.eventBus.publish('camera.created', { camera: record });
        await this.refreshSingle(record);
        return record;
    }

    async update(id, patch) {
        const cameras = this.config.getCameras();
        const index = cameras.findIndex((camera) => camera.id === id);
        if (index === -1) {
            return null;
        }
        const nextAdapter = patch && patch.adapter ? String(patch.adapter).trim().toLowerCase() : cameras[index].adapter;
        cameras[index] = {
            ...cameras[index],
            ...patch,
            adapter: nextAdapter === 'simulated' ? 'simulated' : 'rtsp'
        };
        mapObject(cameras[index], patch, cameras[index]);
        await this.config.setCameras(cameras);
        this.eventBus.publish('camera.updated', { camera: cameras[index] });
        await this.refreshSingle(cameras[index]);
        return cameras[index];
    }

    async remove(id) {
        const cameras = this.config.getCameras();
        const index = cameras.findIndex((camera) => camera.id === id);
        if (index === -1) {
            return null;
        }
        const [removed] = cameras.splice(index, 1);
        await this.config.setCameras(cameras);
        this.health.delete(id);
        this.eventBus.publish('camera.removed', { camera: removed });
        return removed;
    }

    findById(id) {
        return this.config.getCameras().find((camera) => camera.id === id) || null;
    }

    async refreshHealth() {
        const cameras = this.config.getCameras();
        for (const camera of cameras) {
            await this.refreshSingle(camera);
        }
    }

    async refreshSingle(camera) {
        const previous = this.health.get(camera.id) || 'Unknown';
        if (camera.enabled === false) {
            this.health.set(camera.id, 'Disabled');
            return;
        }
        const reachable = await this.checkRtspReachable(camera.rtspUrl);
        const next = reachable ? 'Online' : 'Offline';
        this.health.set(camera.id, next);
        if (previous !== next) {
            this.eventBus.publish(reachable ? 'camera.recovered' : 'camera.offline', { camera });
            this.logger.warn('Camera state changed', { cameraId: camera.id, state: next });
        }
    }

    stop() {
        if (this.timer) {
            clearInterval(this.timer);
            this.timer = null;
        }
    }

    checkRtspReachable(rtspUrl) {
        return new Promise((resolve) => {
            try {
                const parsed = new URL(rtspUrl);
                const host = parsed.hostname;
                const port = Number(parsed.port || 554);
                const socket = net.connect({ host, port, timeout: 2500 }, () => {
                    socket.destroy();
                    resolve(true);
                });
                socket.on('error', () => {
                    socket.destroy();
                    resolve(false);
                });
                socket.on('timeout', () => {
                    socket.destroy();
                    resolve(false);
                });
            } catch (error) {
                resolve(false);
            }
        });
    }
}

module.exports = CameraManager;
