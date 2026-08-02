class DetectionPipelineService {
    constructor({ eventBus, logger, visionServiceClient, gateManager }) {
        this.eventBus = eventBus;
        this.logger = logger;
        this.visionServiceClient = visionServiceClient;
        this.gateManager = gateManager;
        // track last seen centroid per trackId for trajectory-based crossing detection
        this.trackPositions = new Map(); // trackId -> { x, y, ts }
        // prevent emitting duplicate crossing events per track+gate within a short window
        this.recentlyEmitted = new Map(); // `${trackId}:${gateId}` -> timestamp
        this.duplicateWindowMs = 5000;
        // keep a fallback map used by older logic to avoid duplicate per-gate track firing
        this.lastTrackPerGate = new Map();
    }

    async initialize() {
        this.eventBus.subscribe('camera.frame', (frame) => {
            this.handleFrame(frame).catch((error) => {
                this.logger.error('Frame pipeline failed', {
                    cameraId: frame.cameraId,
                    error: error.message
                });
            });
        });
    }

    _centroidFromBBox(bbox) {
        // bbox: { x1,y1,x2,y2 } normalized [0..1]
        const cx = (bbox.x1 + bbox.x2) / 2;
        const cy = (bbox.y1 + bbox.y2) / 2;
        return { x: cx, y: cy };
    }

    _sideOfLine(point, a, b) {
        // return signed area (cross product) to determine which side the point is on
        return (b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x);
    }

    _movementMagnitude(a, b) {
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        return Math.sqrt(dx * dx + dy * dy);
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
                // prefer bbox-based crossing detection when bbox is provided and gate has crossingLine
                let centroid = null;
                if (detection.bbox && detection.bbox.x1 != null) {
                    centroid = this._centroidFromBBox(detection.bbox);
                }
                const prev = this.trackPositions.get(detection.trackId);
                if (centroid && gate && gate.crossingLine) {
                    const a = { x: gate.crossingLine.x1, y: gate.crossingLine.y1 };
                    const b = { x: gate.crossingLine.x2, y: gate.crossingLine.y2 };
                    if (!prev) {
                        // store first-seen position and continue
                        this.trackPositions.set(detection.trackId, { ...centroid, ts: Date.now() });
                        continue;
                    }
                    const prevPoint = { x: prev.x, y: prev.y };
                    const prevSide = this._sideOfLine(prevPoint, a, b);
                    const currSide = this._sideOfLine(centroid, a, b);
                    const movement = this._movementMagnitude(prevPoint, centroid);
                    // require movement magnitude to avoid noise (threshold tuned for normalized coords)
                    if (prevSide === 0 || currSide === 0) {
                        // exactly on the line, treat this as potential crossing but require movement
                    }
                    if (prevSide * currSide < 0 && movement > 0.005) {
                        // sign changed -> crossed the line between frames
                        if (this._shouldEmitFor(detection.trackId, gate.id)) {
                            // determine direction: if currSide < prevSide then one direction else other
                            const direction = currSide < prevSide ? 'entry' : 'exit';
                            this.eventBus.publish('vehicle.crossing.detected', {
                                vehicleId: detection.trackId,
                                gateId: gate.id,
                                cameraId: frame.cameraId,
                                direction,
                                confidence: detection.confidence,
                                bbox: detection.bbox,
                                centroid,
                                thumbnailPath: detection.thumbnailPath || ''
                            });
                        }
                    }
                    // update last seen position
                    this.trackPositions.set(detection.trackId, { ...centroid, ts: Date.now() });
                } else {
                    // fallback to older track-per-gate dedupe behavior when geometry data unavailable
                    const stateKey = `vehicle:${(gate && gate.id) || frame.gateId || 'unknown'}`;
                    const previous = this.lastTrackPerGate && this.lastTrackPerGate.get ? this.lastTrackPerGate.get(stateKey) : null;
                    if (previous === detection.trackId) continue;
                    if (gate && this._shouldEmitFor(detection.trackId, gate.id)) {
                        this.eventBus.publish('vehicle.crossing.detected', {
                            vehicleId: detection.trackId,
                            gateId: gate ? gate.id : (frame.gateId || ''),
                            cameraId: frame.cameraId,
                            direction: gate ? gate.direction : 'unknown',
                            confidence: detection.confidence,
                            thumbnailPath: detection.thumbnailPath || ''
                        });
                    }
                    if (this.lastTrackPerGate) this.lastTrackPerGate.set(stateKey, detection.trackId);
                }
            } catch (err) {
                this.logger.error('vehicle handling error', { error: err.message, cameraId: frame.cameraId });
            }
        }

        // People: keep original behavior (no inside count required)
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
