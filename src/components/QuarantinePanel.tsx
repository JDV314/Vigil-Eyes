import { Lock, RotateCcw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { QuarantineItem } from '../types.ts';
import { formatBytes, formatTime } from '../utils/format.ts';

interface QuarantinePanelProps {
  items: QuarantineItem[];
  onRestore: (id: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  busyId: string | null;
}

export function QuarantinePanel({
  items,
  onRestore,
  onDelete,
  busyId,
}: QuarantinePanelProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  return (
    <section className="border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0D0D0D]">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-neutral-200 dark:border-neutral-800">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-black dark:text-white">
            Quarantine Vault
          </h2>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
            Isolated payloads stored safely in a non-executable local vault. Files are never quarantined or deleted without your instruction.
          </p>
        </div>
        <span className="font-mono text-xs tabular-nums text-neutral-600 dark:text-neutral-300">
          {items.length} isolated item(s)
        </span>
      </div>

      {items.length === 0 ? (
        <div className="p-12 text-center">
          <Lock className="w-6 h-6 mx-auto mb-3 text-neutral-400 dark:text-neutral-600" />
          <p className="text-sm font-medium text-black dark:text-white">
            Quarantine vault is empty
          </p>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 max-w-md mx-auto mt-1">
            When a scan detects malicious or suspicious files, they remain at their original pathway until you choose to open their location, quarantine them, or delete them from the summary report.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-neutral-800 text-[11px] font-medium text-neutral-500 dark:text-neutral-400 bg-neutral-50 dark:bg-[#0A0A0A]">
                <th className="py-2.5 px-4 font-medium">File</th>
                <th className="py-2.5 px-4 font-medium">Original Pathway</th>
                <th className="py-2.5 px-4 font-medium">Detection Signature</th>
                <th className="py-2.5 px-4 font-medium text-right">Size</th>
                <th className="py-2.5 px-4 font-medium">Quarantined</th>
                <th className="py-2.5 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-900 text-xs">
              {items.map((item) => {
                const isBusy = busyId === item.id;
                const confirming = confirmDeleteId === item.id;
                return (
                  <tr
                    key={item.id}
                    className="hover:bg-neutral-50 dark:hover:bg-neutral-900/50 transition-colors"
                  >
                    <td className="py-3 px-4 font-mono font-medium text-black dark:text-white whitespace-nowrap">
                      {item.fileName}
                    </td>
                    <td
                      className="py-3 px-4 font-mono text-[11px] text-neutral-600 dark:text-neutral-300 max-w-[300px] truncate"
                      title={item.originalPath}
                    >
                      {item.originalPath}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-mono text-[11px] text-black dark:text-white">
                        {item.signature}
                      </div>
                      <div className="font-mono text-[10px] text-neutral-400 dark:text-neutral-500">
                        {item.severity.toUpperCase()} · SHA256 {item.sha256.slice(0, 12)}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-right text-neutral-600 dark:text-neutral-300 whitespace-nowrap">
                      {formatBytes(item.sizeBytes)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                      {formatTime(item.quarantinedAt)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void onRestore(item.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-neutral-300 dark:border-neutral-700 text-black dark:text-white hover:bg-neutral-100 dark:hover:bg-neutral-900 disabled:opacity-40 transition-colors cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Restore
                        </button>

                        {confirming ? (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setConfirmDeleteId(null);
                                void onDelete(item.id);
                              }}
                              className="px-2.5 py-1 text-[11px] font-medium bg-black text-white dark:bg-white dark:text-black hover:opacity-85 transition-opacity cursor-pointer"
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 text-[11px] font-medium border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white cursor-pointer"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteId(item.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-neutral-300 dark:border-neutral-700 text-black dark:text-white hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black disabled:opacity-40 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            Delete
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
