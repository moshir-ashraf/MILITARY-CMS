# Vision Service

Standalone local YOLO service for this workspace.

## Requirements
- Python 3.10 or newer
- `ultralytics`
- `pillow`

Or install from the local requirements file:
```bash
pip install -r vision-service/requirements.txt
```

## Start
```bash
python vision-service/server.py
```

## Environment
- `VISION_HOST` defaults to `127.0.0.1`
- `VISION_PORT` defaults to `8088`
- `VISION_MODEL_PATH` defaults to `models/yolo11n.pt`

## API
- `GET /health`
- `POST /analyze`

`POST /analyze` expects JSON with `imageBase64` and returns `vehicles` and `people` arrays.