import base64
import io
import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from PIL import Image
from ultralytics import YOLO


HOST = os.environ.get('VISION_HOST', '127.0.0.1')
PORT = int(os.environ.get('VISION_PORT', '8088'))
MODEL_PATH = os.environ.get('VISION_MODEL_PATH', os.path.join('models', 'yolo11n.pt'))


def normalize_box(box):
    coords = box.xyxy[0].tolist()
    return {
        'x1': float(coords[0]),
        'y1': float(coords[1]),
        'x2': float(coords[2]),
        'y2': float(coords[3]),
    }


class VisionHandler(BaseHTTPRequestHandler):
    model = YOLO(MODEL_PATH)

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
        results = self.model.predict(image, conf=confidence_threshold, iou=iou_threshold, verbose=False)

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
                    item = {
                        'trackId': f'{label}-{index}',
                        'confidence': float(box.conf[0].item()),
                        'bbox': normalize_box(box),
                    }
                    if label == 'person':
                        people.append(item)
                    elif label in {'car', 'truck', 'bus', 'motorcycle'}:
                        item['isParked'] = False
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