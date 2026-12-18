import {
  Check,
  Copy,
  Download,
  FileCode2,
  Hammer,
  Monitor,
  Terminal,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { SystemInfo } from '../types.ts';

interface ShortcutResponse {
  created: boolean;
  headless: boolean;
  platform: string;
  shortcutPath: string;
  targetPath: string;
  message: string;
}

interface BuildExeResponse {
  built: boolean;
  exePath: string;
  desktopExePath?: string;
  sizeBytes: number;
  method: string;
  downloadUrl: string;
  message: string;
}

interface PcShortcutPanelProps {
  systemInfo: SystemInfo | null;
  compact?: boolean;
}

export function PcShortcutPanel({ systemInfo, compact = false }: PcShortcutPanelProps) {
  const [projectDir, setProjectDir] = useState<string>(
    systemInfo?.workspaceDir || ''
  );
  const [creating, setCreating] = useState(false);
  const [buildingExe, setBuildingExe] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [createdPath, setCreatedPath] = useState<string | null>(null);
  const [builtExeInfo, setBuiltExeInfo] = useState<BuildExeResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);

  useEffect(() => {
    if (systemInfo?.workspaceDir && !projectDir) {
      setProjectDir(systemInfo.workspaceDir);
    }
  }, [systemInfo?.workspaceDir, projectDir]);

  const handleCreateDesktopShortcut = async () => {
    setCreating(true);
    setErrorMsg(null);
    setStatusMessage(null);
    setCreatedPath(null);

    try {
      const res = await fetch('/api/system/create-shortcut', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectDir: projectDir.trim() || undefined,
        }),
      });
      const data = (await res.json()) as ShortcutResponse & { error?: string };
      if (!res.ok) {
        setErrorMsg(data.error || 'Could not create desktop shortcut.');
      } else {
        setStatusMessage(data.message);
        if (data.created && data.shortcutPath) {
          setCreatedPath(data.shortcutPath);
        }
      }
    } catch {
      setErrorMsg('Failed to reach the local Vigil Eyes backend.');
    } finally {
      setCreating(false);
    }
  };

  const handleBuildExe = async () => {
    setBuildingExe(true);
    setErrorMsg(null);
    setStatusMessage(null);

    try {
      const res = await fetch('/api/system/build-exe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectDir: projectDir.trim() || undefined,
        }),
      });
      const data = (await res.json()) as BuildExeResponse & { error?: string };
      if (!res.ok) {
        setErrorMsg(data.error || 'Unable to build VigilEyes.exe.');
      } else {
        setBuiltExeInfo(data);
        setStatusMessage(data.message);
        setCreatedPath(data.desktopExePath || data.exePath);
      }
    } catch {
      setErrorMsg('Failed to compile VigilEyes.exe.');
    } finally {
      setBuildingExe(false);
    }
  };

  const buildDownloadUrl = (
    osTarget: 'python' | 'windows' | 'macos' | 'linux' | 'linux-desktop'
  ) => {
    const params = new URLSearchParams({ os: osTarget });
    const trimmed = projectDir.trim();
    if (trimmed) {
      params.set('projectDir', trimmed);
    }
    return `/api/system/shortcut-file?${params.toString()}`;
  };

  const handleCopyCommand = async () => {
    try {
      await navigator.clipboard.writeText('python vigil_eyes.py');
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 2000);
    } catch {
    }
  };

  const platformLabel =
    systemInfo?.platform === 'win32'
      ? 'Windows'
      : systemInfo?.platform === 'darwin'
        ? 'macOS'
        : systemInfo?.platform === 'linux'
          ? 'Linux'
          : 'PC';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <Monitor className="w-4 h-4 text-black dark:text-white shrink-0" />
            <h2 className="text-base font-semibold tracking-tight text-black dark:text-white">
              Run Locally on PC — Python (.py) &amp; Executable (.exe)
            </h2>
            <span className="font-mono text-[11px] uppercase text-neutral-500 dark:text-neutral-400">
              · {platformLabel}
            </span>
          </div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1 max-w-2xl">
            Run Vigil Eyes as a standalone Python launcher (<code className="font-mono">vigil_eyes.py</code>), compile a Windows <code className="font-mono">VigilEyes.exe</code>, or create a Desktop shortcut.
          </p>
        </div>

        <button
          type="button"
          disabled={creating}
          onClick={() => void handleCreateDesktopShortcut()}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold border border-neutral-300 dark:border-neutral-700 text-black dark:text-white hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black disabled:opacity-45 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Monitor className="w-3.5 h-3.5" />
          {creating ? 'Creating...' : 'Create Desktop Shortcut'}
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <a
          href={buildDownloadUrl('python')}
          download="vigil_eyes.py"
          className="flex items-center justify-between gap-3 px-4 py-3 border border-black dark:border-white bg-black text-white dark:bg-white dark:text-black hover:opacity-85 transition-opacity"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <FileCode2 className="w-4 h-4 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold">Download Python Launcher (.py)</div>
              <div className="font-mono text-[11px] opacity-80 truncate">
                vigil_eyes.py · Windows / macOS / Linux
              </div>
            </div>
          </div>
          <Download className="w-4 h-4 shrink-0" />
        </a>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={buildingExe}
            onClick={() => void handleBuildExe()}
            className="flex-1 flex items-center justify-between gap-3 px-4 py-3 border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#141414] text-black dark:text-white hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black disabled:opacity-45 transition-colors text-left cursor-pointer"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Hammer className="w-4 h-4 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-semibold">
                  {buildingExe ? 'Compiling VigilEyes.exe...' : 'Build Windows Executable (.exe)'}
                </div>
                <div className="font-mono text-[11px] opacity-75 truncate">
                  {builtExeInfo
                    ? `Ready · ${(builtExeInfo.sizeBytes / (1024 * 1024) >= 1
                        ? `${Math.round(builtExeInfo.sizeBytes / (1024 * 1024))} MB`
                        : `${Math.max(1, Math.round(builtExeInfo.sizeBytes / 1024))} KB`)}`
                    : 'Builds dist-exe/VigilEyes.exe'}
                </div>
              </div>
            </div>
          </button>

          {builtExeInfo?.built && (
            <a
              href={builtExeInfo.downloadUrl}
              download="VigilEyes.exe"
              className="inline-flex items-center gap-1.5 px-3.5 py-3 text-xs font-semibold bg-black text-white dark:bg-white dark:text-black hover:opacity-85 transition-opacity whitespace-nowrap shrink-0"
              title="Download compiled VigilEyes.exe"
            >
              <Download className="w-3.5 h-3.5" />
              .exe
            </a>
          )}
        </div>
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor={compact ? 'modal-project-dir' : 'settings-project-dir'}
          className="block text-[11px] font-medium text-neutral-600 dark:text-neutral-400"
        >
          Local Vigil Eyes Folder Path (leave blank to auto-detect from the .py or .exe location)
        </label>
        <input
          id={compact ? 'modal-project-dir' : 'settings-project-dir'}
          type="text"
          value={projectDir}
          onChange={(e) => setProjectDir(e.target.value)}
          placeholder="e.g. C:\\Users\\You\\VigilEyes or leave blank"
          className="w-full px-3 py-2 text-xs font-mono border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#080808] text-black dark:text-white placeholder:text-neutral-400 focus:outline-none focus:border-black dark:focus:border-white"
        />
      </div>

      {errorMsg && (
        <div className="px-3.5 py-2.5 border border-black dark:border-white bg-neutral-100 dark:bg-neutral-900 text-xs font-mono text-black dark:text-white">
          {errorMsg}
        </div>
      )}

      {statusMessage && (
        <div className="px-3.5 py-2.5 border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#080808] text-xs space-y-1">
          <div className="font-medium text-black dark:text-white">
            {statusMessage}
          </div>
          {createdPath && (
            <div className="font-mono text-[11px] text-neutral-600 dark:text-neutral-300 break-all">
              {createdPath}
            </div>
          )}
        </div>
      )}

      <div className="space-y-2">
        <div className="text-[11px] font-medium text-neutral-600 dark:text-neutral-400">
          Other OS Launch Scripts
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
          <a
            href={buildDownloadUrl('windows')}
            download="Launch Vigil Eyes.bat"
            className="inline-flex items-center justify-between gap-2 px-3 py-2 text-xs font-medium border border-neutral-300 dark:border-neutral-700 text-black dark:text-white hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black transition-colors"
          >
            <span>Windows (.bat)</span>
            <Download className="w-3.5 h-3.5 shrink-0" />
          </a>

          <a
            href={buildDownloadUrl('macos')}
            download="Launch Vigil Eyes.command"
            className="inline-flex items-center justify-between gap-2 px-3 py-2 text-xs font-medium border border-neutral-300 dark:border-neutral-700 text-black dark:text-white hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black transition-colors"
          >
            <span>macOS (.command)</span>
            <Download className="w-3.5 h-3.5 shrink-0" />
          </a>

          <a
            href={buildDownloadUrl('linux')}
            download="launch-vigil-eyes.sh"
            className="inline-flex items-center justify-between gap-2 px-3 py-2 text-xs font-medium border border-neutral-300 dark:border-neutral-700 text-black dark:text-white hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black transition-colors"
          >
            <span>Linux (.sh)</span>
            <Download className="w-3.5 h-3.5 shrink-0" />
          </a>

          <a
            href={buildDownloadUrl('linux-desktop')}
            download="vigil-eyes.desktop"
            className="inline-flex items-center justify-between gap-2 px-3 py-2 text-xs font-medium border border-neutral-300 dark:border-neutral-700 text-black dark:text-white hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black transition-colors"
          >
            <span>Linux (.desktop)</span>
            <Download className="w-3.5 h-3.5 shrink-0" />
          </a>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-neutral-200 dark:border-neutral-800 text-xs">
        <div className="flex flex-wrap items-center gap-2 text-neutral-500 dark:text-neutral-400">
          <Terminal className="w-3.5 h-3.5 shrink-0" />
          <span>Run:</span>
          <code className="font-mono text-black dark:text-white bg-neutral-100 dark:bg-neutral-900 px-1.5 py-0.5 border border-neutral-200 dark:border-neutral-800">
            python vigil_eyes.py
          </code>
          <span>· Build EXE:</span>
          <code className="font-mono text-black dark:text-white bg-neutral-100 dark:bg-neutral-900 px-1.5 py-0.5 border border-neutral-200 dark:border-neutral-800">
            python vigil_eyes.py --build-exe
          </code>
        </div>
        <button
          type="button"
          onClick={() => void handleCopyCommand()}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:border-black dark:hover:border-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {copiedCmd ? (
            <>
              <Check className="w-3 h-3" />
              Copied
            </>
          ) : (
            <>
              <Copy className="w-3 h-3" />
              Copy Command
            </>
          )}
        </button>
      </div>
    </div>
  );
}
