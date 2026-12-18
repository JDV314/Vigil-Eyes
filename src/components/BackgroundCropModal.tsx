import { Crop, RotateCw, ZoomIn, ZoomOut, X } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent,
} from 'react';

interface BackgroundCropModalProps {
  imageSrc: string;
  fileName: string;
  onCancel: () => void;
  onApply: (croppedDataUrl: string) => void;
}

type AspectId = '16:9' | '16:10' | '4:3' | '1:1';

const ASPECT_RATIOS: { id: AspectId; label: string; ratio: number }[] = [
  { id: '16:9', label: '16:9 Wide', ratio: 16 / 9 },
  { id: '16:10', label: '16:10', ratio: 16 / 10 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '1:1', label: '1:1', ratio: 1 },
];

export function BackgroundCropModal({
  imageSrc,
  fileName,
  onCancel,
  onApply,
}: BackgroundCropModalProps) {
  const [aspectId, setAspectId] = useState<AspectId>('16:9');
  const [zoom, setZoom] = useState<number>(1);
  const [rotation, setRotation] = useState<number>(0);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [loadedImg, setLoadedImg] = useState<HTMLImageElement | null>(null);
  const [loadError, setLoadError] = useState<string>('');
  const [frameSize, setFrameSize] = useState<{ w: number; h: number }>({
    w: 560,
    h: 315,
  });

  const frameRef = useRef<HTMLDivElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragStateRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origOffsetX: number;
    origOffsetY: number;
  }>({
    active: false,
    startX: 0,
    startY: 0,
    origOffsetX: 0,
    origOffsetY: 0,
  });

  const aspectRatio =
    ASPECT_RATIOS.find((a) => a.id === aspectId)?.ratio || 16 / 9;

  useEffect(() => {
    setLoadError('');
    setLoadedImg(null);
    const img = new Image();
    img.onload = () => {
      setLoadedImg(img);
      setZoom(1);
      setRotation(0);
      setOffset({ x: 0, y: 0 });
    };
    img.onerror = () => {
      setLoadError('Unable to decode the selected image file.');
    };
    img.src = imageSrc;
  }, [imageSrc]);

  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setFrameSize({ w: rect.width, h: rect.height });
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [aspectId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  const getGeometry = useCallback(
    (img: HTMLImageElement, curZoom: number, curRot: number) => {
      const rotated = curRot % 180 !== 0;
      const srcW = rotated ? img.naturalHeight : img.naturalWidth;
      const srcH = rotated ? img.naturalWidth : img.naturalHeight;
      const baseScale = Math.max(frameSize.w / srcW, frameSize.h / srcH);
      const scale = baseScale * curZoom;
      const maxOffX = Math.max(0, (srcW * scale - frameSize.w) / 2);
      const maxOffY = Math.max(0, (srcH * scale - frameSize.h) / 2);
      return { scale, maxOffX, maxOffY };
    },
    [frameSize.w, frameSize.h]
  );

  const clampOffset = useCallback(
    (
      nextX: number,
      nextY: number,
      img: HTMLImageElement | null,
      curZoom: number,
      curRot: number
    ) => {
      if (!img) return { x: 0, y: 0 };
      const { maxOffX, maxOffY } = getGeometry(img, curZoom, curRot);
      return {
        x: Math.max(-maxOffX, Math.min(maxOffX, nextX)),
        y: Math.max(-maxOffY, Math.min(maxOffY, nextY)),
      };
    },
    [getGeometry]
  );

  const renderToCanvas = useCallback(
    (
      canvas: HTMLCanvasElement,
      outW: number,
      outH: number,
      img: HTMLImageElement,
      curZoom: number,
      curRot: number,
      curOffset: { x: number; y: number }
    ) => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      canvas.width = outW;
      canvas.height = outH;

      const { scale } = getGeometry(img, curZoom, curRot);
      const outRatio = outW / Math.max(1, frameSize.w);

      ctx.clearRect(0, 0, outW, outH);
      ctx.fillStyle = '#080808';
      ctx.fillRect(0, 0, outW, outH);

      ctx.save();
      ctx.translate(
        outW / 2 + curOffset.x * outRatio,
        outH / 2 + curOffset.y * outRatio
      );
      ctx.rotate((curRot * Math.PI) / 180);
      ctx.scale(scale * outRatio, scale * outRatio);
      ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
      ctx.restore();
    },
    [frameSize.w, getGeometry]
  );

  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !loadedImg) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const outW = Math.max(1, Math.round(frameSize.w * dpr));
    const outH = Math.max(1, Math.round(frameSize.h * dpr));
    renderToCanvas(canvas, outW, outH, loadedImg, zoom, rotation, offset);
  }, [loadedImg, frameSize.w, frameSize.h, zoom, rotation, offset, renderToCanvas]);

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!loadedImg) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origOffsetX: offset.x,
      origOffsetY: offset.y,
    };
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.active || !loadedImg) return;
    const dx = e.clientX - dragStateRef.current.startX;
    const dy = e.clientY - dragStateRef.current.startY;
    setOffset(
      clampOffset(
        dragStateRef.current.origOffsetX + dx,
        dragStateRef.current.origOffsetY + dy,
        loadedImg,
        zoom,
        rotation
      )
    );
  };

  const handlePointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.active) return;
    dragStateRef.current.active = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleZoomChange = (nextZoom: number) => {
    setZoom(nextZoom);
    setOffset((prev) =>
      clampOffset(prev.x, prev.y, loadedImg, nextZoom, rotation)
    );
  };

  const handleRotate = () => {
    const nextRot = (rotation + 90) % 360;
    setRotation(nextRot);
    setOffset((prev) => clampOffset(prev.x, prev.y, loadedImg, zoom, nextRot));
  };

  const handleApplyCrop = () => {
    if (!loadedImg) return;
    const exportW = 1600;
    const exportH = Math.max(400, Math.round(exportW / aspectRatio));
    const offscreen = document.createElement('canvas');
    renderToCanvas(
      offscreen,
      exportW,
      exportH,
      loadedImg,
      zoom,
      rotation,
      offset
    );
    const dataUrl = offscreen.toDataURL('image/jpeg', 0.88);
    onApply(dataUrl);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Crop Custom Background Image"
        className="w-full max-w-2xl border border-black dark:border-white bg-white dark:bg-[#0D0D0D] text-black dark:text-white shadow-2xl"
      >
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-neutral-200 dark:border-neutral-800">
          <div className="flex items-center gap-2 min-w-0">
            <Crop className="w-4 h-4 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-semibold tracking-tight truncate">
                Crop Background Image
              </h3>
              <p className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400 truncate">
                {fileName} · Drag image to reposition and zoom before applying
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close crop panel"
            className="p-1 text-neutral-500 hover:text-black dark:text-neutral-400 dark:hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-neutral-500 dark:text-neutral-400 mr-1">
                Crop Frame:
              </span>
              {ASPECT_RATIOS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setAspectId(opt.id);
                    setOffset({ x: 0, y: 0 });
                  }}
                  className={`px-2.5 py-1 text-[11px] font-mono border transition-colors cursor-pointer ${
                    aspectId === opt.id
                      ? 'bg-black text-white border-black dark:bg-white dark:text-black dark:border-white font-semibold'
                      : 'border-neutral-300 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:border-black dark:hover:border-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleRotate}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium border border-neutral-300 dark:border-neutral-700 hover:border-black dark:hover:border-white transition-colors cursor-pointer"
            >
              <RotateCw className="w-3 h-3" />
              Rotate 90°
            </button>
          </div>

          {loadError ? (
            <div className="h-64 border border-neutral-300 dark:border-neutral-700 flex items-center justify-center text-xs font-mono text-red-500">
              {loadError}
            </div>
          ) : (
            <div className="flex items-center justify-center bg-neutral-100 dark:bg-[#050505] border border-neutral-200 dark:border-neutral-800 p-3">
              <div
                ref={frameRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="relative w-full max-h-[340px] border-2 border-white shadow-lg overflow-hidden cursor-grab active:cursor-grabbing select-none touch-none"
                style={{ aspectRatio: `${aspectRatio}` }}
              >
                <canvas
                  ref={previewCanvasRef}
                  className="w-full h-full block"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3"
                >
                  {Array.from({ length: 9 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="border border-white/20"
                    />
                  ))}
                </div>
              </div>
            </div>
          )}

          <div className="flex items-center gap-3">
            <ZoomOut className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
            <input
              type="range"
              aria-label="Zoom background image"
              min={1}
              max={3}
              step={0.02}
              value={zoom}
              onChange={(e) => handleZoomChange(Number(e.target.value))}
              className="ve-range-slider flex-1 cursor-pointer"
            />
            <ZoomIn className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
            <span className="font-mono text-[11px] tabular-nums text-neutral-500 dark:text-neutral-400 w-10 text-right shrink-0">
              {zoom.toFixed(2)}×
            </span>
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setRotation(0);
                setOffset({ x: 0, y: 0 });
              }}
              className="px-2 py-1 text-[11px] border border-neutral-300 dark:border-neutral-700 hover:border-black dark:hover:border-white transition-colors shrink-0 cursor-pointer"
            >
              Reset
            </button>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0A0A0A]">
          <button
            type="button"
            onClick={onCancel}
            className="px-3.5 py-2 text-xs font-medium border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:border-black dark:hover:border-white transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!loadedImg || Boolean(loadError)}
            onClick={handleApplyCrop}
            className="px-4 py-2 text-xs font-semibold bg-black text-white dark:bg-white dark:text-black hover:opacity-85 disabled:opacity-40 transition-opacity cursor-pointer"
          >
            Apply Background
          </button>
        </div>
      </div>
    </div>
  );
}
