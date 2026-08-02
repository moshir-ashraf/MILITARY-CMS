const fs = require('fs/promises');
const path = require('path');

class DetectionPipelineService {
    constructor({ eventBus, logger, visionServiceClient, gateManager, thumbnailRootPath }) {
        this.eventBus = eventBus;
        this.logger = logger;
        this.visionServiceClient = visionServiceClient;
        this.gateManager = gateManager;
        this.thumbnailRootPath = thumbnailRootPath || path.join(__dirname, '..', 'data', 'thumbnails', 'vehicles');
        this.trackPositions = new Map(); // trackId -> { x, y, ts }
        this.trackMotion = new Map(); // trackId -> { stationaryFrames, lastBBox, lastCentroid }
        // prevent emitting duplicate crossing events per track+gate within a short window
        this.recentlyEmitted = new Map(); // `${trackId}:${gateId}` -> timestamp
        this.duplicateWindowMs = 5000;
        // keep a fallback map used by older logic to avoid duplicate per-gate track firing
        this.lastTrackPerGate = new Map();
    }

    async initialize() {
        await fs.mkdir(this.thumbnailRootPath, { recursive: true });
        this.eventBus.subscribe('camera.frame', (frame) => {
            this.handleFrame(frame).catch((error) => {
                this.logger.error('Frame pipeline failed', {
                    cameraId: frame.cameraId,
                    error: error.message
                });
            });
        });
    }

    scopedTrackId(cameraId, trackId) {
        const safeCameraId = String(cameraId || 'camera').trim() || 'camera';
        const safeTrackId = String(trackId || '').trim() || `track-${Date.now()}`;
        return `${safeCameraId}:${safeTrackId}`;
    }

    _centroidFromBBox(bbox) {
        const cx = (bbox.x1 + bbox.x2) / 2;
        const cy = (bbox.y1 + bbox.y2) / 2;
        return { x: cx, y: cy };
    }

    _sideOfLine(point, a, b) {
        return (b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x);
    }

    _movementMagnitude(a, b) {
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        return Math.sqrt(dx * dx + dy * dy);
    }

    _bboxArea(bbox) {
        if (!bbox) return 0;
        const width = Math.max(0, Number(bbox.x2 || 0) - Number(bbox.x1 || 0));
        const height = Math.max(0, Number(bbox.y2 || 0) - Number(bbox.y1 || 0));
        return width * height;
    }

    _isLikelyParked(trackKey, bbox, centroid) {
        const previous = this.trackMotion.get(trackKey) || {
            stationaryFrames: 0,
            lastBBox: null,
            lastCentroid: null
        };

        const movement = previous.lastCentroid ? this._movementMagnitude(previous.lastCentroid, centroid) : null;
        const area = this._bboxArea(bbox);
        const previousArea = this._bboxArea(previous.lastBBox);
        const areaDelta = previous.lastBBox ? Math.abs(area - previousArea) : null;
        const stationary = movement !== null && movement < 0.0025 && (areaDelta === null || areaDelta < 0.0015);
        const stationaryFrames = stationary ? previous.stationaryFrames + 1 : 0;

        this.trackMotion.set(trackKey, {
            stationaryFrames,
            lastBBox: bbox,
            lastCentroid: centroid
        });

        return stationaryFrames >= 3;
    }

    async _storeVehicleThumbnail(frame, detection) {
        const thumbnailBase64 = String(detection.thumbnailBase64 || '').trim();
        if (!thumbnailBase64) {
            return '';
        }
        const safeTrackId = String(detection.trackId || 'track').replace(/[^a-zA-Z0-9._-]/g, '_');
        const fileName = `${Date.now()}-${String(frame.cameraId || 'camera')}-${safeTrackId}.jpg`;
        const fullPath = path.join(this.thumbnailRootPath, fileName);
        await fs.writeFile(fullPath, Buffer.from(thumbnailBase64, 'base64'));
        return fullPath;
    }

    _shouldEmitFor(trackId, gateId) {
        const key = `${trackId}:${gateId}`;
        const now = Date.now();
        const last = this.recentlyEmitted.get(key) || 0;
        if (now - last < this.duplicateWindowMs) return false;
        this.recentlyEmitted.set(key, now);
        return true;
    }

    async handleFrame(frame) {
        const detections = await this.visionServiceClient.analyzeFrame(frame);
        const gate = this.gateManager.findById(frame.gateId) || this.gateManager.findByCameraId(frame.cameraId);

        for (const detection of detections.vehicles) {
            try {
                if (detection.isParked === true) continue;
                const scopedTrackId = this.scopedTrackId(frame.cameraId, detection.trackId);

                let centroid = null;
                if (detection.bbox && detection.bbox.x1 != null) {
                    centroid = this._centroidFromBBox(detection.bbox);
                }

                if (centroid && detection.bbox && this._isLikelyParked(scopedTrackId, detection.bbox, centroid)) {
                    continue;
                }

                const prev = this.trackPositions.get(scopedTrackId);
                if (centroid && gate && gate.crossingLine) {
                    const a = { x: gate.crossingLine.x1, y: gate.crossingLine.y1 };
                    const b = { x: gate.crossingLine.x2, y: gate.crossingLine.y2 };
                    if (!prev) {
                        this.trackPositions.set(scopedTrackId, { ...centroid, ts: Date.now() });
                        continue;
                    }

                    const prevPoint = { x: prev.x, y: prev.y };
                    const prevSide = this._sideOfLine(prevPoint, a, b);
                    const currSide = this._sideOfLine(centroid, a, b);
                    const movement = this._movementMagnitude(prevPoint, centroid);

                    if (prevSide * currSide < 0 && movement > 0.005) {
                        if (this._shouldEmitFor(scopedTrackId, gate.id)) {
                            const thumbnailPath = await this._storeVehicleThumbnail(frame, detection);
                            const direction = currSide < prevSide ? 'entry' : 'exit';
                            this.eventBus.publish('vehicle.crossing.detected', {
                                vehicleId: scopedTrackId,
                                gateId: gate.id,
                                cameraId: frame.cameraId,
                                direction,
                                confidence: detection.confidence,
                                bbox: detection.bbox,
                                centroid,
                                thumbnailPath
                            });
                        }
                    }

                    this.trackPositions.set(scopedTrackId, { ...centroid, ts: Date.now() });
                } else {
                    const stateKey = `vehicle:${(gate && gate.id) || frame.gateId || 'unknown'}`;
                    const previous = this.lastTrackPerGate && this.lastTrackPerGate.get ? this.lastTrackPerGate.get(stateKey) : null;
                    if (previous === scopedTrackId) continue;

                    if (gate && this._shouldEmitFor(scopedTrackId, gate.id)) {
                        const thumbnailPath = await this._storeVehicleThumbnail(frame, detection);
                        this.eventBus.publish('vehicle.crossing.detected', {
                            vehicleId: scopedTrackId,
                            gateId: gate ? gate.id : (frame.gateId || ''),
                            cameraId: frame.cameraId,
                            direction: gate ? gate.direction : 'unknown',
                            confidence: detection.confidence,
                            thumbnailPath
                        });
                    }

                    if (this.lastTrackPerGate) this.lastTrackPerGate.set(stateKey, scopedTrackId);
                }
            } catch (err) {
                this.logger.error('vehicle handling error', { error: err.message, cameraId: frame.cameraId });
            }
        }

        for (const detection of detections.people) {
            try {
                const stateKey = `person:${frame.gateId}`;
                const previous = this.lastTrackPerGate && this.lastTrackPerGate.get ? this.lastTrackPerGate.get(stateKey) : null;
                if (previous === detection.trackId) continue;

                if (gate && this._shouldEmitFor(detection.trackId, gate.id)) {
                    this.eventBus.publish('person.crossing.detected', {
                        personTrackId: detection.trackId,
                        gateId: gate.id,
                        cameraId: frame.cameraId,
                        direction: gate.direction,
                        confidence: detection.confidence,
                        datasetImageBase64: detection.datasetImageBase64 || ''
                    });
                }

                if (this.lastTrackPerGate) this.lastTrackPerGate.set(stateKey, detection.trackId);
            } catch (err) {
                this.logger.error('person handling error', { error: err.message, cameraId: frame.cameraId });
            }
        }
    }
}

module.exports = DetectionPipelineService;
