import base64
import io
import json
import sys

from PIL import Image
from ultralytics import YOLO


def load_payload():
    raw = sys.stdin.read()
    if not raw.strip():
        raise ValueError('No payload received')
    return json.loads(raw)


def normalize_box(box):
    coords = box.xyxy[0].tolist()
    return {
        'x1': float(coords[0]),
        'y1': float(coords[1]),
        'x2': float(coords[2]),
        'y2': float(coords[3]),
    }


def main():
    payload = load_payload()
    model_path = payload.get('modelPath')
    confidence_threshold = float(payload.get('confidenceThreshold', 0.45))
    iou_threshold = float(payload.get('iouThreshold', 0.45))
    image_base64 = payload.get('imageBase64', '')

    if not model_path:
        raise ValueError('modelPath is required')
    if not image_base64:
        raise ValueError('imageBase64 is required')

    model = YOLO(model_path)
    image_bytes = base64.b64decode(image_base64)
    image = Image.open(io.BytesIO(image_bytes)).convert('RGB')
    results = model.predict(image, conf=confidence_threshold, iou=iou_threshold, verbose=False)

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

    sys.stdout.write(json.dumps({'vehicles': vehicles, 'people': people}))


if __name__ == '__main__':
    main()