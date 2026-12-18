export type ThemePresetId = 'obsidian' | 'pure' | 'carbon' | 'custom';
export type MotionModeId = 'smooth' | 'fast';

export const MAX_BORDER_ROUNDNESS = 24;

export interface CustomThemeColors {
  lightBg: string;
  lightCard: string;
  darkBg: string;
  darkCard: string;
}

export interface ThemeSettings {
  darkMode: boolean;
  preset: ThemePresetId;
  motion: MotionModeId;
  borderRoundness: number;
  customColors: CustomThemeColors;
  customBackgroundImage: string | null;
  customBackgroundDim: number;
  customBackgroundBlur: number;
}

export const DEFAULT_CUSTOM_COLORS: CustomThemeColors = {
  lightBg: '#F4F4F5',
  lightCard: '#FFFFFF',
  darkBg: '#121216',
  darkCard: '#1A1A20',
};

export const DEFAULT_THEME_SETTINGS: ThemeSettings = {
  darkMode: true,
  preset: 'obsidian',
  motion: 'smooth',
  borderRoundness: 0,
  customColors: { ...DEFAULT_CUSTOM_COLORS },
  customBackgroundImage: null,
  customBackgroundDim: 0.45,
  customBackgroundBlur: 0,
};

export interface ThemePresetOption {
  id: ThemePresetId;
  label: string;
  description: string;
  lightSwatchBg: string;
  darkSwatchBg: string;
  lightSwatchCard: string;
  darkSwatchCard: string;
}

export const THEME_PRESETS: ThemePresetOption[] = [
  {
    id: 'obsidian',
    label: 'Classic Obsidian',
    description: 'Balanced monochrome contrast',
    lightSwatchBg: 'bg-[#FAFAFA]',
    darkSwatchBg: 'bg-[#080808]',
    lightSwatchCard: 'bg-white',
    darkSwatchCard: 'bg-[#0D0D0D]',
  },
  {
    id: 'pure',
    label: 'Pure B&W',
    description: 'Maximum stark black & white',
    lightSwatchBg: 'bg-white',
    darkSwatchBg: 'bg-black',
    lightSwatchCard: 'bg-white',
    darkSwatchCard: 'bg-[#050505]',
  },
  {
    id: 'carbon',
    label: 'Steel Carbon',
    description: 'Cool slate neutral tones',
    lightSwatchBg: 'bg-[#F1F3F5]',
    darkSwatchBg: 'bg-[#0B0E12]',
    lightSwatchCard: 'bg-[#F9FAFB]',
    darkSwatchCard: 'bg-[#12161C]',
  },
  {
    id: 'custom',
    label: 'Custom',
    description: 'Click squares to pick colors',
    lightSwatchBg: 'bg-[#F4F4F5]',
    darkSwatchBg: 'bg-[#121216]',
    lightSwatchCard: 'bg-white',
    darkSwatchCard: 'bg-[#1A1A20]',
  },
];

export function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    return [18, 18, 22];
  }
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

export function getHexLuminance(hex: string): number {
  const [r, g, b] = parseHexRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function deriveBorderHex(cardHex: string, isDark: boolean): string {
  const [r, g, b] = parseHexRgb(cardHex);
  const target = isDark ? 255 : 0;
  const amount = isDark ? 0.14 : 0.15;
  const mix = (channel: number) =>
    Math.round(channel + (target - channel) * amount)
      .toString(16)
      .padStart(2, '0');
  return `#${mix(r)}${mix(g)}${mix(b)}`;
}

export function normalizeHex(input: string): string | null {
  const clean = input.replace(/^#/, '').trim();
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return (
      '#' +
      clean
        .split('')
        .map((c) => c + c)
        .join('')
        .toUpperCase()
    );
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return '#' + clean.toUpperCase();
  }
  return null;
}

export function hexToHsv(hex: string): { h: number; s: number; v: number } {
  const [r8, g8, b8] = parseHexRgb(hex);
  const r = r8 / 255;
  const g = g8 / 255;
  const b = b8 / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;

  let h = 0;
  if (d !== 0) {
    if (max === r) {
      h = 60 * (((g - b) / d) % 6);
    } else if (max === g) {
      h = 60 * ((b - r) / d + 2);
    } else {
      h = 60 * ((r - g) / d + 4);
    }
    if (h < 0) h += 360;
  }

  const s = max === 0 ? 0 : (d / max) * 100;
  const v = max * 100;
  return { h, s, v };
}

export function hsvToHex(h: number, s: number, v: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(100, s)) / 100;
  const val = Math.max(0, Math.min(100, v)) / 100;

  const c = val * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = val - c;

  let r1 = 0;
  let g1 = 0;
  let b1 = 0;

  if (hue < 60) {
    r1 = c;
    g1 = x;
  } else if (hue < 120) {
    r1 = x;
    g1 = c;
  } else if (hue < 180) {
    g1 = c;
    b1 = x;
  } else if (hue < 240) {
    g1 = x;
    b1 = c;
  } else if (hue < 300) {
    r1 = x;
    b1 = c;
  } else {
    r1 = c;
    b1 = x;
  }

  const toHex = (n: number) =>
    Math.round((n + m) * 255)
      .toString(16)
      .padStart(2, '0')
      .toUpperCase();

  return `#${toHex(r1)}${toHex(g1)}${toHex(b1)}`;
}


