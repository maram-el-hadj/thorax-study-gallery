import { AI_NOT_CONFIGURED, normalizePrediction, type AnalysisOutcome, type ModelStatus } from "@/types/ai";

export interface InferenceConfiguration { url?: string; token?: string }
export async function requestPrediction(image: Blob, filename: string, confidence: number, config: InferenceConfiguration, transport: typeof fetch = fetch): Promise<AnalysisOutcome> {
  if (!config.url?.trim()) return { status: "unconfigured", message: AI_NOT_CONFIGURED };
  try {
    const url = inferenceUrl(config.url, "/predict");
    const body = new FormData();
    body.append("file", image, filename);
    body.append("confidence_threshold", String(confidence));
    const headers = new Headers();
    if (config.token) headers.set("Authorization", `Bearer ${config.token}`);
    const response = await transport(url, { method: "POST", body, headers, signal: AbortSignal.timeout(60_000), redirect: "error" });
    if (!response.ok) return { status: "failed", message: "The inference service could not analyze this image. Please try again later." };
    const result = normalizePrediction(await response.json());
    return { status: "completed", result };
  } catch {
    return { status: "failed", message: "The inference service returned an invalid response or could not be reached. No predictions were saved." };
  }
}
export function inferenceUrl(base: string, path: string) {
  const url = new URL(base);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname))) throw new Error("Invalid service URL");
  if (url.username || url.password) throw new Error("Invalid service URL");
  url.pathname = `${url.pathname.replace(/\/$/, "")}${path}`;
  return url;
}
export async function checkHealth(config: InferenceConfiguration, transport: typeof fetch = fetch): Promise<ModelStatus> {
  if (!config.url?.trim()) return { configured: false, connected: false };
  try {
    const headers = new Headers();
    if (config.token) headers.set("Authorization", `Bearer ${config.token}`);
    const response = await transport(inferenceUrl(config.url, "/health"), { headers, signal: AbortSignal.timeout(5_000), redirect: "error" });
    if (!response.ok) return { configured: true, connected: false };
    const body: unknown = await response.json().catch(() => ({}));
    const model = body && typeof body === "object" && "model" in body && typeof body.model === "string" ? body.model.slice(0, 120) : undefined;
    return { configured: true, connected: true, ...(model ? { model } : {}) };
  } catch {
    return { configured: true, connected: false };
  }
}
