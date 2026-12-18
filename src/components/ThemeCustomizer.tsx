import {
  ChevronDown,
  Crop,
  Image as ImageIcon,
  Moon,
  Palette,
  Pipette,
  RotateCcw,
  Shuffle,
  Square,
  Sun,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { SCAN_SOUNDS, type ScanSoundOption } from '../constants/sounds.ts';
import {
  DEFAULT_CUSTOM_COLORS,
  getHexLuminance,
  MAX_BORDER_ROUNDNESS,
  THEME_PRESETS,
  type MotionModeId,
  type ThemeSettings,
} from '../constants/theme.ts';
import { BackgroundCropModal } from './BackgroundCropModal.tsx';
import {
  CustomColorPanel,
  type CustomColorSlot,
} from './CustomColorPanel.tsx';

interface ThemeCustomizerProps {
  theme: ThemeSettings;
  onToggleDarkMode: () => void;
  onUpdateTheme: (patch: Partial<ThemeSettings>) => void;
  onResetTheme: () => void;
  selectedSoundId: string;
  customSounds: ScanSoundOption[];
  surpriseMode: boolean;
  playingSoundId: string | null;
  onSelectSound: (id: string) => void;
  onUploadCustomSound: (file: File) => void;
  onDeleteCustomSound: (id: string) => void;
  onToggleSurprise: () => void;
  onPreviewSound: (sound?: ScanSoundOption) => void;
  onStopPreview: () => void;
  onNotice?: (msg: string) => void;
}

export function ThemeCustomizer({
  theme,
  onToggleDarkMode,
  onUpdateTheme,
  onResetTheme,
  selectedSoundId,
  customSounds,
  surpriseMode,
  playingSoundId,
  onSelectSound,
  onUploadCustomSound,
  onDeleteCustomSound,
  onToggleSurprise,
  onPreviewSound,
  onStopPreview,
  onNotice,
}: ThemeCustomizerProps) {
  const [pickerSlot, setPickerSlot] = useState<CustomColorSlot | null>(null);
  const [pendingCropImage, setPendingCropImage] = useState<{
    src: string;
    name: string;
  } | null>(null);
  const [lastRawBgImage, setLastRawBgImage] = useState<{
    src: string;
    name: string;
  } | null>(null);

  const customCardWrapRef = useRef<HTMLDivElement | null>(null);
  const soundInputRef = useRef<HTMLInputElement | null>(null);
  const bgInputRef = useRef<HTMLInputElement | null>(null);

  const isPlaying = playingSoundId !== null;
  const isCustomSoundSelected =
    !surpriseMode && customSounds.some((s) => s.id === selectedSoundId);
  const activeCustomBg = theme.darkMode
    ? theme.customColors.darkBg
    : theme.customColors.lightBg;
  const activeCustomCard = theme.darkMode
    ? theme.customColors.darkCard
    : theme.customColors.lightCard;

  const isCustomModified =
    theme.customColors.lightBg.toUpperCase() !== DEFAULT_CUSTOM_COLORS.lightBg ||
    theme.customColors.lightCard.toUpperCase() !== DEFAULT_CUSTOM_COLORS.lightCard ||
    theme.customColors.darkBg.toUpperCase() !== DEFAULT_CUSTOM_COLORS.darkBg ||
    theme.customColors.darkCard.toUpperCase() !== DEFAULT_CUSTOM_COLORS.darkCard;

  useEffect(() => {
    if (!pickerSlot) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        customCardWrapRef.current &&
        !customCardWrapRef.current.contains(e.target as Node)
      ) {
        setPickerSlot(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [pickerSlot]);

  const handleCustomColorPick = (slot: CustomColorSlot, hex: string) => {
    const normalized = hex.toUpperCase();
    const nextColors = { ...theme.customColors };
    if (theme.darkMode) {
      if (slot === 'bg') nextColors.darkBg = normalized;
      else nextColors.darkCard = normalized;
    } else {
      if (slot === 'bg') nextColors.lightBg = normalized;
      else nextColors.lightCard = normalized;
    }

    onUpdateTheme({
      preset: 'custom',
      customColors: nextColors,
    });
  };

  const handleSquareClick = (slot: CustomColorSlot) => {
    onUpdateTheme({ preset: 'custom' });
    setPickerSlot((prev) => (prev === slot ? null : slot));
  };

  const handleSoundFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    onUploadCustomSound(file);
  };

  const handleBackgroundFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const isImgMime = file.type.startsWith('image/');
    const isImgExt = /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(file.name);
    if (!isImgMime && !isImgExt) {
      onNotice?.('Please select a valid image file (PNG, JPG, WEBP, GIF).');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      onNotice?.('Image must be 15 MB or smaller.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result.startsWith('data:image/')) {
        onNotice?.('Could not load the selected image file.');
        return;
      }
      const source = { src: result, name: file.name };
      setLastRawBgImage(source);
      setPendingCropImage(source);
    };
    reader.onerror = () => {
      onNotice?.('Failed to read the selected image file.');
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4 text-black dark:text-white shrink-0" />
            <h2 className="text-base font-semibold tracking-tight text-black dark:text-white">
              Theme Customizer
            </h2>
            <span className="font-mono text-[11px] uppercase text-neutral-500 dark:text-neutral-400">
              · {theme.darkMode ? 'Dark' : 'Light'}
            </span>
          </div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
            Switch between Light and Dark mode, customize surface colors, indicator motion, notification sound, and border roundness.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleDarkMode}
            aria-label={theme.darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141414] text-black dark:text-white hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {theme.darkMode ? (
              <>
                <Sun className="w-3.5 h-3.5" />
                Light Mode
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5" />
                Dark Mode
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setPickerSlot(null);
              setPendingCropImage(null);
              setLastRawBgImage(null);
              onResetTheme();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300 hover:border-black dark:hover:border-white hover:text-black dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
        </div>
      </div>

      <div className="space-y-2">
        <div className="text-[11px] font-medium text-neutral-600 dark:text-neutral-400">
          Surface Palette
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {THEME_PRESETS.map((preset) => {
            const active = theme.preset === preset.id;

            if (preset.id === 'custom') {
              const bgIsLight = getHexLuminance(activeCustomBg) > 0.45;
              const cardIsLight = getHexLuminance(activeCustomCard) > 0.45;

              return (
                <div
                  key={preset.id}
                  ref={customCardWrapRef}
                  className="relative"
                >
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => onUpdateTheme({ preset: 'custom' })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onUpdateTheme({ preset: 'custom' });
                      }
                    }}
                    className={`h-full p-3 text-left border transition-colors cursor-pointer flex flex-col justify-between ${
                      active
                        ? 'border-black dark:border-white bg-neutral-100 dark:bg-neutral-900'
                        : 'border-neutral-200 dark:border-neutral-800 hover:border-neutral-400 dark:hover:border-neutral-600'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-black dark:text-white">
                        {preset.label}
                      </span>

                      <div
                        className="flex items-center gap-1.5 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => handleSquareClick('bg')}
                          aria-label="Open background color picker"
                          aria-expanded={pickerSlot === 'bg'}
                          title={`Choose background color (${activeCustomBg})`}
                          className={`ve-swatch-square group relative w-7 h-7 border transition-transform hover:scale-105 cursor-pointer flex items-center justify-center ${
                            pickerSlot === 'bg'
                              ? 'border-black dark:border-white ring-2 ring-black/30 dark:ring-white/40'
                              : 'border-neutral-400 dark:border-neutral-500 hover:border-black dark:hover:border-white'
                          }`}
                          style={{ backgroundColor: activeCustomBg }}
                        >
                          <Pipette
                            className={`w-3.5 h-3.5 opacity-65 group-hover:opacity-100 transition-opacity ${
                              bgIsLight ? 'text-black' : 'text-white'
                            }`}
                          />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleSquareClick('card')}
                          aria-label="Open card surface color picker"
                          aria-expanded={pickerSlot === 'card'}
                          title={`Choose card surface color (${activeCustomCard})`}
                          className={`ve-swatch-square group relative w-7 h-7 border transition-transform hover:scale-105 cursor-pointer flex items-center justify-center ${
                            pickerSlot === 'card'
                              ? 'border-black dark:border-white ring-2 ring-black/30 dark:ring-white/40'
                              : 'border-neutral-400 dark:border-neutral-500 hover:border-black dark:hover:border-white'
                          }`}
                          style={{ backgroundColor: activeCustomCard }}
                        >
                          <Pipette
                            className={`w-3.5 h-3.5 opacity-65 group-hover:opacity-100 transition-opacity ${
                              cardIsLight ? 'text-black' : 'text-white'
                            }`}
                          />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 mt-1.5">
                      <span className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400 truncate">
                        {activeCustomBg.toUpperCase()} · {activeCustomCard.toUpperCase()}
                      </span>
                      {isCustomModified && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onUpdateTheme({
                              customColors: { ...DEFAULT_CUSTOM_COLORS },
                            });
                          }}
                          className="text-[10px] font-medium underline text-neutral-500 dark:text-neutral-400 hover:text-black dark:hover:text-white shrink-0 cursor-pointer"
                          title="Reset custom colors to default"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                  </div>

                  {pickerSlot && (
                    <div className="absolute right-0 top-full mt-2 z-40">
                      <CustomColorPanel
                        activeSlot={pickerSlot}
                        darkMode={theme.darkMode}
                        bgColor={activeCustomBg}
                        cardColor={activeCustomCard}
                        isModified={isCustomModified}
                        onChangeSlot={setPickerSlot}
                        onChangeColor={handleCustomColorPick}
                        onResetCustom={() =>
                          onUpdateTheme({
                            preset: 'custom',
                            customColors: { ...DEFAULT_CUSTOM_COLORS },
                          })
                        }
                        onToggleDarkMode={onToggleDarkMode}
                        onClose={() => setPickerSlot(null)}
                      />
                    </div>
                  )}
                </div>
              );
            }

            const bgClass = theme.darkMode
              ? preset.darkSwatchBg
              : preset.lightSwatchBg;
            const cardClass = theme.darkMode
              ? preset.darkSwatchCard
              : preset.lightSwatchCard;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onUpdateTheme({ preset: preset.id })}
                className={`p-3 text-left border transition-colors cursor-pointer flex flex-col justify-between ${
                  active
                    ? 'border-black dark:border-white bg-neutral-100 dark:bg-neutral-900'
                    : 'border-neutral-200 dark:border-neutral-800 hover:border-neutral-400 dark:hover:border-neutral-600'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-black dark:text-white">
                    {preset.label}
                  </span>
                  <span className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`w-6 h-6 border border-neutral-400 dark:border-neutral-600 ${bgClass}`}
                    />
                    <span
                      className={`w-6 h-6 border border-neutral-400 dark:border-neutral-600 ${cardClass}`}
                    />
                  </span>
                </div>
                <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-1.5">
                  {preset.description}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1">
        <div className="space-y-1.5">
          <div className="text-[11px] font-medium text-neutral-600 dark:text-neutral-400">
            Motion
          </div>
          <div className="relative grid grid-cols-2 border border-neutral-200 dark:border-neutral-800 p-0.5 bg-neutral-50 dark:bg-[#080808] overflow-hidden">
            <span
              aria-hidden="true"
              data-slide-pos={theme.motion === 'fast' ? '1' : '0'}
              className="ve-slide-indicator pointer-events-none absolute inset-y-0.5 left-0.5 w-[calc(50%-2px)] bg-black dark:bg-white"
            />
            {(
              [
                ['smooth', 'Smooth'],
                ['fast', 'Fast'],
              ] as [MotionModeId, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => onUpdateTheme({ motion: id })}
                className={`relative z-10 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  theme.motion === id
                    ? 'text-white dark:text-black'
                    : 'text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="theme-notification-sfx"
              className="text-[11px] font-medium text-neutral-600 dark:text-neutral-400"
            >
              Notification sound
            </label>
            <div className="flex items-center gap-2.5">
              <input
                ref={soundInputRef}
                type="file"
                accept="audio/*"
                onChange={handleSoundFileChange}
                className="sr-only"
                aria-label="Upload custom notification sound"
              />
              <button
                type="button"
                onClick={() => soundInputRef.current?.click()}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-500 dark:text-neutral-400 hover:text-black dark:hover:text-white transition-colors cursor-pointer"
                title="Upload your own custom sound effect (MP3, WAV, OGG, M4A)"
              >
                <Upload className="w-3 h-3" />
                Upload
              </button>
              <button
                type="button"
                onClick={() => (isPlaying ? onStopPreview() : onPreviewSound())}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-500 dark:text-neutral-400 hover:text-black dark:hover:text-white transition-colors cursor-pointer"
                title={isPlaying ? 'Stop sound preview' : 'Preview notification sound'}
              >
                {isPlaying ? (
                  <>
                    <Square className="w-3 h-3" />
                    Stop
                  </>
                ) : (
                  <>
                    <Volume2 className="w-3 h-3" />
                    Preview
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <div className="relative flex-1 grid grid-cols-2 border border-neutral-200 dark:border-neutral-800 p-0.5 bg-neutral-50 dark:bg-[#080808] overflow-hidden">
              <span
                aria-hidden="true"
                data-slide-pos={surpriseMode ? '1' : '0'}
                className="ve-slide-indicator pointer-events-none absolute inset-y-0.5 left-0.5 w-[calc(50%-2px)] bg-black dark:bg-white"
              />

              <div
                className={`relative z-10 flex items-center min-w-0 ${
                  surpriseMode ? 'opacity-40 bg-neutral-900/60 dark:bg-black/60' : ''
                }`}
              >
                <select
                  id="theme-notification-sfx"
                  aria-label="Notification sound"
                  disabled={surpriseMode}
                  value={surpriseMode ? '__surprise_hidden__' : selectedSoundId}
                  onChange={(e) => onSelectSound(e.target.value)}
                  className={`w-full appearance-none bg-transparent py-1.5 pl-2.5 pr-6 text-xs font-medium truncate focus:outline-none ${
                    surpriseMode
                      ? 'text-neutral-400 dark:text-neutral-500 cursor-not-allowed'
                      : 'text-white dark:text-black cursor-pointer'
                  }`}
                >
                  {surpriseMode ? (
                    <option
                      value="__surprise_hidden__"
                      className="bg-white text-black dark:bg-[#0D0D0D] dark:text-white"
                    >
                      Hidden (Random)
                    </option>
                  ) : (
                    <>
                      {customSounds.length > 0 ? (
                        <>
                          <optgroup
                            label="Built-in Sounds"
                            className="bg-white text-black dark:bg-[#0D0D0D] dark:text-white"
                          >
                            {SCAN_SOUNDS.map((sound) => (
                              <option
                                key={sound.id}
                                value={sound.id}
                                className="bg-white text-black dark:bg-[#0D0D0D] dark:text-white"
                              >
                                {sound.label}
                              </option>
                            ))}
                          </optgroup>
                          <optgroup
                            label="Uploaded Custom Sounds"
                            className="bg-white text-black dark:bg-[#0D0D0D] dark:text-white"
                          >
                            {customSounds.map((sound) => (
                              <option
                                key={sound.id}
                                value={sound.id}
                                className="bg-white text-black dark:bg-[#0D0D0D] dark:text-white"
                              >
                                {sound.label}
                              </option>
                            ))}
                          </optgroup>
                        </>
                      ) : (
                        SCAN_SOUNDS.map((sound) => (
                          <option
                            key={sound.id}
                            value={sound.id}
                            className="bg-white text-black dark:bg-[#0D0D0D] dark:text-white"
                          >
                            {sound.label}
                          </option>
                        ))
                      )}
                    </>
                  )}
                </select>
                <ChevronDown
                  className={`w-3.5 h-3.5 pointer-events-none absolute right-1.5 shrink-0 ${
                    surpriseMode
                      ? 'text-neutral-500'
                      : 'text-white dark:text-black'
                  }`}
                />
              </div>

              <button
                type="button"
                onClick={onToggleSurprise}
                aria-pressed={surpriseMode}
                className={`relative z-10 inline-flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  surpriseMode
                    ? 'text-white dark:text-black'
                    : 'text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white'
                }`}
              >
                <Shuffle className="w-3 h-3 shrink-0" />
                <span>Surprise Me</span>
              </button>
            </div>

            {isCustomSoundSelected && (
              <button
                type="button"
                onClick={() => onDeleteCustomSound(selectedSoundId)}
                className="p-2 border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#080808] text-neutral-500 dark:text-neutral-400 hover:text-red-500 hover:border-red-500/60 transition-colors shrink-0 cursor-pointer"
                title="Remove selected custom sound"
                aria-label="Remove selected custom sound"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="theme-border-roundness"
              className="text-[11px] font-medium text-neutral-600 dark:text-neutral-400"
            >
              {theme.borderRoundness >= MAX_BORDER_ROUNDNESS
                ? 'Apple UI'
                : 'Border Roundness'}
            </label>
            <span className="font-mono text-[11px] tabular-nums text-neutral-500 dark:text-neutral-400">
              {theme.borderRoundness >= MAX_BORDER_ROUNDNESS
                ? `Max · ${theme.borderRoundness}px`
                : `${theme.borderRoundness}px`}
            </span>
          </div>
          <div className="flex items-center gap-3 border border-neutral-200 dark:border-neutral-800 px-3 py-1.5 bg-neutral-50 dark:bg-[#080808] min-h-[34px]">
            <button
              type="button"
              onClick={() => onUpdateTheme({ borderRoundness: 0 })}
              className="text-[10px] font-mono text-neutral-500 dark:text-neutral-400 hover:text-black dark:hover:text-white shrink-0 cursor-pointer"
              title="Set sharp corners (0px)"
            >
              0
            </button>
            <input
              id="theme-border-roundness"
              type="range"
              min={0}
              max={MAX_BORDER_ROUNDNESS}
              step={1}
              value={theme.borderRoundness}
              onChange={(e) =>
                onUpdateTheme({ borderRoundness: Number(e.target.value) })
              }
              aria-label={
                theme.borderRoundness >= MAX_BORDER_ROUNDNESS
                  ? 'Apple UI'
                  : 'Border Roundness'
              }
              className="ve-range-slider w-full cursor-pointer"
            />
            <button
              type="button"
              onClick={() =>
                onUpdateTheme({ borderRoundness: MAX_BORDER_ROUNDNESS })
              }
              className={`text-[10px] font-mono shrink-0 cursor-pointer transition-colors ${
                theme.borderRoundness >= MAX_BORDER_ROUNDNESS
                  ? 'font-semibold text-black dark:text-white'
                  : 'text-neutral-500 dark:text-neutral-400 hover:text-black dark:hover:text-white'
              }`}
              title="Set maximum Apple UI roundness"
            >
              Max
            </button>
          </div>
        </div>
      </div>

      <div className="pt-1 border-t border-neutral-200/80 dark:border-neutral-800/80">
        <div className="flex flex-wrap items-center justify-between gap-4 pt-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-16 h-10 border border-neutral-300 dark:border-neutral-700 bg-neutral-100 dark:bg-[#080808] overflow-hidden shrink-0 flex items-center justify-center">
              {theme.customBackgroundImage ? (
                <img
                  src={theme.customBackgroundImage}
                  alt="Custom background preview"
                  className="w-full h-full object-cover"
                />
              ) : (
                <ImageIcon className="w-4 h-4 text-neutral-400 dark:text-neutral-600" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-medium text-neutral-700 dark:text-neutral-300">
                  Custom Background
                </span>
                <span className="font-mono text-[10px] uppercase text-neutral-500 dark:text-neutral-400">
                  {theme.customBackgroundImage ? '· Active' : '· None'}
                </span>
              </div>
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                Upload an image and crop it to frame your workspace wallpaper.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {theme.customBackgroundImage && (
              <>
                <div className="flex items-center gap-2 border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#080808] px-2.5 py-1.5">
                  <label
                    htmlFor="theme-bg-dim"
                    className="text-[10px] font-mono text-neutral-500 dark:text-neutral-400 whitespace-nowrap"
                  >
                    Dim {Math.round((theme.customBackgroundDim ?? 0.45) * 100)}%
                  </label>
                  <input
                    id="theme-bg-dim"
                    type="range"
                    min={0}
                    max={0.85}
                    step={0.05}
                    value={theme.customBackgroundDim ?? 0.45}
                    onChange={(e) =>
                      onUpdateTheme({
                        customBackgroundDim: Number(e.target.value),
                      })
                    }
                    aria-label="Custom background dim overlay"
                    className="ve-range-slider w-20 cursor-pointer"
                  />
                </div>

                <div className="flex items-center gap-2 border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#080808] px-2.5 py-1.5">
                  <label
                    htmlFor="theme-bg-blur"
                    className="text-[10px] font-mono text-neutral-500 dark:text-neutral-400 whitespace-nowrap"
                  >
                    Blur {Math.round(theme.customBackgroundBlur ?? 0)}px
                  </label>
                  <input
                    id="theme-bg-blur"
                    type="range"
                    min={0}
                    max={24}
                    step={1}
                    value={theme.customBackgroundBlur ?? 0}
                    onChange={(e) =>
                      onUpdateTheme({
                        customBackgroundBlur: Number(e.target.value),
                      })
                    }
                    aria-label="Custom background blur"
                    className="ve-range-slider w-20 cursor-pointer"
                  />
                </div>
              </>
            )}

            <input
              ref={bgInputRef}
              type="file"
              accept="image/*"
              onChange={handleBackgroundFileChange}
              className="sr-only"
              aria-label="Upload custom background image"
            />
            <button
              type="button"
              onClick={() => bgInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141414] text-black dark:text-white hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              {theme.customBackgroundImage ? 'Change Image' : 'Upload Image'}
            </button>

            {theme.customBackgroundImage && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    setPendingCropImage(
                      lastRawBgImage ?? {
                        src: theme.customBackgroundImage as string,
                        name: 'custom-background.jpg',
                      }
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:border-black dark:hover:border-white hover:text-black dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  title="Crop background image"
                >
                  <Crop className="w-3.5 h-3.5" />
                  Crop
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLastRawBgImage(null);
                    onUpdateTheme({ customBackgroundImage: null });
                    onNotice?.('Removed custom background image.');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:text-red-500 hover:border-red-500/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  title="Remove custom background image"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Remove
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {pendingCropImage && (
        <BackgroundCropModal
          imageSrc={pendingCropImage.src}
          fileName={pendingCropImage.name}
          onCancel={() => setPendingCropImage(null)}
          onApply={(croppedDataUrl) => {
            onUpdateTheme({ customBackgroundImage: croppedDataUrl });
            setPendingCropImage(null);
            onNotice?.('Applied cropped custom background image.');
          }}
        />
      )}
    </div>
  );
}
