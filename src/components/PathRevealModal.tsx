import { Check, Copy, FolderOpen, X } from 'lucide-react';
import { useState } from 'react';

export interface PathRevealInfo {
  opened: boolean;
  headless: boolean;
  directory: string;
  filePath: string;
  commandHint: string;
  message: string;
}

interface PathRevealModalProps {
  info: PathRevealInfo | null;
  onClose: () => void;
}

export function PathRevealModal({ info, onClose }: PathRevealModalProps) {
  const [copiedField, setCopiedField] = useState<'file' | 'dir' | 'cmd' | null>(
    null
  );

  if (!info) return null;

  const copyText = async (text: string, field: 'file' | 'dir' | 'cmd') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 1600);
    } catch {
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 dark:bg-black/75 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="path-reveal-title"
        className="w-full max-w-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#0D0D0D] text-black dark:text-white"
      >
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-neutral-200 dark:border-neutral-800">
          <div className="flex items-center gap-2.5">
            <FolderOpen className="w-4 h-4" />
            <h3 id="path-reveal-title" className="text-sm font-semibold">
              File Location Pathway
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-neutral-500 hover:text-black dark:hover:text-white cursor-pointer"
            aria-label="Close pathway dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
            {info.message}
          </p>

          <div className="space-y-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                  Exact File Pathway
                </span>
                <button
                  type="button"
                  onClick={() => void copyText(info.filePath, 'file')}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-700 dark:text-neutral-300 hover:underline cursor-pointer"
                >
                  {copiedField === 'file' ? (
                    <>
                      <Check className="w-3 h-3" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" /> Copy Path
                    </>
                  )}
                </button>
              </div>
              <div className="p-2.5 border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#080808] font-mono text-xs break-all select-all">
                {info.filePath}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                  Containing Folder
                </span>
                <button
                  type="button"
                  onClick={() => void copyText(info.directory, 'dir')}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-700 dark:text-neutral-300 hover:underline cursor-pointer"
                >
                  {copiedField === 'dir' ? (
                    <>
                      <Check className="w-3 h-3" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" /> Copy Folder
                    </>
                  )}
                </button>
              </div>
              <div className="p-2.5 border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#080808] font-mono text-xs break-all select-all">
                {info.directory}
              </div>
            </div>

            {info.commandHint && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                    Local Terminal / Explorer Command
                  </span>
                  <button
                    type="button"
                    onClick={() => void copyText(info.commandHint, 'cmd')}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-700 dark:text-neutral-300 hover:underline cursor-pointer"
                  >
                    {copiedField === 'cmd' ? (
                      <>
                        <Check className="w-3 h-3" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" /> Copy Command
                      </>
                    )}
                  </button>
                </div>
                <div className="p-2.5 border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#080808] font-mono text-xs break-all select-all">
                  {info.commandHint}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex justify-end px-5 py-3 border-t border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0A0A0A]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-medium bg-black text-white dark:bg-white dark:text-black hover:opacity-85 transition-opacity cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
