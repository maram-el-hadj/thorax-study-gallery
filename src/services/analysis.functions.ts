import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { validateImage } from "@/types/ai";
import { inferenceConfig } from "@/services/inference.server";

export const inferenceStatus = createServerFn({ method: "GET" }).handler(async () => {
  const { checkHealth } = await import("@/services/aiService");
  return checkHealth(inferenceConfig());
});

// Images pass straight through to the model and are never stored.
export const analyzeXray = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => {
    if (!(data instanceof FormData)) throw new Error("Invalid request.");
    const file = data.get("file");
    if (!(file instanceof File)) throw new Error("Please choose an image.");
    validateImage(file);
    const confidence = z.coerce.number().min(0).max(1).parse(data.get("confidence") ?? 0.25);
    return { file, confidence };
  })
  .handler(async ({ data }) => {
    const { requestPrediction } = await import("@/services/aiService");
    return requestPrediction(data.file, data.file.name.slice(0, 255), data.confidence, inferenceConfig());
  });
