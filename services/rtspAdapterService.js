const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

// RTSP Adapter service: spawns ffmpeg per camera and emits frames on the event bus.
// Requires ffmpeg to be installed and available on PATH.
// This implementation reads MJPEG or single JPEG frames from ffmpeg stdout and
// publishes 'camera.frame' events with a minimal payload. It's resilient and
// restarts ffmpeg on errors with exponential backoff.

class RtspAdapterService {
  constructor({ eventBus, logger, cameraManager, config }) {
    this.eventBus = eventBus;
    this.logger = logger;
    this.cameraManager = cameraManager;
    this.config = config;
    this.processes = new Map(); // cameraId -> { proc, restarting, backoff }
    this.ffmpegUnavailable = false;
    this.ffmpegExecutable = this.resolveFfmpegExecutable();
  }

  async initialize() {
    // Start adapters for enabled cameras
    const cameras = this.cameraManager.list();
    for (const cam of cameras) {
      if (cam.enabled !== false && (cam.adapter || 'rtsp') === 'rtsp') {
        this.startCamera(cam).catch((e) => this.logger.error('startCamera failed', { cameraId: cam.id, error: e.message }));
      }
    }

    this.eventBus.subscribe('camera.created', ({ camera }) => {
      if ((camera.adapter || 'rtsp') !== 'rtsp') return;
      this.startCamera(camera).catch((e) => this.logger.error('startCamera failed', { cameraId: camera.id, error: e.message }));
    });
    this.eventBus.subscribe('camera.updated', ({ camera }) => {
      if ((camera.adapter || 'rtsp') !== 'rtsp') {
        this.stopCamera(camera.id);
        return;
      }
      this.restartCamera(camera).catch((e) => this.logger.error('restartCamera failed', { cameraId: camera.id, error: e.message }));
    });
    this.eventBus.subscribe('camera.removed', ({ camera }) => this.stopCamera(camera.id));
    this.eventBus.subscribe('camera.recovered', ({ camera }) => {
      if (!camera || (camera.adapter || 'rtsp') !== 'rtsp' || camera.enabled === false) {
        return;
      }
      if (!this.processes.has(String(camera.id))) {
        this.startCamera(camera).catch((e) => this.logger.error('startCamera failed', { cameraId: camera.id, error: e.message }));
      }
    });
  }

  // Build ffmpeg args to output MJPEG frames to stdout at desired fps
  ffmpegArgsFor(rtspUrl, fps = 1) {
    // -rtsp_transport tcp helps with many Hikvision cameras
    // -an no audio, -sn no subtitles
    // -r sets output frame rate
    // -f mjpeg provides a multipart/x-mixed-replace like stream of JPEGs
    return ['-hide_banner', '-loglevel', 'warning', '-nostats', '-rtsp_transport', 'tcp', '-i', rtspUrl, '-an', '-sn', '-r', String(fps), '-vf', 'scale=640:-1', '-f', 'mjpeg', 'pipe:1'];
  }

  resolveFfmpegExecutable() {
    const configured = this.config && this.config.getSystem && this.config.getSystem().ffmpegPath
      ? String(this.config.getSystem().ffmpegPath).trim()
      : '';
    if (configured && fs.existsSync(configured)) {
      return configured;
    }
    if (process.platform === 'win32') {
      const wingetLink = path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Links', 'ffmpeg.exe');
      if (fs.existsSync(wingetLink)) {
        return wingetLink;
      }
    }
    return 'ffmpeg';
  }

  startCamera(camera) {
    const cameraId = String(camera.id);
    if (this.ffmpegUnavailable === true) return Promise.resolve();
    if ((camera.adapter || 'rtsp') !== 'rtsp') return Promise.resolve();
    if (this.processes.has(cameraId)) return Promise.resolve();
    const container = { cameraId, restarting: false, backoff: 1000, proc: null };
    this.processes.set(cameraId, container);
    return this._spawnLoop(container, camera).catch((err) => {
      this.logger.error('rtsp spawn loop failed', { cameraId, error: err.message });
    });
  }

  async _spawnLoop(container, camera) {
    while (this.processes.has(container.cameraId) && (camera.enabled !== false)) {
      try {
        await this._spawnOnce(container, camera);
        // if _spawnOnce resolves, break loop
        break;
      } catch (err) {
        if (err && String(err.message || '').includes('ENOENT')) {
          this.ffmpegUnavailable = true;
          this.logger.error('ffmpeg not found on PATH; RTSP adapter disabled', {});
          this.processes.delete(container.cameraId);
          break;
        }
        this.logger.warn('ffmpeg process ended unexpectedly', { cameraId: container.cameraId, error: err.message });
        container.restarting = true;
        await this._delay(container.backoff);
        container.backoff = Math.min(30000, container.backoff * 2);
      }
    }
  }

  _spawnOnce(container, camera) {
    return new Promise((resolve, reject) => {
      const args = this.ffmpegArgsFor(camera.rtspUrl, 1);
      const proc = spawn(this.ffmpegExecutable, args, { env: process.env });
      container.proc = proc;
      container.restarting = false;
      container.backoff = 1000;
      this.logger.info('ffmpeg started', { cameraId: container.cameraId, pid: proc.pid });
      this.eventBus.publish('camera.stream.started', { cameraId: container.cameraId });

      let buffer = Buffer.alloc(0);
      const stdout = proc.stdout;

      stdout.on('data', (chunk) => {
        // append to buffer and try to extract JPEG frames
        buffer = Buffer.concat([buffer, chunk]);
        // JPEG frames start with 0xFFD8 and end with 0xFFD9
        let start = buffer.indexOf(Buffer.from([0xff, 0xd8]));
        let end = buffer.indexOf(Buffer.from([0xff, 0xd9]), start + 2);
        while (start !== -1 && end !== -1) {
          const jpg = buffer.slice(start, end + 2);
          // publish frame event
          this.eventBus.publish('camera.frame', {
            frameId: `${container.cameraId}-${Date.now()}`,
            cameraId: container.cameraId,
            gateId: camera.gateId || '',
            capturedAt: new Date().toISOString(),
            imageBuffer: jpg
          });
          buffer = buffer.slice(end + 2);
          start = buffer.indexOf(Buffer.from([0xff, 0xd8]));
          end = buffer.indexOf(Buffer.from([0xff, 0xd9]), start + 2);
        }
      });

      proc.stderr.on('data', (d) => {
        const txt = String(d || '').trim();
        if (!txt) {
          return;
        }
        const line = txt.split(/\r?\n/)[0];
        const lower = line.toLowerCase();
        if (lower.includes('error') || lower.includes('failed') || lower.includes('unable')) {
          this.logger.warn('ffmpeg', { cameraId: container.cameraId, line });
        }
      });

      proc.on('exit', (code, signal) => {
        this.logger.warn('ffmpeg exited', { cameraId: container.cameraId, code, signal });
        container.proc = null;
        this.eventBus.publish('camera.stream.stopped', { cameraId: container.cameraId });
        if (!this.processes.has(container.cameraId)) {
          resolve();
          return;
        }
        reject(new Error(`ffmpeg exited code=${code} signal=${signal}`));
      });

      proc.on('error', (err) => {
        this.logger.error('ffmpeg spawn error', { cameraId: container.cameraId, error: err.message });
        container.proc = null;
        reject(err);
      });
    });
  }

  stopCamera(cameraId) {
    const container = this.processes.get(String(cameraId));
    if (!container) return;
    if (container.proc) {
      try {
        container.proc.kill('SIGTERM');
      } catch (e) {
        // ignore
      }
    }
    this.processes.delete(String(cameraId));
    this.eventBus.publish('camera.stream.stopped', { cameraId: String(cameraId) });
    this.logger.info('stopped ffmpeg for camera', { cameraId });
  }

  stopAll() {
    for (const cameraId of Array.from(this.processes.keys())) {
      this.stopCamera(cameraId);
    }
  }

  restartCamera(camera) {
    this.stopCamera(camera.id);
    if (camera.enabled !== false) this.startCamera(camera);
  }

  _delay(ms) {
    return new Promise((res) => setTimeout(res, ms));
  }

  getStatus() {
    return Array.from(this.processes.values()).map((entry) => ({
      cameraId: entry.cameraId,
      running: !!(entry.proc && entry.proc.pid),
      restarting: entry.restarting === true,
      backoffMs: entry.backoff,
      ffmpegExecutable: this.ffmpegExecutable
    }));
  }

  getRuntimeInfo() {
    return {
      ffmpegExecutable: this.ffmpegExecutable,
      ffmpegAvailable: this.ffmpegUnavailable !== true
    };
  }
}

module.exports = RtspAdapterService;
