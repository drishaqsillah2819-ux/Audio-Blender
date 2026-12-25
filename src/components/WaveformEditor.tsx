import { useEffect, useRef, useState } from 'react';
import { ZoomIn, ZoomOut } from 'lucide-react';
import type { AudioClip, TrackKind } from '../types';
import { formatTimestamp } from '../utils/audioLogic';

interface WaveformEditorProps {
  track: TrackKind;
  title: string;
  peaks: number[];
  durationSec: number;
  clips: AudioClip[];
  selectedClipId: string | null;
  activeClipId: string | null;
  onSelectClip: (clipId: string) => void;
  onTrimStart: () => void;
  onTrimChange: (clipId: string, startSec: number, endSec: number) => void;
  onPlayClip: (clip: AudioClip) => void;
}

type DragMode = 'start' | 'end';

interface DragState {
  clipId: string;
  mode: DragMode;
  initialStart: number;
  initialEnd: number;
}

const HANDLE_HIT_PX = 14;
const MIN_CLIP_SEC = 0.08;

export function WaveformEditor({
  track,
  title,
  peaks,
  durationSec,
  clips,
  selectedClipId,
  activeClipId,
  onSelectClip,
  onTrimStart,
  onTrimChange,
  onPlayClip,
}: WaveformEditorProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [zoom, setZoom] = useState(1);
  const [containerWidth, setContainerWidth] = useState(600);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [hoverInfo, setHoverInfo] = useState<string | null>(null);

  const primaryColor = track === 'original' ? '#0f766e' : '#b45309';
  const fillColor = track === 'original' ? 'rgba(15, 118, 110, 0.14)' : 'rgba(180, 83, 9, 0.14)';
  const selectedFill = track === 'original' ? 'rgba(15, 118, 110, 0.28)' : 'rgba(180, 83, 9, 0.26)';
  const canvasWidth = Math.max(containerWidth, Math.round(containerWidth * zoom));
  const canvasHeight = 132;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      if (el.clientWidth > 0) setContainerWidth(el.clientWidth);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.floor(canvasWidth * dpr));
    canvas.height = Math.floor(canvasHeight * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Background
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);

    // Center baseline
    const midY = canvasHeight / 2;
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(canvasWidth, midY);
    ctx.stroke();

    // Subtle time grid ticks
    const tickInterval = durationSec > 120 ? 15 : durationSec > 40 ? 5 : durationSec > 10 ? 2 : 1;
    ctx.fillStyle = '#64748b';
    ctx.font = '10px "JetBrains Mono", monospace';
    for (let t = tickInterval; t < durationSec; t += tickInterval) {
      const x = (t / Math.max(0.01, durationSec)) * canvasWidth;
      ctx.strokeStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvasHeight);
      ctx.stroke();
      ctx.fillText(formatTimestamp(t, false), x + 4, 12);
    }

    // Clip regions
    clips.forEach((clip, idx) => {
      const x1 = (clip.startSec / Math.max(0.01, durationSec)) * canvasWidth;
      const x2 = (clip.endSec / Math.max(0.01, durationSec)) * canvasWidth;
      const w = Math.max(2, x2 - x1);
      const isSelected = clip.id === selectedClipId || clip.id === activeClipId;

      ctx.fillStyle = isSelected ? selectedFill : fillColor;
      ctx.fillRect(x1, 18, w, canvasHeight - 24);

      // Region label
      if (w >= 18) {
        ctx.fillStyle = primaryColor;
        ctx.font = '600 11px "JetBrains Mono", monospace';
        ctx.fillText(String(idx + 1), x1 + 6, 32);
      }

      // Start & end draggable boundary bars
      ctx.fillStyle = primaryColor;
      ctx.fillRect(x1 - 1.5, 18, 3, canvasHeight - 24);
      ctx.fillRect(x2 - 1.5, 18, 3, canvasHeight - 24);

      // Handle tabs at top/bottom for clear drag affordance
      ctx.fillRect(x1 - 4, 16, 8, 8);
      ctx.fillRect(x2 - 4, canvasHeight - 12, 8, 8);
    });

    // Waveform bars
    const barCount = peaks.length;
    if (barCount > 0) {
      const step = canvasWidth / barCount;
      const barW = Math.max(1, step * 0.7);
      const maxAmp = (canvasHeight - 40) / 2;

      for (let i = 0; i < barCount; i++) {
        const x = i * step;
        const t = (i / barCount) * durationSec;
        const insideClip = clips.some((c) => t >= c.startSec && t <= c.endSec);
        ctx.fillStyle = insideClip ? primaryColor : '#94a3b8';
        ctx.globalAlpha = insideClip ? 0.85 : 0.4;
        const h = Math.max(2, peaks[i] * maxAmp * 2);
        ctx.fillRect(x, midY - h / 2, barW, h);
      }
      ctx.globalAlpha = 1;
    }
  }, [peaks, durationSec, clips, selectedClipId, activeClipId, canvasWidth, primaryColor, fillColor, selectedFill]);

  const clientXToTime = (clientX: number): number => {
    const canvas = canvasRef.current;
    if (!canvas) return 0;
    const rect = canvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, clientX - rect.left));
    return (x / Math.max(1, rect.width)) * durationSec;
  };

  const hitTestHandle = (clientX: number): { clip: AudioClip; mode: DragMode } | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    let best: { clip: AudioClip; mode: DragMode; dist: number } | null = null;

    for (const clip of clips) {
      const startX = (clip.startSec / Math.max(0.01, durationSec)) * rect.width;
      const endX = (clip.endSec / Math.max(0.01, durationSec)) * rect.width;
      const dStart = Math.abs(x - startX);
      const dEnd = Math.abs(x - endX);
      if (dStart <= HANDLE_HIT_PX && (!best || dStart < best.dist)) {
        best = { clip, mode: 'start', dist: dStart };
      }
      if (dEnd <= HANDLE_HIT_PX && (!best || dEnd < best.dist)) {
        best = { clip, mode: 'end', dist: dEnd };
      }
    }
    return best ? { clip: best.clip, mode: best.mode } : null;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const handle = hitTestHandle(e.clientX);
    if (handle) {
      e.currentTarget.setPointerCapture(e.pointerId);
      onTrimStart();
      onSelectClip(handle.clip.id);
      setDragState({
        clipId: handle.clip.id,
        mode: handle.mode,
        initialStart: handle.clip.startSec,
        initialEnd: handle.clip.endSec,
      });
      return;
    }

    const t = clientXToTime(e.clientX);
    const clickedClip = clips.find((c) => t >= c.startSec && t <= c.endSec);
    if (clickedClip) {
      onSelectClip(clickedClip.id);
      onPlayClip(clickedClip);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragState) {
      const t = clientXToTime(e.clientX);
      if (dragState.mode === 'start') {
        const nextStart = Math.max(0, Math.min(dragState.initialEnd - MIN_CLIP_SEC, t));
        onTrimChange(dragState.clipId, Number(nextStart.toFixed(3)), dragState.initialEnd);
        setHoverInfo(`Start: ${formatTimestamp(nextStart)}`);
      } else {
        const nextEnd = Math.min(durationSec, Math.max(dragState.initialStart + MIN_CLIP_SEC, t));
        onTrimChange(dragState.clipId, dragState.initialStart, Number(nextEnd.toFixed(3)));
        setHoverInfo(`End: ${formatTimestamp(nextEnd)}`);
      }
      return;
    }

    const handle = hitTestHandle(e.clientX);
    if (canvasRef.current) {
      canvasRef.current.style.cursor = handle ? 'ew-resize' : 'pointer';
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragState) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if not captured
      }
      setDragState(null);
      setHoverInfo(null);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-slate-900 truncate">{title}</h3>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            {clips.length} {clips.length === 1 ? 'clip' : 'clips'} · {formatTimestamp(durationSec)}
            {hoverInfo ? ` · ${hoverInfo}` : ' · Drag edge handles to trim'}
          </p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            aria-label={`Zoom out ${title} waveform`}
            disabled={zoom <= 1}
            onClick={() => setZoom((z) => Math.max(1, z - 1))}
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            <ZoomOut className="w-4 h-4" aria-hidden="true" />
          </button>
          <span className="text-xs font-mono tabular-nums text-slate-600 px-1.5">{zoom}x</span>
          <button
            type="button"
            aria-label={`Zoom in ${title} waveform`}
            disabled={zoom >= 4}
            onClick={() => setZoom((z) => Math.min(4, z + 1))}
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            <ZoomIn className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div ref={containerRef} className="w-full overflow-x-auto rounded-lg border border-slate-200 bg-slate-50">
        <canvas
          ref={canvasRef}
          data-testid={`waveform-${track}`}
          style={{ width: `${canvasWidth}px`, height: `${canvasHeight}px`, touchAction: 'none' }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="block"
        />
      </div>
    </div>
  );
}
