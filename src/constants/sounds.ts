export interface ScanSoundOption {
  id: string;
  label: string;
  fileName: string;
  src: string;
  isDefault?: boolean;
}

export const DEFAULT_SCAN_SOUND_ID = 'icon_ping';

export const SCAN_SOUNDS: ScanSoundOption[] = [
  {
    id: 'icon_ping',
    label: 'Icon Ping',
    fileName: 'icon_ping.wav',
    src: '/assets/reqassets/icon_ping_099ff569.wav',
    isDefault: true,
  },
  {
    id: 'button',
    label: 'Button',
    fileName: 'button.wav',
    src: '/assets/reqassets/button_45f21305.wav',
  },
  {
    id: 'correct',
    label: 'Correct Sound Effect',
    fileName: 'Correct_Sound_Effect.mp3',
    src: '/assets/reqassets/Correct_Sound_Effect_8aa9a5c9.mp3',
  },
  {
    id: 'thunder',
    label: 'Thunder Sound Effect',
    fileName: 'Thunder_Sound_effect.mp3',
    src: '/assets/reqassets/Thunder___Sound_effect_744f172b.mp3',
  },
  {
    id: 'red_larva',
    label: 'Red Larva Screaming',
    fileName: 'Red_Larva_Screaming_sound_effect.mp3',
    src: '/assets/reqassets/Red_Larva_Screaming_sound_effect_46651189.mp3',
  },
  {
    id: 'fahh',
    label: 'FAHH Sound Effect',
    fileName: 'FAHH_Sound_Effect.mp3',
    src: '/assets/reqassets/FAHH_Sound_Effect_115050d8.mp3',
  },
  {
    id: 'metal_pipe',
    label: 'Metal Pipe Falling',
    fileName: 'metal_pipe_falling_sound_effect.mp3',
    src: '/assets/reqassets/metal_pipe_falling_sound_effect_faba01a0.mp3',
  },
  {
    id: 'kashpaint',
    label: 'Kashpaint Sound Effect',
    fileName: 'Kashpaint_Sound_Effect.mp3',
    src: '/assets/reqassets/Kashpaint_Sound_Effect_587aa22d.mp3',
  },
  {
    id: 'roblox_explosion',
    label: 'Roblox Explosion Sound',
    fileName: 'roblox-explosion-sound.mp3',
    src: '/assets/reqassets/roblox-explosion-sound_1561f28f.mp3',
  },
  {
    id: 'rdr2_low_honor',
    label: 'RDR2 Low Honor',
    fileName: 'RDR2_Low_honor_sound_effect.mp3',
    src: '/assets/reqassets/RDR2_Low_honor_sound_effect_7f56d9c2.mp3',
  },
];

export function pickRandomScanSound(
  excludeId?: string,
  extraSounds: ScanSoundOption[] = []
): ScanSoundOption {
  const combined = [...SCAN_SOUNDS, ...extraSounds];
  const pool =
    excludeId && combined.length > 1
      ? combined.filter((s) => s.id !== excludeId)
      : combined;
  const idx = Math.floor(Math.random() * pool.length);
  return pool[idx] || SCAN_SOUNDS[0];
}
