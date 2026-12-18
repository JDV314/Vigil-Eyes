import { FolderMinus, Plus, RotateCcw, Trash2, Zap } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { ScanSoundOption } from '../constants/sounds.ts';
import type { ThemeSettings } from '../constants/theme.ts';
import { verifySecretCode } from '../utils/digest.ts';
import { ThemeCustomizer } from './ThemeCustomizer.tsx';

interface SettingsPanelProps {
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
  excludedFolders: string[];
  onAddExcludedFolder: (folder: string) => void;
  onRemoveExcludedFolder: (folder: string) => void;
  fastScan: boolean;
  onToggleFastScan: () => void;
  onOpenCloseAppsPopup: () => void;
  theme: ThemeSettings;
  onToggleDarkMode: () => void;
  onUpdateTheme: (patch: Partial<ThemeSettings>) => void;
  onResetTheme: () => void;
  personalVersion: boolean;
  onUnlockPersonalVersion: () => void;
  onResetPersonalVersion: () => void;
  onNotice?: (msg: string) => void;
}

const SUGGESTED_EXCLUDES = ['node_modules', '.git', 'dist', 'build'];

export function SettingsPanel({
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
  excludedFolders,
  onAddExcludedFolder,
  onRemoveExcludedFolder,
  fastScan,
  onToggleFastScan,
  onOpenCloseAppsPopup,
  theme,
  onToggleDarkMode,
  onUpdateTheme,
  onResetTheme,
  personalVersion,
  onUnlockPersonalVersion,
  onResetPersonalVersion,
  onNotice,
}: SettingsPanelProps) {
  const [folderInput, setFolderInput] = useState('');
  const [secretInput, setSecretInput] = useState('');

  const handleSecretChange = (value: string) => {
    setSecretInput(value);
    if (!personalVersion && verifySecretCode(value)) {
      onUnlockPersonalVersion();
      setSecretInput('');
      onNotice?.("Personal Verion unlocked.");
    }
  };

  const handleAddSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = folderInput.trim();
    if (!trimmed) return;
    onAddExcludedFolder(trimmed);
    setFolderInput('');
  };

  return (
    <div className="space-y-6">
      <section className="border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0D0D0D] px-5 py-4">
        <ThemeCustomizer
          theme={theme}
          onToggleDarkMode={onToggleDarkMode}
          onUpdateTheme={onUpdateTheme}
          onResetTheme={onResetTheme}
          selectedSoundId={selectedSoundId}
          customSounds={customSounds}
          surpriseMode={surpriseMode}
          playingSoundId={playingSoundId}
          onSelectSound={onSelectSound}
          onUploadCustomSound={onUploadCustomSound}
          onDeleteCustomSound={onDeleteCustomSound}
          onToggleSurprise={onToggleSurprise}
          onPreviewSound={onPreviewSound}
          onStopPreview={onStopPreview}
          onNotice={onNotice}
        />
      </section>

      <section className="border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0D0D0D]">
        <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-black dark:text-white shrink-0" />
              <h2 className="text-base font-semibold tracking-tight text-black dark:text-white">
                Force High-Speed Scan
              </h2>
              <span className="font-mono text-[11px] uppercase text-neutral-500 dark:text-neutral-400">
                {fastScan ? '· Enabled' : '· Standard'}
              </span>
            </div>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1 max-w-2xl">
              Pushes Vigil Eyes to inspect files in parallel batches with minimal disk and CPU throttling to finish scans faster. Enabling this opens a pop-up so you can shut off running apps for maximum performance.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {fastScan && (
              <button
                type="button"
                onClick={onOpenCloseAppsPopup}
                className="px-3.5 py-2 text-xs font-medium border border-neutral-300 dark:border-neutral-700 text-black dark:text-white hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Shut Off Running Apps
              </button>
            )}
            <button
              type="button"
              role="switch"
              aria-checked={fastScan}
              onClick={onToggleFastScan}
              className={`inline-flex items-center gap-2.5 px-3.5 py-2 text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                fastScan
                  ? 'bg-black text-white border-black dark:bg-white dark:text-black dark:border-white'
                  : 'border-neutral-300 dark:border-neutral-700 text-black dark:text-white hover:border-black dark:hover:border-white'
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              <span>{fastScan ? 'Fast Scan: On' : 'Enable Fast Scan'}</span>
              <span
                aria-hidden="true"
                className={`relative w-7 h-3.5 border p-0.5 inline-flex items-center ${
                  fastScan
                    ? 'border-white/50 dark:border-black/40 bg-white/20 dark:bg-black/15'
                    : 'border-neutral-400 dark:border-neutral-600 bg-neutral-200 dark:bg-neutral-800'
                }`}
              >
                <span
                  data-checked={fastScan ? 'true' : 'false'}
                  className={`ve-switch-thumb w-2.5 h-2.5 ${
                    fastScan
                      ? 'bg-white dark:bg-black'
                      : 'bg-black dark:bg-white'
                  }`}
                />
              </span>
            </button>
          </div>
        </div>
      </section>

      <section className="border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0D0D0D]">
        <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold tracking-tight text-black dark:text-white">
                Excluded Folders
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                Specify any full directory path or folder name for Vigil Eyes to skip during scans.
              </p>
            </div>
            <span className="font-mono text-xs tabular-nums text-neutral-500 dark:text-neutral-400">
              {excludedFolders.length} avoided
            </span>
          </div>

          <form
            onSubmit={handleAddSubmit}
            className="mt-4 flex flex-wrap items-center gap-2"
          >
            <input
              type="text"
              value={folderInput}
              onChange={(e) => setFolderInput(e.target.value)}
              placeholder="Enter folder path or name to avoid (e.g. C:\\Backups or node_modules)"
              className="flex-1 min-w-[240px] px-3 py-2 text-xs font-mono border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#080808] text-black dark:text-white placeholder:text-neutral-400 focus:outline-none focus:border-black dark:focus:border-white"
            />
            <button
              type="submit"
              disabled={!folderInput.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-black text-white dark:bg-white dark:text-black hover:opacity-85 disabled:opacity-35 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Folder
            </button>
          </form>

          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-neutral-500 dark:text-neutral-400 mr-1">
              Quick exclude:
            </span>
            {SUGGESTED_EXCLUDES.map((name) => {
              const alreadyAdded = excludedFolders.some(
                (f) => f.toLowerCase() === name.toLowerCase()
              );
              return (
                <button
                  key={name}
                  type="button"
                  disabled={alreadyAdded}
                  onClick={() => onAddExcludedFolder(name)}
                  className="px-2 py-0.5 font-mono border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:border-black dark:hover:border-white disabled:opacity-35 transition-colors cursor-pointer disabled:cursor-default"
                >
                  + {name}
                </button>
              );
            })}
          </div>
        </div>

        {excludedFolders.length === 0 ? (
          <div className="px-5 py-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
            <FolderMinus className="w-5 h-5 mx-auto mb-2 text-neutral-400 dark:text-neutral-600" />
            No folders are excluded. All subdirectories inside the selected target path will be checked.
          </div>
        ) : (
          <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {excludedFolders.map((folder) => (
              <div
                key={folder}
                className="flex items-center justify-between gap-4 px-5 py-2.5 text-xs"
              >
                <span className="font-mono text-black dark:text-white break-all">
                  {folder}
                </span>
                <button
                  type="button"
                  onClick={() => onRemoveExcludedFolder(folder)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  Remove
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0D0D0D]">
        <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold tracking-tight text-black dark:text-white">
              Credits &amp; Attribution
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              Project background, authorship, and freeware license notice.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <input
              type="text"
              value={secretInput}
              onChange={(e) => handleSecretChange(e.target.value)}
              aria-label="Secret code"
              placeholder={
                personalVersion ? 'Personal Verion Unlocked' : 'Secret code'
              }
              disabled={personalVersion}
              className="w-56 sm:w-72 font-mono text-[11px] tracking-wider px-3 py-1.5 border border-neutral-300 dark:border-neutral-700 bg-neutral-50/60 dark:bg-[#080808] text-black dark:text-white placeholder:text-neutral-400/70 dark:placeholder:text-neutral-500/70 focus:outline-none focus:border-black dark:focus:border-white disabled:opacity-60"
            />
            {personalVersion && (
              <button
                type="button"
                onClick={() => {
                  onResetPersonalVersion();
                  setSecretInput('');
                  onNotice?.('Restored default credits and Donate button.');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-mono border border-neutral-300 dark:border-neutral-700 text-black dark:text-white hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Back to Default
              </button>
            )}
          </div>
        </div>

        <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="space-y-3 min-w-0 flex-1">
            {personalVersion ? (
              <p className="text-xs leading-relaxed text-neutral-700 dark:text-neutral-300">
                So you actually wanted them. Here&apos;s your Personal Verion
              </p>
            ) : (
              <>
                <p className="text-xs leading-relaxed text-neutral-700 dark:text-neutral-300">
                  This app is a heavily modified version of{' '}
                  <span className="font-semibold text-black dark:text-white">
                    WizTree
                  </span>{' '}
                  built for personal uses, with A.I. involved for bug fixing and
                  refinements. It will always remain{' '}
                  <span className="font-semibold text-black dark:text-white">
                    free of charge
                  </span>
                  . If someone sells this program to you, it&apos;s a scam.
                </p>

                <p className="text-xs leading-relaxed text-neutral-700 dark:text-neutral-300">
                  WizTree is a great tool to use by itself already. This app was
                  made because the Author felt paranoid about his computer.
                </p>
              </>
            )}
          </div>

          <div className="flex flex-col items-center justify-center text-center gap-2 shrink-0 border-t sm:border-t-0 sm:border-l border-neutral-200 dark:border-neutral-800 pt-4 sm:pt-0 sm:pl-6">
            <img
              src="/assets/reqassets/New_Project_4__8FD2E95__6356bbc5.png"
              alt="Boring Industry logo"
              className="h-24 sm:h-28 w-auto max-w-[300px] object-contain invert dark:invert-0 select-none"
            />
          </div>
        </div>
      </section>
    </div>
  );
}
