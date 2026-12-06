# Thorax – AI Chest X-Ray Analysis

A single-page AI chest X-ray analysis assistant built with TanStack Start, React, TypeScript, and Tailwind CSS.

Upload a PNG or JPEG, preview it locally, and analyze it with your own YOLOv8 service. The app requires no account, does not persist uploaded images, and never simulates detections or medical results.

## Core workflow

1. Upload or drop a chest X-ray (PNG/JPEG, up to 10 MB).
2. Choose a confidence threshold and select **Analyze X-ray**.
3. Review the original image, bounding-box visualization, detections, and output-only summary.
4. Download the annotated PNG or a PDF report.

Analysis remains disabled until `GET /health` confirms that the configured inference service is available. No detected region is not proof that an image is healthy; model output is not a medical diagnosis.

## Local development

Use npm with the TanStack Start setup:

```sh
npm install
npm run dev
```

Run checks with:

```sh
npm test
npx tsc --noEmit
```

## Connect your Python FastAPI YOLOv8 service

The browser calls the app's protected server adapter. The adapter forwards images directly to your service without saving them, and private tokens never enter frontend code.

### Required endpoints

- `GET {BASE_URL}/health` returns a successful HTTP response when the model is ready. It may include `{ "model": "YOLOv8n" }`.
- `POST {BASE_URL}/predict` accepts multipart form fields:
  - `file`: the PNG or JPEG image.
  - `confidence_threshold`: a number from 0 to 1.

A successful prediction response must match this JSON contract:

```json
{
  "success": true,
  "model_name": "YOLOv8n",
  "image_dimensions": { "width": 1024, "height": 1024 },
  "detection_count": 1,
  "detections": [
    {
      "class_name": "example_region",
      "confidence": 0.87,
      "bbox": [120, 140, 360, 420]
    }
  ],
  "inference_duration_ms": 42
}
```

Coordinates are pixels in the original image, ordered `x1, y1, x2, y2`. Return an empty `detections` array and `detection_count: 0` when the model finds no target region. If your Python response differs, adapt it only in `normalizePrediction` in `src/types/ai.ts`.

### Configuration

Add these values to your deployment environment:

- `YOLO_API_URL`: the HTTPS base URL, without `/predict` or `/health`.
- `YOLO_API_TOKEN` (optional): sent server-side as `Authorization: Bearer <token>`.

For local development, copy `.env.example` values into your local environment. `VITE_AI_API_URL` is supported as a browser-safe public URL fallback, but `YOLO_API_URL` is preferred and takes precedence. Never place tokens in a `VITE_*` variable.

HTTPS is required for deployed services; HTTP is accepted only for `localhost` or `127.0.0.1`. The app server must be able to reach both service endpoints; browser CORS settings are not involved.

