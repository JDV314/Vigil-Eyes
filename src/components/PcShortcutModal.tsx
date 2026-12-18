import { X } from 'lucide-react';
import type { SystemInfo } from '../types.ts';
import { PcShortcutPanel } from './PcShortcutPanel.tsx';

interface PcShortcutModalProps {
  open: boolean;
  systemInfo: SystemInfo | null;
  onClose: () => void;
}

export function PcShortcutModal({
  open,
  systemInfo,
  onClose,
}: PcShortcutModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Run Vigil Eyes Locally on PC"
    >
      <div className="w-full max-w-2xl border border-black dark:border-white bg-white dark:bg-[#0D0D0D] text-black dark:text-white shadow-2xl">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-neutral-200 dark:border-neutral-800">
          <span className="font-mono text-xs uppercase tracking-wider font-semibold">
            Local PC Launcher &amp; Desktop Shortcut
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close PC shortcut modal"
            className="p-1 text-neutral-500 hover:text-black dark:hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5">
          <PcShortcutPanel systemInfo={systemInfo} compact />
        </div>
      </div>
    </div>
  );
}
