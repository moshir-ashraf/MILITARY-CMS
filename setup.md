# Setup

This project is designed to run locally inside this folder.

## Requirements
- Node.js 18 or newer
- npm
- Python 3.10 or newer
- Python packages: `ultralytics` and `pillow`
- Optional: FFmpeg if you want real RTSP ingestion instead of the simulated fallback

## Install
```bash
npm install
```

Or run the full local bootstrap:
```bash
npm run setup
```

## Run
```bash
npm start
```

For a lightweight UI-only server that does not auto-start camera or vision workers:
```bash
npm run start:ui
```

To run only the standalone vision server in the split setup:
```bash
npm run start:vision
```

## Split services
- You can run the UI server without auto-starting the heavy camera and vision workers by setting `CMS_SPLIT_SERVICES=1`.
- To keep the UI server light, also set `ENABLE_LOCAL_VISION_SERVICE=0`, `ENABLE_RTSP_ADAPTER=0`, and `ENABLE_SIMULATED_INGESTION=0`.
- In split mode, point `system.visionService.endpoint` at a separate local vision server so the UI server uses it as the middle layer.
- The standalone vision service still runs from `vision-service/server.py`.

## YOLO phase
- The app now runs a local YOLO11n detector from `models/yolo11n.pt` when the model and Python runtime are available.
- The vehicle tracking component writes ByteTrack settings to `models/bytetrack.yaml`, and the local detector reads that file automatically.
- If Python is not on the machine, set `system.visionService.pythonPath` in `data/system-config.json`.
- If you want to split vision into a separate local process, set `system.visionService.endpoint` to a local HTTP service that accepts `POST /analyze` with `imageBase64` and returns `vehicles` and `people` arrays.
- If you want to refresh the model, use the existing component install flow for `yolo11n-coco`.
- The detector runs entirely locally and does not call any external vision API.

## Vision service
- Start the standalone service with `python vision-service/server.py`.
- The service defaults to `http://127.0.0.1:8088` and uses `models/yolo11n.pt`.
- The service also uses `models/bytetrack.yaml` when present.
- Point `system.visionService.endpoint` at that address to move detection out of the main app.
- Install the vision service dependencies with `pip install -r vision-service/requirements.txt`.
- The main app now tries to auto-launch the local vision service on startup when no endpoint is configured.

## Local data
- Runtime files stay under `data/` in this workspace.
- The app reads locale files from `locales/` and serves static assets from `public/` and `assests/`.
- No extra cloud services are required for the default local setup.

## Notes
- If you move the folder to another computer, install the same Node.js version and run `npm install` again.
- If you want camera ingestion from RTSP sources, set `ffmpegPath` in `data/system-config.json` or leave it empty to rely on the local environment path.
- Camera streams auto-recover on reconnect events and show stream state in the Cameras page.
