import { useEffect, useRef, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Activity, Upload, X, FileImage, LoaderCircle, Sparkles, Download, FileText, ScanLine, CircleAlert, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { analyzeXray, inferenceStatus } from "@/services/analysis.functions";
import { validateImage, type Prediction } from "@/types/ai";

function useModelStatus() {
  const getStatus = useServerFn(inferenceStatus);
  return useQuery({ queryKey: ["model-status"], queryFn: () => getStatus(), staleTime: 30_000, refetchOnWindowFocus: true });
}

function StatusPill() {
  const { data, isPending } = useModelStatus();
  const connected = data?.connected;
  return <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground">
    <span className={`size-2 rounded-full ${connected ? "bg-primary dot-pulse" : "bg-muted-foreground/50"}`} />
    {isPending ? "Checking model…" : connected ? "AI model connected" : "AI model not connected"}
  </span>;
}

async function renderDetections(src: string, result: Prediction): Promise<string> {
  const img = new Image(); img.src = src; await img.decode();
  const canvas = document.createElement("canvas"); canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
  const ctx = canvas.getContext("2d")!; ctx.drawImage(img, 0, 0);
  const sx = img.naturalWidth / result.image_dimensions.width, sy = img.naturalHeight / result.image_dimensions.height;
  const accent = getComputedStyle(document.documentElement).getPropertyValue("--primary").trim() || "teal";
  const line = Math.max(2, Math.round(img.naturalWidth / 300)); const font = Math.max(14, Math.round(img.naturalWidth / 45));
  ctx.lineWidth = line; ctx.font = `600 ${font}px sans-serif`; ctx.textBaseline = "top";
  result.detections.forEach((d, i) => {
    const [x1, y1, x2, y2] = d.bbox; const x = x1 * sx, y = y1 * sy;
    ctx.strokeStyle = accent; ctx.strokeRect(x, y, (x2 - x1) * sx, (y2 - y1) * sy);
    const label = `${i + 1}. ${d.class_name} ${Math.round(d.confidence * 100)}%`; const w = ctx.measureText(label).width + 12;
    ctx.fillStyle = accent; ctx.fillRect(x, Math.max(0, y - font - 8), w, font + 8);
    ctx.fillStyle = "white"; ctx.fillText(label, x + 6, Math.max(0, y - font - 8) + 4);
  });
  return canvas.toDataURL("image/png");
}

function summary(result: Prediction) {
  if (!result.detection_count) return "The model did not detect a target region in this image at the selected confidence threshold. This does not mean the image is normal or healthy.";
  const classes = [...new Set(result.detections.map(d => d.class_name))];
  const top = Math.max(...result.detections.map(d => d.confidence));
  return `The model detected ${result.detection_count} region${result.detection_count > 1 ? "s" : ""} (${classes.join(", ")}), with a highest confidence of ${Math.round(top * 100)}%. These are model outputs only and require review by a qualified professional.`;
}

export function XrayAssistant() {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [confidence, setConfidence] = useState(0.25);
  const [result, setResult] = useState<Prediction | null>(null);
  const [annotated, setAnnotated] = useState<string | null>(null);
  const status = useModelStatus();
  const analyzeFn = useServerFn(analyzeXray);
  const connected = Boolean(status.data?.connected);

  useEffect(() => { if (!file) { setPreview(null); return; } const url = URL.createObjectURL(file); setPreview(url); return () => URL.revokeObjectURL(url); }, [file]);
  const select = (f?: File) => { if (!f) return; try { validateImage(f); setFile(f); setResult(null); setAnnotated(null); analyze.reset(); } catch (e) { toast.error(e instanceof Error ? e.message : "Invalid image."); } };
  const clear = () => { setFile(null); setResult(null); setAnnotated(null); analyze.reset(); if (input.current) input.current.value = ""; };

  const analyze = useMutation({
    mutationFn: async () => { const body = new FormData(); body.append("file", file!); body.append("confidence", String(confidence)); return analyzeFn({ data: body }); },
    onSuccess: async outcome => { if (outcome.status === "completed" && preview) { setResult(outcome.result); setAnnotated(await renderDetections(preview, outcome.result)); } },
  });
  const failure = analyze.data && analyze.data.status !== "completed" ? analyze.data.message : analyze.error ? "The analysis could not be completed. Please try again." : null;

  const downloadImage = () => { if (!annotated) return; const a = document.createElement("a"); a.href = annotated; a.download = `${file?.name.replace(/\.[^.]+$/, "") ?? "xray"}-detections.png`; a.click(); };
  const downloadPdf = async () => {
    if (!result || !annotated) return;
    const { jsPDF } = await import("jspdf"); const pdf = new jsPDF({ unit: "mm", format: "a4" });
    pdf.setFontSize(18); pdf.text("Thorax — Chest X-ray Analysis Report", 15, 20);
    pdf.setFontSize(10); pdf.text(`File: ${file?.name ?? ""}`, 15, 28); pdf.text(`Date: ${new Date().toLocaleString("en-US")}`, 15, 33); pdf.text(`Model: ${result.model_name} · ${Math.round(result.inference_duration_ms)} ms · threshold ${Math.round(confidence * 100)}%`, 15, 38);
    const ratio = result.image_dimensions.height / result.image_dimensions.width; const w = Math.min(120, 110 / ratio);
    pdf.addImage(annotated, "PNG", 15, 44, w, w * ratio);
    let y = 44 + w * ratio + 8;
    pdf.setFontSize(12); pdf.text("Summary", 15, y); pdf.setFontSize(10); const lines = pdf.splitTextToSize(summary(result), 180); pdf.text(lines, 15, y + 6); y += 8 + lines.length * 5;
    result.detections.forEach((d, i) => { if (y > 280) { pdf.addPage(); y = 20; } pdf.text(`${i + 1}. ${d.class_name} — ${Math.round(d.confidence * 100)}% — box [${d.bbox.map(n => Math.round(n)).join(", ")}]`, 15, y); y += 6; });
    pdf.setFontSize(8); pdf.text("Generated from model output only. Not a medical diagnosis.", 15, 290);
    pdf.save(`${file?.name.replace(/\.[^.]+$/, "") ?? "xray"}-report.pdf`);
  };

  return <div className="min-h-screen bg-background">
    <header className="border-b border-border bg-card/80 backdrop-blur-sm sticky top-0 z-10">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3">
        <div className="flex min-w-0 items-center gap-3"><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground"><Activity className="size-5" strokeWidth={2.5} /></span><div className="min-w-0"><div className="font-[family-name:var(--font-heading)] text-lg font-extrabold leading-none">Thorax</div><div className="truncate text-xs text-muted-foreground">AI-powered Chest X-ray Analysis</div></div></div>
        <StatusPill />
      </div>
    </header>
    <main className="mx-auto max-w-6xl px-5 py-10 sm:py-14">
      <div className="mx-auto max-w-2xl text-center animate-in fade-in slide-in-from-bottom-2 duration-500">
        <h1 className="font-[family-name:var(--font-heading)] text-3xl font-extrabold tracking-tight sm:text-4xl">Analyze your Chest X-ray</h1>
        <p className="mt-3 text-base text-muted-foreground">Upload a chest X-ray to detect and localize suspicious regions using artificial intelligence.</p>
      </div>

      <section className="mt-10 grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="rounded-2xl border border-border bg-card p-3 shadow-sm">
          <input ref={input} type="file" accept="image/png,image/jpeg" aria-label="Upload chest X-ray" className="sr-only" onChange={e => select(e.target.files?.[0])} />
          <div onDragOver={e => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={e => { e.preventDefault(); setDragging(false); select(e.dataTransfer.files[0]); }}
            className={`relative flex min-h-[420px] items-center justify-center overflow-hidden rounded-xl border-2 border-dashed transition-colors ${dragging ? "border-primary bg-accent" : preview ? "border-transparent bg-foreground" : "border-border bg-muted/50"}`}>
            {preview ? <>
              <img src={preview} alt="Selected chest X-ray" className="max-h-[560px] w-full object-contain animate-in fade-in duration-300" />
              <div className="absolute inset-x-3 bottom-3 flex items-center justify-between gap-2 rounded-lg bg-card/95 px-3 py-2 text-sm">
                <span className="flex min-w-0 items-center gap-2"><FileImage className="size-4 shrink-0 text-primary" /><span className="truncate">{file?.name}</span></span>
                <span className="flex shrink-0 gap-1"><Button size="sm" variant="ghost" onClick={() => input.current?.click()} disabled={analyze.isPending}><RefreshCw /> Replace</Button><Button size="sm" variant="ghost" aria-label="Remove image" onClick={clear} disabled={analyze.isPending}><X /></Button></span>
              </div>
            </> : <div className="px-6 text-center">
              <span className="mx-auto grid size-14 place-items-center rounded-full bg-accent text-primary"><Upload className="size-6" /></span>
              <p className="mt-4 font-[family-name:var(--font-heading)] text-lg font-bold">Drop your chest X-ray here</p>
              <p className="mt-1 text-sm text-muted-foreground">PNG or JPG · up to 10 MB</p>
              <Button className="mt-5" onClick={() => input.current?.click()}>Browse files</Button>
            </div>}
          </div>
        </div>

        <aside className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 shadow-sm">
          <div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-lg bg-accent text-primary"><ScanLine className="size-5" /></span><div><div className="font-semibold">YOLOv8</div><div className="text-xs text-muted-foreground">{status.data?.model ?? "Chest X-ray detection model"}</div></div></div>
          <div>
            <div className="flex justify-between text-sm"><label htmlFor="confidence" className="font-medium">Confidence threshold</label><span className="tabular-nums text-muted-foreground">{Math.round(confidence * 100)}%</span></div>
            <input id="confidence" type="range" min="5" max="95" step="5" value={Math.round(confidence * 100)} onChange={e => setConfidence(Number(e.target.value) / 100)} className="mt-3 w-full accent-primary" />
          </div>
          {!connected && !status.isPending && <div className="rounded-lg border border-border bg-muted p-3 text-sm"><div className="flex items-center gap-2 font-semibold"><CircleAlert className="size-4 text-muted-foreground" /> AI model not connected</div><p className="mt-1 text-muted-foreground">You can upload and preview an image. Analysis becomes available once the YOLOv8 inference service is connected.</p></div>}
          {failure && <p role="status" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{failure}</p>}
          <Button size="lg" className="mt-auto w-full" disabled={!file || !connected || analyze.isPending} onClick={() => analyze.mutate()}>{analyze.isPending ? <LoaderCircle className="animate-spin" /> : <Sparkles />} {analyze.isPending ? "Analyzing…" : "Analyze X-ray"}</Button>
          <p className="text-center text-xs text-muted-foreground">Images are sent only to the model and are not stored. Not a medical diagnosis.</p>
        </aside>
      </section>

      {result && preview && <section className="mt-10 animate-in fade-in slide-in-from-bottom-3 duration-500">
        <div className="flex flex-wrap items-end justify-between gap-3"><h2 className="font-[family-name:var(--font-heading)] text-2xl font-extrabold">Analysis results</h2><div className="flex gap-2"><Button variant="outline" onClick={downloadImage} disabled={!annotated}><Download /> Result image</Button><Button variant="outline" onClick={() => void downloadPdf()} disabled={!annotated}><FileText /> PDF report</Button></div></div>
        <div className="mt-5 grid gap-6 md:grid-cols-2">
          <figure className="rounded-2xl border border-border bg-card p-3"><figcaption className="mb-2 text-sm font-medium">Analyzed X-ray</figcaption><div className="rounded-lg bg-foreground"><img src={preview} alt="Original chest X-ray" className="mx-auto max-h-[460px] object-contain" /></div></figure>
          <figure className="rounded-2xl border border-border bg-card p-3"><figcaption className="mb-2 text-sm font-medium">Detection visualization</figcaption><div className="rounded-lg bg-foreground">{annotated ? <img src={annotated} alt="Chest X-ray with detected regions outlined" className="mx-auto max-h-[460px] object-contain" /> : <LoaderCircle className="m-8 animate-spin text-primary-foreground" />}</div></figure>
        </div>
        <div className="mt-6 grid gap-6 md:grid-cols-[minmax(0,1fr)_300px]">
          <div className="rounded-2xl border border-border bg-card p-5">
            <h3 className="font-semibold">Detection details</h3>
            {result.detection_count ? <div className="mt-3 overflow-x-auto"><table className="w-full text-sm"><thead className="text-left text-xs text-muted-foreground"><tr><th className="py-2">#</th><th>Class</th><th>Confidence</th><th>Bounding box (x1, y1, x2, y2)</th></tr></thead><tbody>{result.detections.map((d, i) => <tr key={i} className="border-t border-border"><td className="py-2">{i + 1}</td><td className="font-medium">{d.class_name}</td><td className="tabular-nums">{(d.confidence * 100).toFixed(1)}%</td><td className="tabular-nums text-muted-foreground">{d.bbox.map(n => Math.round(n)).join(", ")}</td></tr>)}</tbody></table></div>
              : <p className="mt-3 rounded-lg bg-muted p-3 text-sm">No target region was detected by the model. This is not proof that the image is healthy.</p>}
            <h3 className="mt-6 font-semibold">Analysis summary</h3><p className="mt-2 text-sm text-muted-foreground">{summary(result)}</p>
          </div>
          <div className="rounded-2xl border border-border bg-card p-5 text-sm"><h3 className="font-semibold">Model information</h3><dl className="mt-3 space-y-2">{[["Model", result.model_name], ["Status", connected ? "Connected" : "Not connected"], ["Inference time", `${Math.round(result.inference_duration_ms)} ms`], ["Image size", `${result.image_dimensions.width} × ${result.image_dimensions.height}`], ["Threshold", `${Math.round(confidence * 100)}%`]].map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="text-muted-foreground">{k}</dt><dd className="font-medium">{v}</dd></div>)}</dl></div>
        </div>
      </section>}
    </main>
  </div>;
}
