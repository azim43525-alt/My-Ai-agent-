import React, {useEffect, useRef, useState} from 'react';
import {
  CalendarPlus,
  Download,
  Film,
  Pause,
  Play,
  Sparkles,
  Upload,
} from 'lucide-react';
import {ShortsDraft} from '../types/agent';
import {safeReadJsonResponse} from '../utils/audioAndDevice';

interface ShortsStudioProps {
  draft: ShortsDraft;
  onUpdateDraft: (next: ShortsDraft) => void;
  onSendToScheduler: (
    draft: ShortsDraft,
    videoSourceNote: string,
    videoBlob?: Blob
  ) => void;
}

export const ShortsStudio: React.FC<ShortsStudioProps> = ({
  draft,
  onUpdateDraft,
  onSendToScheduler,
}) => {
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoFileName, setVideoFileName] = useState<string>('Sample Vertical Demo Clip');
  const [videoDuration, setVideoDuration] = useState<number>(30);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [isGeneratingAI, setIsGeneratingAI] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportMessage, setExportMessage] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const importedFileRef = useRef<File | null>(null);
  const exportedBlobRef = useRef<Blob | null>(null);

  useEffect(() => {
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
    };
  }, [videoUrl]);

  const handleVideoUpload = (file: File) => {
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    importedFileRef.current = file;
    exportedBlobRef.current = null;
    const nextUrl = URL.createObjectURL(file);
    setVideoUrl(nextUrl);
    setVideoFileName(file.name);
    onUpdateDraft({
      ...draft,
      videoTitle: draft.videoTitle || file.name.replace(/\.[^/.]+$/, ''),
    });
  };

  // Real-time 9:16 Canvas Compositor (renders uploaded video or demo reel with hook & captions)
  useEffect(() => {
    let rafId = 0;
    let demoPhase = 0;

    const drawFrame = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const W = canvas.width;
      const H = canvas.height;
      ctx.clearRect(0, 0, W, H);

      // Apply color grade filter
      if (draft.colorPreset === 'contrast') {
        ctx.filter = 'contrast(1.16) saturate(1.14)';
      } else if (draft.colorPreset === 'warm') {
        ctx.filter = 'sepia(0.14) saturate(1.18) brightness(1.03)';
      } else {
        ctx.filter = 'none';
      }

      const vid = videoRef.current;
      if (videoUrl && vid && vid.readyState >= 2) {
        if (vid.currentTime < draft.trimStartSec || vid.currentTime >= draft.trimEndSec) {
          vid.currentTime = draft.trimStartSec;
        }
        const vw = vid.videoWidth || 16;
        const vh = vid.videoHeight || 9;
        const videoRatio = vw / vh;
        const targetRatio = W / H;

        ctx.fillStyle = '#090d16';
        ctx.fillRect(0, 0, W, H);

        let drawW = W;
        let drawH = H;
        let offsetX = 0;
        let offsetY = 0;

        if (draft.zoomFill) {
          if (videoRatio > targetRatio) {
            drawH = H;
            drawW = H * videoRatio;
            offsetX = (W - drawW) / 2;
          } else {
            drawW = W;
            drawH = W / videoRatio;
            offsetY = (H - drawH) / 2;
          }
        } else {
          if (videoRatio > targetRatio) {
            drawW = W;
            drawH = W / videoRatio;
            offsetY = (H - drawH) / 2;
          } else {
            drawH = H;
            drawW = H * videoRatio;
            offsetX = (W - drawW) / 2;
          }
        }
        ctx.drawImage(vid, offsetX, offsetY, drawW, drawH);
      } else {
        // Built-in dynamic studio preview backdrop when no video is uploaded yet
        if (isPlaying) demoPhase += 0.02;
        const grad = ctx.createLinearGradient(0, 0, W, H);
        grad.addColorStop(0, '#0f172a');
        grad.addColorStop(0.55, '#1e293b');
        grad.addColorStop(1, '#172554');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, H);

        // Clean geometric motion ring
        ctx.strokeStyle = 'rgba(96, 165, 250, 0.35)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(W / 2, H / 2 - 20, 74 + Math.sin(demoPhase) * 8, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = '#cbd5e1';
        ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('9:16 SHORTS CANVAS', W / 2, H / 2 - 14);
        ctx.fillStyle = '#94a3b8';
        ctx.font = '400 12px "Plus Jakarta Sans", sans-serif';
        ctx.fillText('Import a video to trim & export', W / 2, H / 2 + 10);
      }

      ctx.filter = 'none';

      // Top & bottom contrast scrims
      const topGrad = ctx.createLinearGradient(0, 0, 0, 150);
      topGrad.addColorStop(0, 'rgba(0,0,0,0.72)');
      topGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = topGrad;
      ctx.fillRect(0, 0, W, 150);

      const botGrad = ctx.createLinearGradient(0, H - 180, 0, H);
      botGrad.addColorStop(0, 'rgba(0,0,0,0)');
      botGrad.addColorStop(1, 'rgba(0,0,0,0.82)');
      ctx.fillStyle = botGrad;
      ctx.fillRect(0, H - 180, W, 180);

      // Opening Hook Overlay
      if (draft.hookText.trim()) {
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 18px "Plus Jakarta Sans", "Noto Sans Bengali", sans-serif';
        ctx.textAlign = 'center';
        wrapCanvasText(ctx, draft.hookText.trim(), W / 2, 64, W - 48, 24);
      }

      // Bottom Caption Overlay
      if (draft.captionOverlay.trim()) {
        ctx.fillStyle = '#facc15';
        ctx.font = '700 15px "Plus Jakarta Sans", "Noto Sans Bengali", sans-serif';
        ctx.textAlign = 'center';
        wrapCanvasText(ctx, draft.captionOverlay.trim(), W / 2, H - 94, W - 48, 21);
      }

      rafId = requestAnimationFrame(drawFrame);
    };

    rafId = requestAnimationFrame(drawFrame);
    return () => cancelAnimationFrame(rafId);
  }, [draft, isPlaying, videoUrl]);

  const togglePlay = () => {
    const vid = videoRef.current;
    if (videoUrl && vid) {
      if (vid.paused) {
        vid.play().catch(() => {});
        setIsPlaying(true);
      } else {
        vid.pause();
        setIsPlaying(false);
      }
    } else {
      setIsPlaying((p) => !p);
    }
  };

  const handleGenerateAIPackage = async () => {
    setIsGeneratingAI(true);
    setExportMessage(null);
    try {
      const res = await fetch('/api/shorts/ai-hook', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          topic: draft.videoTitle || videoFileName,
          platform: draft.targetPlatform,
          language: 'Bengali and English',
        }),
      });
      const data = await safeReadJsonResponse<{
        title?: string;
        hookText?: string;
        captionOverlay?: string;
        description?: string;
        hashtags?: string[];
        error?: string;
      }>(res);
      if (!res.ok) throw new Error(data.error || 'Failed to generate AI hook');
      onUpdateDraft({
        ...draft,
        videoTitle: data.title || draft.videoTitle,
        hookText: data.hookText || draft.hookText,
        captionOverlay: data.captionOverlay || draft.captionOverlay,
        description: data.description || draft.description,
        hashtags: Array.isArray(data.hashtags) ? data.hashtags : draft.hashtags,
      });
    } catch (err) {
      setExportMessage(err instanceof Error ? err.message : 'AI generation failed.');
    } finally {
      setIsGeneratingAI(false);
    }
  };

  const handleExportWebM = async () => {
    const canvas = canvasRef.current;
    if (!canvas || typeof MediaRecorder === 'undefined') {
      setExportMessage('MediaRecorder export is not supported on this browser.');
      return;
    }
    setIsExporting(true);
    setExportMessage('Rendering 9:16 clip...');
    try {
      const vid = videoRef.current;
      if (videoUrl && vid) {
        vid.currentTime = draft.trimStartSec;
        await vid.play().catch(() => {});
        setIsPlaying(true);
      }

      const stream = canvas.captureStream(30);
      const chunks: BlobPart[] = [];
      const preferredTypes = [
        'video/webm;codecs=vp9',
        'video/webm;codecs=vp8',
        'video/webm',
        'video/mp4',
      ];
      const supportedType = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t));
      const recorder = supportedType
        ? new MediaRecorder(stream, {mimeType: supportedType})
        : new MediaRecorder(stream);

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      const renderMs = Math.min(
        Math.max((draft.trimEndSec - draft.trimStartSec) * 1000, 3000),
        10000
      );

      await new Promise<void>((resolve) => {
        recorder.onstop = () => resolve();
        recorder.start();
        window.setTimeout(() => {
          if (recorder.state !== 'inactive') recorder.stop();
        }, renderMs);
      });

      const blob = new Blob(chunks, {type: supportedType || 'video/webm'});
      exportedBlobRef.current = blob;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(draft.videoTitle || 'shorts-edit').replace(/\s+/g, '-').toLowerCase()}.webm`;
      a.click();
      URL.revokeObjectURL(url);
      setExportMessage('9:16 WebM clip downloaded and ready for YouTube upload.');
    } catch (err) {
      setExportMessage(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
      {/* 9:16 Vertical Canvas Preview */}
      <section className="flex flex-col items-center rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
        <div className="flex w-full items-center justify-between pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Shorts 9:16 Preview
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[220px]">
              {videoFileName}
            </p>
          </div>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5" />
            Import Video
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="video/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleVideoUpload(f);
              e.target.value = '';
            }}
          />
        </div>

        <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-950 dark:border-slate-700">
          <canvas
            ref={canvasRef}
            width={360}
            height={640}
            className="h-[440px] w-[247px] sm:h-[500px] sm:w-[281px]"
          />
          {videoUrl && (
            <video
              ref={videoRef}
              src={videoUrl}
              playsInline
              loop
              muted
              autoPlay
              onLoadedMetadata={(e) => {
                const dur = Math.round(e.currentTarget.duration || 30);
                setVideoDuration(dur);
                onUpdateDraft({
                  ...draft,
                  trimStartSec: 0,
                  trimEndSec: Math.min(dur, 59),
                });
              }}
              className="hidden"
            />
          )}
        </div>

        <div className="mt-4 flex w-full items-center justify-center gap-3">
          <button
            type="button"
            onClick={togglePlay}
            className="flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            {isPlaying ? 'Pause' : 'Play'}
          </button>

          <button
            type="button"
            onClick={() => onUpdateDraft({...draft, zoomFill: !draft.zoomFill})}
            className="min-h-[44px] rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Crop: {draft.zoomFill ? 'Fill 9:16' : 'Fit Frame'}
          </button>
        </div>
      </section>

      {/* Editing & AI Automation Controls */}
      <section className="flex flex-col gap-5 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Shorts & Reels Studio
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Trim, burn hooks and captions, export 9:16 WebM, and push straight to your upload queue.
            </p>
          </div>
          <button
            type="button"
            onClick={handleGenerateAIPackage}
            disabled={isGeneratingAI}
            className="flex min-h-[44px] items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white whitespace-nowrap"
          >
            <Sparkles className="h-4 w-4" />
            {isGeneratingAI ? 'Generating...' : 'AI Hook & Captions'}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Video Title / Topic
            </label>
            <input
              type="text"
              value={draft.videoTitle}
              onChange={(e) => onUpdateDraft({...draft, videoTitle: e.target.value})}
              placeholder="e.g. আমার নতুন ভ্লগ শর্টস"
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Target Format
            </label>
            <select
              value={draft.targetPlatform}
              onChange={(e) =>
                onUpdateDraft({
                  ...draft,
                  targetPlatform: e.target.value as ShortsDraft['targetPlatform'],
                })
              }
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              <option value="YouTube Shorts">YouTube Shorts</option>
              <option value="Facebook Reels">Facebook Reels</option>
            </select>
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
            Top Opening Hook Overlay
          </label>
          <input
            type="text"
            value={draft.hookText}
            onChange={(e) => onUpdateDraft({...draft, hookText: e.target.value})}
            placeholder="e.g. এই ৩টি AI ট্রিকস জানলে সময় বাঁচবে!"
            className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
            Bottom Subtitle / Caption Bar
          </label>
          <input
            type="text"
            value={draft.captionOverlay}
            onChange={(e) => onUpdateDraft({...draft, captionOverlay: e.target.value})}
            placeholder="e.g. শেষ পর্যন্ত দেখুন, চমকে যাবেন"
            className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>

        {/* Trim & Color Controls */}
        <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-3 dark:border-slate-800">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Start (<span className="font-mono-tabular">{draft.trimStartSec}s</span>)
            </label>
            <input
              type="range"
              min={0}
              max={Math.max(videoDuration - 2, 1)}
              value={draft.trimStartSec}
              onChange={(e) => {
                const start = Number(e.target.value);
                onUpdateDraft({
                  ...draft,
                  trimStartSec: start,
                  trimEndSec: Math.max(start + 2, draft.trimEndSec),
                });
              }}
              className="w-full accent-blue-600"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              End (<span className="font-mono-tabular">{draft.trimEndSec}s</span>)
            </label>
            <input
              type="range"
              min={2}
              max={Math.min(videoDuration, 59)}
              value={draft.trimEndSec}
              onChange={(e) => {
                const end = Number(e.target.value);
                onUpdateDraft({
                  ...draft,
                  trimEndSec: Math.max(end, draft.trimStartSec + 2),
                });
              }}
              className="w-full accent-blue-600"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Color Look
            </label>
            <select
              value={draft.colorPreset}
              onChange={(e) =>
                onUpdateDraft({
                  ...draft,
                  colorPreset: e.target.value as ShortsDraft['colorPreset'],
                })
              }
              className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              <option value="natural">Natural</option>
              <option value="contrast">Crisp Contrast</option>
              <option value="warm">Warm Cinema</option>
            </select>
          </div>
        </div>

        {exportMessage && (
          <p className="text-xs font-medium text-blue-600 dark:text-blue-400">{exportMessage}</p>
        )}

        <div className="mt-2 flex flex-wrap items-center gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
          <button
            type="button"
            onClick={handleExportWebM}
            disabled={isExporting}
            className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            {isExporting ? 'Exporting...' : 'Export 9:16 Clip'}
          </button>

          <button
            type="button"
            onClick={() =>
              onSendToScheduler(
                draft,
                videoFileName,
                exportedBlobRef.current || importedFileRef.current || undefined
              )
            }
            className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-500 whitespace-nowrap"
          >
            <CalendarPlus className="h-4 w-4" />
            Send to Upload Scheduler
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <Film className="h-3.5 w-3.5 shrink-0" />
          <span>
            Supports local video files on-device; native CapCut app automation requires an Android Accessibility bridge.
          </span>
        </div>
      </section>
    </div>
  );
};

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
) {
  const words = text.split(' ');
  let line = '';
  let currentY = y;
  for (let n = 0; n < words.length; n++) {
    const testLine = line + words[n] + ' ';
    const metrics = ctx.measureText(testLine);
    if (metrics.width > maxWidth && n > 0) {
      ctx.fillText(line.trim(), x, currentY);
      line = words[n] + ' ';
      currentY += lineHeight;
    } else {
      line = testLine;
    }
  }
  ctx.fillText(line.trim(), x, currentY);
}
