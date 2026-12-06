import { z } from "zod";

export const AI_NOT_CONFIGURED = "AI inference service is not configured yet. Please connect the YOLOv8 model API to enable image analysis.";
export const detectionSchema = z.object({
  class_name: z.string().min(1).max(120),
  confidence: z.number().min(0).max(1),
  bbox: z.tuple([z.number().nonnegative(), z.number().nonnegative(), z.number().nonnegative(), z.number().nonnegative()]),
});
export const predictionSchema = z.object({
  success: z.literal(true),
  model_name: z.string().min(1).max(200),
  image_dimensions: z.object({ width: z.number().int().positive(), height: z.number().int().positive() }),
  detection_count: z.number().int().nonnegative(),
  detections: z.array(detectionSchema).max(1000),
  annotated_image: z.string().max(20_000_000).nullable().optional(),
  annotated_image_url: z.url().nullable().optional(),
  inference_duration_ms: z.number().nonnegative(),
}).superRefine((result, ctx) => {
  if (result.detection_count !== result.detections.length) ctx.addIssue({ code: "custom", message: "Detection count does not match results." });
  for (const detection of result.detections) {
    const [x1, y1, x2, y2] = detection.bbox;
    if (x2 < x1 || y2 < y1 || x2 > result.image_dimensions.width || y2 > result.image_dimensions.height) ctx.addIssue({ code: "custom", message: "Invalid image coordinates." });
  }
});
export type Prediction = z.infer<typeof predictionSchema>;
export type AnalysisOutcome = { status: "completed"; result: Prediction } | { status: "unconfigured" | "failed"; message: string };
export const MAX_IMAGE_SIZE = 10 * 1024 * 1024;
export function validateImage(file: Pick<File, "type" | "size">) {
  if (!["image/jpeg", "image/png"].includes(file.type)) throw new Error("Please choose a PNG or JPEG image.");
  if (file.size > MAX_IMAGE_SIZE) throw new Error("Please choose an image smaller than 10 MB.");
  if (file.size === 0) throw new Error("This image is empty.");
}
export type ModelStatus = { configured: boolean; connected: boolean; model?: string };
export function normalizePrediction(response: unknown): Prediction {
  // Adapt the external service format in this single boundary, never in views.
  return predictionSchema.parse(response);
}