import type { InferenceConfiguration } from "@/services/aiService";
// Server-only: the token never reaches the browser. YOLO_API_URL overrides VITE_AI_API_URL.
export function inferenceConfig(): InferenceConfiguration {
  const url = process.env["YOLO_API_URL"]?.trim() || process.env["VITE_AI_API_URL"]?.trim() || import.meta.env["VITE_AI_API_URL"]?.trim();
  const token = process.env["YOLO_API_TOKEN"]?.trim();
  return { ...(url ? { url } : {}), ...(token ? { token } : {}) };
}
