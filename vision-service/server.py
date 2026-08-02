import base64
import io
import json
import os
from typing import Tuple
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from PIL import Image
from ultralytics import YOLO


HOST = os.environ.get('VISION_HOST', '127.0.0.1')
PORT = int(os.environ.get('VISION_PORT', '8088'))
MODEL_PATH = os.environ.get('VISION_MODEL_PATH', os.path.join('models', 'yolo11n.pt'))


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
    model = YOLO(MODEL_PATH)
    tracker = resolve_tracker_path()

    def _send_json(self, status, payload):
        encoded = json.dumps(payload).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)

    def do_GET(self):
        if self.path == '/health':
            self._send_json(200, {'success': True, 'status': 'ok', 'modelPath': MODEL_PATH})
            return
        self._send_json(404, {'success': False, 'message': 'Not found'})

    def do_POST(self):
        if self.path != '/analyze':
            self._send_json(404, {'success': False, 'message': 'Not found'})
            return

        length = int(self.headers.get('Content-Length', '0'))
        raw = self.rfile.read(length).decode('utf-8')
        payload = json.loads(raw or '{}')
        image_base64 = payload.get('imageBase64', '')
        confidence_threshold = float(payload.get('confidenceThreshold', 0.45))
        iou_threshold = float(payload.get('iouThreshold', 0.45))

        if not image_base64:
            self._send_json(400, {'success': False, 'message': 'imageBase64 is required'})
            return

        image_bytes = base64.b64decode(image_base64)
        image = Image.open(io.BytesIO(image_bytes)).convert('RGB')
        width, height = image_size(image)
        results = self.model.track(image, conf=confidence_threshold, iou=iou_threshold, persist=True, tracker=self.tracker, verbose=False)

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
            'success': True,
            'vehicles': vehicles,
            'people': people
        })


def main():
    server = ThreadingHTTPServer((HOST, PORT), VisionHandler)
    print(f'Vision service listening on http://{HOST}:{PORT} using {MODEL_PATH}')
    server.serve_forever()


if __name__ == '__main__':
    main()