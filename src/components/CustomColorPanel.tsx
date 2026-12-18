import { Check, Copy, RotateCcw, X } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import {
  getHexLuminance,
  hexToHsv,
  hsvToHex,
  normalizeHex,
} from '../constants/theme.ts';

export type CustomColorSlot = 'bg' | 'card';

interface CustomColorPanelProps {
  activeSlot: CustomColorSlot;
  darkMode: boolean;
  bgColor: string;
  cardColor: string;
  isModified: boolean;
  onChangeSlot: (slot: CustomColorSlot) => void;
  onChangeColor: (slot: CustomColorSlot, hex: string) => void;
  onResetCustom: () => void;
  onToggleDarkMode: () => void;
  onClose: () => void;
}

const DARK_QUICK_SWATCHES = [
  '#080808',
  '#121216',
  '#181B20',
  '#0F172A',
  '#131B16',
  '#1E1618',
  '#1B1724',
  '#222226',
];

const LIGHT_QUICK_SWATCHES = [
  '#FFFFFF',
  '#F4F4F5',
  '#F1F5F9',
  '#F5F2EB',
  '#ECFDF5',
  '#EFF6FF',
  '#FDF2F8',
  '#E4E4E7',
];

export function CustomColorPanel({
  activeSlot,
  darkMode,
  bgColor,
  cardColor,
  isModified,
  onChangeSlot,
  onChangeColor,
  onResetCustom,
  onToggleDarkMode,
  onClose,
}: CustomColorPanelProps) {
  const currentHex = (activeSlot === 'bg' ? bgColor : cardColor).toUpperCase();
  const [hsv, setHsv] = useState(() => hexToHsv(currentHex));
  const [hexInput, setHexInput] = useState(currentHex);
  const [copied, setCopied] = useState(false);

  const svRef = useRef<HTMLDivElement | null>(null);
  const hueRef = useRef<HTMLDivElement | null>(null);
  const isDraggingSv = useRef(false);
  const isDraggingHue = useRef(false);

  useEffect(() => {
    setHexInput(currentHex);
    const parsed = hexToHsv(currentHex);
    setHsv((prev) => ({
      h: parsed.s > 1 && parsed.v > 1 ? parsed.h : prev.h,
      s: parsed.s,
      v: parsed.v,
    }));
  }, [currentHex, activeSlot]);

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const commitHsv = (nextH: number, nextS: number, nextV: number) => {
    setHsv({ h: nextH, s: nextS, v: nextV });
    const nextHex = hsvToHex(nextH, nextS, nextV);
    setHexInput(nextHex);
    onChangeColor(activeSlot, nextHex);
  };

  const updateSvFromPointer = (clientX: number, clientY: number) => {
    const box = svRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, clientX - rect.left));
    const y = Math.max(0, Math.min(rect.height, clientY - rect.top));
    const nextS = (x / Math.max(1, rect.width)) * 100;
    const nextV = 100 - (y / Math.max(1, rect.height)) * 100;
    commitHsv(hsv.h, nextS, nextV);
  };

  const updateHueFromPointer = (clientX: number) => {
    const bar = hueRef.current;
    if (!bar) return;
    const rect = bar.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, clientX - rect.left));
    const nextH = (x / Math.max(1, rect.width)) * 360;
    commitHsv(nextH, hsv.s, hsv.v);
  };

  const handleSvPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    isDraggingSv.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateSvFromPointer(e.clientX, e.clientY);
  };

  const handleSvPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!isDraggingSv.current) return;
    updateSvFromPointer(e.clientX, e.clientY);
  };

  const handleSvPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (!isDraggingSv.current) return;
    isDraggingSv.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleHuePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    isDraggingHue.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateHueFromPointer(e.clientX);
  };

  const handleHuePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!isDraggingHue.current) return;
    updateHueFromPointer(e.clientX);
  };

  const handleHuePointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (!isDraggingHue.current) return;
    isDraggingHue.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleHexInputChange = (raw: string) => {
    const cleaned = raw.replace(/[^#0-9a-fA-F]/g, '').slice(0, 7);
    setHexInput(cleaned);
    const trimmed = cleaned.replace(/^#/, '');
    if (trimmed.length === 6) {
      const normalized = normalizeHex(cleaned);
      if (normalized) {
        onChangeColor(activeSlot, normalized);
        const parsed = hexToHsv(normalized);
        setHsv((prev) => ({
          h: parsed.s > 1 && parsed.v > 1 ? parsed.h : prev.h,
          s: parsed.s,
          v: parsed.v,
        }));
      }
    }
  };

  const commitHexInput = () => {
    const normalized = normalizeHex(hexInput);
    if (normalized) {
      setHexInput(normalized);
      onChangeColor(activeSlot, normalized);
      const parsed = hexToHsv(normalized);
      setHsv((prev) => ({
        h: parsed.s > 1 && parsed.v > 1 ? parsed.h : prev.h,
        s: parsed.s,
        v: parsed.v,
      }));
    } else {
      setHexInput(currentHex);
    }
  };

  const handleHexKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitHexInput();
    }
  };

  const handleCopyHex = async () => {
    try {
      await navigator.clipboard.writeText(currentHex);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      const temp = document.createElement('input');
      temp.value = currentHex;
      document.body.appendChild(temp);
      temp.select();
      document.execCommand('copy');
      document.body.removeChild(temp);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  };

  const cardLuminance = getHexLuminance(cardColor);
  const contrastMismatch =
    (darkMode && cardLuminance > 0.52) || (!darkMode && cardLuminance < 0.22);

  const quickSwatches = darkMode ? DARK_QUICK_SWATCHES : LIGHT_QUICK_SWATCHES;
  const thumbLight = getHexLuminance(currentHex) > 0.45;

  return (
    <div
      role="dialog"
      aria-label="Custom surface color picker"
      onClick={(e) => e.stopPropagation()}
      className="w-full sm:w-80 border border-black dark:border-white bg-white dark:bg-[#0D0D0D] shadow-xl p-3.5 space-y-3 z-40"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-semibold text-black dark:text-white">
          Custom Color Picker
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close custom color picker"
          className="p-1 text-neutral-500 hover:text-black dark:text-neutral-400 dark:hover:text-white transition-colors cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="grid grid-cols-2 gap-1.5 border border-neutral-200 dark:border-neutral-800 p-1 bg-neutral-50 dark:bg-[#080808]">
        <button
          type="button"
          onClick={() => onChangeSlot('bg')}
          className={`flex items-center gap-2 px-2 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
            activeSlot === 'bg'
              ? 'bg-black text-white dark:bg-white dark:text-black'
              : 'text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white'
          }`}
        >
          <span
            className="w-3.5 h-3.5 border border-neutral-400 dark:border-neutral-600 shrink-0"
            style={{ backgroundColor: bgColor }}
          />
          <span className="truncate">Background</span>
        </button>

        <button
          type="button"
          onClick={() => onChangeSlot('card')}
          className={`flex items-center gap-2 px-2 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
            activeSlot === 'card'
              ? 'bg-black text-white dark:bg-white dark:text-black'
              : 'text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white'
          }`}
        >
          <span
            className="w-3.5 h-3.5 border border-neutral-400 dark:border-neutral-600 shrink-0"
            style={{ backgroundColor: cardColor }}
          />
          <span className="truncate">Card Surface</span>
        </button>
      </div>

      <div
        ref={svRef}
        onPointerDown={handleSvPointerDown}
        onPointerMove={handleSvPointerMove}
        onPointerUp={handleSvPointerUp}
        onPointerCancel={handleSvPointerUp}
        aria-label="Color saturation and brightness picker"
        className="relative w-full h-36 border border-neutral-300 dark:border-neutral-700 cursor-crosshair select-none touch-none overflow-hidden"
        style={{
          backgroundColor: `hsl(${Math.round(hsv.h)}, 100%, 50%)`,
          backgroundImage:
            'linear-gradient(to top, #000000, transparent), linear-gradient(to right, #ffffff, transparent)',
        }}
      >
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute w-3.5 h-3.5 -translate-x-1/2 -translate-y-1/2 border-2 ${
            thumbLight ? 'border-black' : 'border-white'
          } shadow-sm`}
          style={{
            left: `${hsv.s}%`,
            top: `${100 - hsv.v}%`,
            backgroundColor: currentHex,
          }}
        />
      </div>

      <div className="space-y-1">
        <div
          ref={hueRef}
          onPointerDown={handleHuePointerDown}
          onPointerMove={handleHuePointerMove}
          onPointerUp={handleHuePointerUp}
          onPointerCancel={handleHuePointerUp}
          aria-label="Hue slider"
          className="relative w-full h-4 border border-neutral-300 dark:border-neutral-700 cursor-ew-resize select-none touch-none"
          style={{
            backgroundImage:
              'linear-gradient(to right, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%)',
          }}
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-0 bottom-0 w-1.5 -translate-x-1/2 bg-white border border-black shadow-sm"
            style={{ left: `${(hsv.h / 360) * 100}%` }}
          />
        </div>
      </div>

      <div className="space-y-1">
        <label
          htmlFor="ve-custom-hex-input"
          className="block text-[11px] font-medium text-neutral-600 dark:text-neutral-400"
        >
          Hex Code
        </label>
        <div className="flex items-center gap-1.5">
          <span
            className="w-8 h-8 border border-neutral-300 dark:border-neutral-700 shrink-0"
            style={{ backgroundColor: currentHex }}
            title={currentHex}
          />
          <input
            id="ve-custom-hex-input"
            type="text"
            value={hexInput}
            onChange={(e) => handleHexInputChange(e.target.value)}
            onBlur={commitHexInput}
            onKeyDown={handleHexKeyDown}
            spellCheck={false}
            placeholder="#121216"
            className="flex-1 min-w-0 h-8 px-2.5 text-xs font-mono uppercase border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#080808] text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-white"
          />
          <button
            type="button"
            onClick={() => void handleCopyHex()}
            className="h-8 px-2.5 inline-flex items-center gap-1.5 text-xs font-medium border border-neutral-300 dark:border-neutral-700 text-black dark:text-white hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black transition-colors shrink-0 cursor-pointer"
            title="Copy hex code to clipboard"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5" />
                Copied
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Copy
              </>
            )}
          </button>
        </div>
      </div>

      <div className="space-y-1">
        <div className="text-[11px] font-medium text-neutral-600 dark:text-neutral-400">
          Quick Swatches
        </div>
        <div className="grid grid-cols-8 gap-1.5">
          {quickSwatches.map((swatch) => {
            const selected = swatch.toUpperCase() === currentHex;
            return (
              <button
                key={swatch}
                type="button"
                onClick={() => {
                  onChangeColor(activeSlot, swatch);
                  const parsed = hexToHsv(swatch);
                  setHsv((prev) => ({
                    h: parsed.s > 1 && parsed.v > 1 ? parsed.h : prev.h,
                    s: parsed.s,
                    v: parsed.v,
                  }));
                }}
                title={swatch}
                aria-label={`Select color ${swatch}`}
                className={`ve-swatch-square h-6 border transition-transform hover:scale-105 cursor-pointer ${
                  selected
                    ? 'border-black dark:border-white ring-1 ring-black dark:ring-white'
                    : 'border-neutral-400 dark:border-neutral-600'
                }`}
                style={{ backgroundColor: swatch }}
              />
            );
          })}
        </div>
      </div>

      {contrastMismatch && (
        <div className="flex items-center justify-between gap-2 px-2.5 py-2 border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141414] text-[11px]">
          <span className="text-neutral-600 dark:text-neutral-300">
            {darkMode
              ? 'Light card selected — switch to Light Mode for crisp dark text.'
              : 'Dark card selected — switch to Dark Mode for crisp white text.'}
          </span>
          <button
            type="button"
            onClick={onToggleDarkMode}
            className="px-2 py-1 text-[10px] font-semibold bg-black text-white dark:bg-white dark:text-black shrink-0 cursor-pointer"
          >
            Switch
          </button>
        </div>
      )}

      <div className="flex items-center justify-between gap-2 pt-1 border-t border-neutral-200 dark:border-neutral-800">
        <button
          type="button"
          disabled={!isModified}
          onClick={onResetCustom}
          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white disabled:opacity-35 transition-colors cursor-pointer disabled:cursor-default"
        >
          <RotateCcw className="w-3 h-3" />
          Reset Colors
        </button>
        <button
          type="button"
          onClick={onClose}
          className="px-3 py-1 text-xs font-semibold bg-black text-white dark:bg-white dark:text-black hover:opacity-85 transition-opacity cursor-pointer"
        >
          Done
        </button>
      </div>
    </div>
  );
}
