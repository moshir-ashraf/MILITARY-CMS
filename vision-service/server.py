import base64
import io
import json
import os
from datetime import datetime
from typing import Tuple
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from PIL import Image
from ultralytics import YOLO
from dotenv import load_dotenv


load_dotenv(os.path.join(os.path.dirname(os.path.dirname(__file__)), '.env'))


HOST = os.environ.get('VISION_HOST', '127.0.0.1')
PORT = int(os.environ.get('VISION_PORT', '8088'))
MODEL_PATH = os.environ.get('VISION_MODEL_PATH', os.path.join('models', 'yolo11n.pt'))
LOG_PATH = os.environ.get('VISION_LOG_PATH', os.path.join('vision-service', 'logs', 'vision.log'))


def ensure_log_dir():
    directory = os.path.dirname(LOG_PATH)
    if directory:
        os.makedirs(directory, exist_ok=True)


def write_log(level: str, message: str, details=None):
    ensure_log_dir()
    payload = {
        'timestamp': datetime.utcnow().isoformat() + 'Z',
        'level': level,
        'message': message,
        'details': details
    }
    with open(LOG_PATH, 'a', encoding='utf-8') as handle:
        handle.write(json.dumps(payload) + '\n')


def read_recent_logs(limit: int = 12):
    try:
        with open(LOG_PATH, 'r', encoding='utf-8') as handle:
            lines = [line.strip() for line in handle.readlines() if line.strip()]
    except FileNotFoundError:
        return []
    items = []
    for line in lines[-max(1, int(limit)) :]:
        try:
            items.append(json.loads(line))
        except Exception:
            items.append({'timestamp': '', 'level': 'INFO', 'message': line, 'details': None})
    return items


def resolve_tracker_path():
    configured = str(os.environ.get('VISION_TRACKER_PATH', '')).strip()
    if configured and os.path.exists(configured):
        return configured

    default_path = os.path.join('models', 'bytetrack.yaml')
    if os.path.exists(default_path):
        return default_path

    return 'bytetrack.yaml'


def image_size(image: Image.Image) -> Tuple[int, int]:
    width, height = image.size
    return max(width, 1), max(height, 1)


def normalize_box(box, width: int, height: int):
    coords = box.xyxy[0].tolist()
    return {
        'x1': float(coords[0]) / width,
        'y1': float(coords[1]) / height,
        'x2': float(coords[2]) / width,
        'y2': float(coords[3]) / height,
    }


def clamp(value, minimum, maximum):
    return max(minimum, min(maximum, value))


def crop_base64(image: Image.Image, bbox, width: int, height: int, padding: float = 0.08):
    x1 = clamp(bbox[0] * width, 0, width - 1)
    y1 = clamp(bbox[1] * height, 0, height - 1)
    x2 = clamp(bbox[2] * width, 1, width)
    y2 = clamp(bbox[3] * height, 1, height)
    pad_x = (x2 - x1) * padding
    pad_y = (y2 - y1) * padding
    left = int(clamp(x1 - pad_x, 0, width - 1))
    top = int(clamp(y1 - pad_y, 0, height - 1))
    right = int(clamp(x2 + pad_x, left + 1, width))
    bottom = int(clamp(y2 + pad_y, top + 1, height))
    cropped = image.crop((left, top, right, bottom))
    buffer = io.BytesIO()
    cropped.save(buffer, format='JPEG', quality=82, optimize=True)
    return base64.b64encode(buffer.getvalue()).decode('utf-8')


class VisionHandler(BaseHTTPRequestHandler):
    model = None
    model_error = None
    tracker = resolve_tracker_path()

    @classmethod
    def ensure_model(cls):
        if cls.model is not None or cls.model_error is not None:
            return cls.model
        try:
            cls.model = YOLO(MODEL_PATH)
        except Exception as error:
            cls.model_error = error
            write_log('WARN', 'Vision model not installed', {'modelPath': MODEL_PATH, 'error': str(error)})
        return cls.model

    @classmethod
    def model_status(cls):
        if cls.model is not None:
            return os.path.basename(MODEL_PATH)
        if cls.model_error is not None:
            return 'Model Not Installed'
        return 'Loading'

    def log_message(self, format, *args):
        write_log('INFO', 'http-request', {
            'method': getattr(self, 'command', ''),
            'path': getattr(self, 'path', ''),
            'message': format % args if args else format
        })

    def render_index(self):
        logs = read_recent_logs(12)
        model_state = self.model_status()
        cards = [
            ('Health', 'Running' if model_state != 'Model Not Installed' else 'Degraded'),
            ('Model', model_state),
            ('Tracker', os.path.basename(self.tracker)),
        ]
        log_items = ''.join(
            f"<li><strong>{entry.get('level', 'INFO')}</strong><span>{entry.get('message', '')}</span><small>{entry.get('timestamp', '')}</small></li>"
            for entry in logs
        ) or '<li><span>No recent log entries.</span></li>'
        html = f"""<!DOCTYPE html>
<html lang='en'>
<head>
    <meta charset='UTF-8'>
    <meta name='viewport' content='width=device-width, initial-scale=1.0'>
    <title>Vision Service</title>
    <style>
        :root{{--bg:#07111f;--surface:#101b2d;--border:#203047;--text:#eef4ff;--muted:#8ba0bc;--accent:#6ee7f9;--accent2:#3b82f6}}
        *{{box-sizing:border-box}} body{{margin:0;font-family:Segoe UI,Tahoma,Arial,sans-serif;background:linear-gradient(180deg,var(--bg),#040814);color:var(--text)}}
        main{{max-width:1100px;margin:0 auto;padding:24px;display:grid;gap:16px}} .card{{background:var(--surface);border:1px solid var(--border);border-radius:16px;padding:18px}}
        .hero{{display:flex;justify-content:space-between;gap:16px;align-items:center}} .eyebrow{{margin:0 0 8px;color:var(--accent);text-transform:uppercase;letter-spacing:.08em;font-size:.82rem}} h1,h2,p{{margin:0}}
        .summary{{color:var(--muted);margin-top:8px;line-height:1.5}} .grid{{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px}} .stat{{padding:14px;border:1px solid var(--border);border-radius:14px;background:rgba(255,255,255,.03)}}
        .stat strong{{display:block;font-size:1.4rem;margin-top:6px}} .links{{display:flex;gap:10px;flex-wrap:wrap}} .chip{{display:inline-flex;align-items:center;padding:10px 14px;border-radius:999px;background:rgba(59,130,246,.18);color:var(--accent);text-decoration:none}}
        ul{{list-style:none;padding:0;margin:0;display:grid;gap:8px}} li{{display:grid;gap:4px;padding:10px 12px;border-radius:12px;background:rgba(255,255,255,.03);border:1px solid var(--border)}} small{{color:var(--muted)}} .badge{{display:inline-flex;padding:6px 10px;border-radius:999px;background:rgba(110,231,249,.12);color:var(--accent)}}
        @media (max-width:720px){{.hero{{flex-direction:column;align-items:flex-start}}}}
    </style>
</head>
<body>
<main>
    <section class='card hero'>
        <div>
            <p class='eyebrow'>Vision Service</p>
            <h1>Local YOLO analyzer</h1>
            <p class='summary'>This page shows the standalone vision process, its model path, and the latest service log lines so you can verify it from the browser.</p>
        </div>
        <div class='badge'>{'Running' if self.model_status() != 'Model Not Installed' else 'Model Not Installed'}</div>
    </section>
    <section class='card'>
        <div class='links'>
            <a class='chip' href='/health'>Health</a>
            <span class='chip'>POST /analyze</span>
        </div>
    </section>
    <section class='grid'>
        {''.join(f"<article class='stat'><span>{label}</span><strong>{value}</strong></article>" for label, value in cards)}
    </section>
    <section class='card'>
        <h2>Recent Logs</h2>
        <ul>{log_items}</ul>
    </section>
</main>
</body>
</html>"""
        return html

    def _send_json(self, status, payload):
        encoded = json.dumps(payload).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)

    def do_GET(self):
        if self.path == '/':
            encoded = self.render_index().encode('utf-8')
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Content-Length', str(len(encoded)))
            self.end_headers()
            self.wfile.write(encoded)
            return
        if self.path == '/health':
            model_state = self.model_status()
            self._send_json(200, {'success': {'status': True, 'type': 'Success'}, 'data': {'status': 'ok' if model_state != 'Model Not Installed' else 'degraded', 'modelPath': MODEL_PATH, 'modelStatus': model_state, 'ready': model_state not in {'Model Not Installed', 'Loading'}}, 'message': 'Succeeded Executing Transaction.'})
            return
        self._send_json(404, {'success': {'status': False, 'type': 'Failure'}, 'message': 'Not found'})

    def do_POST(self):
        if self.path != '/analyze':
            self._send_json(404, {'success': {'status': False, 'type': 'Failure'}, 'message': 'Not found'})
            return

        length = int(self.headers.get('Content-Length', '0'))
        raw = self.rfile.read(length).decode('utf-8')
        payload = json.loads(raw or '{}')
        image_base64 = payload.get('imageBase64', '')
        confidence_threshold = float(payload.get('confidenceThreshold', 0.45))
        iou_threshold = float(payload.get('iouThreshold', 0.45))

        if not image_base64:
            self._send_json(400, {'success': {'status': False, 'type': 'Failure'}, 'message': 'imageBase64 is required'})
            return

        model = self.ensure_model()
        if model is None:
            self._send_json(503, {
                'success': {'status': False, 'type': 'Failure'},
                'message': 'Model Not Installed',
                'data': {
                    'status': 'degraded',
                    'modelPath': MODEL_PATH,
                    'modelStatus': 'Model Not Installed'
                }
            })
            return

        image_bytes = base64.b64decode(image_base64)
        image = Image.open(io.BytesIO(image_bytes)).convert('RGB')
        width, height = image_size(image)
        results = model.track(image, conf=confidence_threshold, iou=iou_threshold, persist=True, tracker=self.tracker, verbose=False)

        vehicles = []
        people = []
        if results:
            result = results[0]
            boxes = getattr(result, 'boxes', None)
            names = getattr(result, 'names', {}) or {}
            if boxes is not None:
                for index, box in enumerate(boxes):
                    cls_id = int(box.cls[0].item())
                    label = str(names.get(cls_id, cls_id)).lower()
                    track_id = None
                    if getattr(box, 'id', None) is not None:
                        track_id = int(box.id[0].item())
                    bbox = normalize_box(box, width, height)
                    item = {
                        'trackId': str(track_id if track_id is not None else f'{label}-{index}'),
                        'confidence': float(box.conf[0].item()),
                        'bbox': bbox,
                    }
                    if label == 'person':
                        item['datasetImageBase64'] = crop_base64(image, [bbox['x1'], bbox['y1'], bbox['x2'], bbox['y2']], width, height)
                        people.append(item)
                    elif label in {'car', 'truck', 'bus', 'motorcycle'}:
                        item['isParked'] = False
                        item['thumbnailBase64'] = crop_base64(image, [bbox['x1'], bbox['y1'], bbox['x2'], bbox['y2']], width, height)
                        vehicles.append(item)

        self._send_json(200, {
            'success': {'status': True, 'type': 'Success'},
            'message': 'Succeeded Executing Transaction.',
            'vehicles': vehicles,
            'people': people
        })


def main():
    write_log('INFO', 'Vision service starting', {'host': HOST, 'port': PORT, 'modelPath': MODEL_PATH})
    VisionHandler.ensure_model()
    server = ThreadingHTTPServer((HOST, PORT), VisionHandler)
    write_log('INFO', 'Vision service listening', {'host': HOST, 'port': PORT, 'modelPath': MODEL_PATH})
    server.serve_forever()


if __name__ == '__main__':
    main()