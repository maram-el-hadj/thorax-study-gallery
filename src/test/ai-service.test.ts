import { describe, expect, it, vi } from "vitest";
import { checkHealth, inferenceUrl, requestPrediction } from "@/services/aiService";
import { AI_NOT_CONFIGURED, normalizePrediction, validateImage } from "@/types/ai";

const completedResponse = {
  success: true,
  model_name: "YOLOv8n",
  image_dimensions: { width: 512, height: 512 },
  detection_count: 1,
  detections: [{ class_name: "target_region", confidence: 0.87, bbox: [10, 20, 110, 220] }],
  inference_duration_ms: 42,
};

describe("Future YOLO integration", () => {
  it("returns unconfigured without calling any model or inventing results", async () => {
    const transport = vi.fn();
    const result = await requestPrediction(new Blob(), "xray.png", 0.25, {}, transport);
    expect(result).toEqual({ status: "unconfigured", message: AI_NOT_CONFIGURED });
    expect(transport).not.toHaveBeenCalled();
    expect(result).not.toHaveProperty("detections");
  });

  it("posts the image and selected confidence to the configured predict endpoint", async () => {
    const transport = vi.fn<typeof fetch>(async () => Response.json(completedResponse));
    const image = new Blob(["real image bytes"], { type: "image/png" });
    const result = await requestPrediction(image, "xray.png", 0.45, { url: "https://model.example.com/api", token: "private-token" }, transport);

    expect(result).toEqual({ status: "completed", result: completedResponse });
    const [input, init] = transport.mock.calls[0]!;
    expect(String(input)).toBe("https://model.example.com/api/predict");
    expect(init?.method).toBe("POST");
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer private-token");
    const body = init?.body as FormData;
    expect(body.get("confidence_threshold")).toBe("0.45");
    expect(body.get("file")).toBeInstanceOf(File);
  });

  it("checks health without exposing a token or requiring an account", async () => {
    const transport = vi.fn<typeof fetch>(async () => Response.json({ model: "YOLOv8n" }));
    await expect(checkHealth({ url: "https://model.example.com" }, transport)).resolves.toEqual({ configured: true, connected: true, model: "YOLOv8n" });
    const [input, init] = transport.mock.calls[0]!;
    expect(String(input)).toBe("https://model.example.com/health");
    expect(new Headers(init?.headers).get("authorization")).toBeNull();
  });

  it("reports an unavailable model instead of producing a prediction", async () => {
    const transport = vi.fn<typeof fetch>(async () => new Response("offline", { status: 503 }));
    await expect(checkHealth({ url: "https://model.example.com" }, transport)).resolves.toEqual({ configured: true, connected: false });
    await expect(requestPrediction(new Blob(), "xray.png", 0.25, { url: "https://model.example.com" }, transport)).resolves.toEqual({
      status: "failed",
      message: "The inference service could not analyze this image. Please try again later.",
    });
  });

  it("accepts only secure service URLs except for local development", () => {
    expect(() => inferenceUrl("http://model.example.com", "/predict")).toThrow("Invalid service URL");
    expect(() => inferenceUrl("https://user:password@model.example.com", "/predict")).toThrow("Invalid service URL");
    expect(String(inferenceUrl("http://127.0.0.1:8000", "/health"))).toBe("http://127.0.0.1:8000/health");
  });

  it("rejects missing confidence scores instead of inventing them", () => {
    expect(() => normalizePrediction({ ...completedResponse, detections: [{ class_name: "target_region", bbox: [10, 20, 110, 220] }] })).toThrow();
  });

  it("requires detection count to match the real response", () => {
    expect(() => normalizePrediction({ ...completedResponse, detections: [] })).toThrow();
  });

  it("accepts a real empty detection response without claiming the image is healthy", () => {
    const empty = { ...completedResponse, detection_count: 0, detections: [] };
    expect(normalizePrediction(empty)).toEqual(empty);
  });

  it("rejects bounding boxes outside the source image", () => {
    expect(() => normalizePrediction({ ...completedResponse, detections: [{ class_name: "target_region", confidence: 0.87, bbox: [10, 20, 513, 220] }] })).toThrow();
  });

  it("rejects images over the private upload limit", () => {
    expect(() => validateImage({ type: "image/png", size: 10 * 1024 * 1024 + 1 })).toThrow();
    expect(() => validateImage({ type: "image/png", size: 10 * 1024 * 1024 })).not.toThrow();
  });
});
