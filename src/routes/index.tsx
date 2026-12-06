import { createFileRoute } from "@tanstack/react-router";
import { XrayAssistant } from "@/components/xray-assistant";
import { pageHead } from "@/lib/page-head";

// The home route ships no og:image, so serve-time hosting can inject the project's social preview.
export const Route = createFileRoute("/")({
  head: () => pageHead("AI Chest X-ray Analysis", "Upload a chest X-ray to detect and localize suspicious regions with a YOLOv8 model."),
  component: XrayAssistant,
});
