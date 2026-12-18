import {
  Check,
  Copy,
  ExternalLink,
  FileWarning,
  FlaskConical,
  FolderOpen,
  Heart,
  Monitor,
  Pause,
  Play,
  Square,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { CloseAppsModal } from './components/CloseAppsModal.tsx';
import { FileTree } from './components/FileTree.tsx';
import { LogsPanel } from './components/LogsPanel.tsx';
import { PathRevealModal, type PathRevealInfo } from './components/PathRevealModal.tsx';
import { PcShortcutModal } from './components/PcShortcutModal.tsx';
import { ProcessMonitor } from './components/ProcessMonitor.tsx';
import { QuarantinePanel } from './components/QuarantinePanel.tsx';
import { SettingsPanel } from './components/SettingsPanel.tsx';
import { StorageManager } from './components/StorageManager.tsx';
import { SummaryReport } from './components/SummaryReport.tsx';
import {
  DEFAULT_SCAN_SOUND_ID,
  pickRandomScanSound,
  SCAN_SOUNDS,
  type ScanSoundOption,
} from './constants/sounds.ts';
import {
  DEFAULT_CUSTOM_COLORS,
  DEFAULT_THEME_SETTINGS,
  deriveBorderHex,
  MAX_BORDER_ROUNDNESS,
  type ThemePresetId,
  type ThemeSettings,
} from './constants/theme.ts';
import type {
  DetectedThreat,
  LogEntry,
  ProcessInfo,
  QuarantineItem,
  ScanMode,
  ScanProgressState,
  ScanSummaryReport,
  SystemInfo,
} from './types.ts';
import { formatBytes, formatDuration } from './utils/format.ts';

type ActiveTab =
  | 'dashboard'
  | 'storage'
  | 'processes'
  | 'quarantine'
  | 'report'
  | 'settings';

const INITIAL_PROGRESS: ScanProgressState = {
  scanId: null,
  status: 'idle',
  mode: 'full',
  targetPath: '',
  currentPath: 'Ready to scan local files and active OS processes.',
  filesDiscovered: 0,
  filesScanned: 0,
  bytesScanned: 0,
  processesScanned: 0,
  threatsFound: 0,
  startedAt: null,
  elapsedMs: 0,
  percent: 0,
};

export default function App() {
  const [themeSettings, setThemeSettings] = useState<ThemeSettings>(() => {
    try {
      const savedTheme = localStorage.getItem('vigil-eyes-theme-settings');
      if (savedTheme) {
        const parsed = JSON.parse(savedTheme) as Partial<ThemeSettings> & {
          preset?: string;
        };
        const validPresets: ThemePresetId[] = [
          'obsidian',
          'pure',
          'carbon',
          'custom',
        ];
        const safePreset: ThemePresetId = validPresets.includes(
          parsed.preset as ThemePresetId
        )
          ? (parsed.preset as ThemePresetId)
          : 'obsidian';
        const rawRoundness = Number(parsed.borderRoundness);
        const safeRoundness = Number.isFinite(rawRoundness)
          ? Math.max(0, Math.min(MAX_BORDER_ROUNDNESS, Math.round(rawRoundness)))
          : DEFAULT_THEME_SETTINGS.borderRoundness;
        const rawDim = Number(parsed.customBackgroundDim);
        const safeDim = Number.isFinite(rawDim)
          ? Math.max(0, Math.min(0.85, rawDim))
          : DEFAULT_THEME_SETTINGS.customBackgroundDim;
        const rawBlur = Number(parsed.customBackgroundBlur);
        const safeBlur = Number.isFinite(rawBlur)
          ? Math.max(0, Math.min(24, Math.round(rawBlur)))
          : DEFAULT_THEME_SETTINGS.customBackgroundBlur;
        const safeCustomBgImage =
          typeof parsed.customBackgroundImage === 'string' &&
          parsed.customBackgroundImage.startsWith('data:image/')
            ? parsed.customBackgroundImage
            : null;
        return {
          ...DEFAULT_THEME_SETTINGS,
          ...parsed,
          preset: safePreset,
          motion: parsed.motion === 'fast' ? 'fast' : 'smooth',
          borderRoundness: safeRoundness,
          customBackgroundImage: safeCustomBgImage,
          customBackgroundDim: safeDim,
          customBackgroundBlur: safeBlur,
          customColors: {
            ...DEFAULT_CUSTOM_COLORS,
            ...(parsed.customColors ?? {}),
          },
        };
      }
      const legacy = localStorage.getItem('monolith-theme');
      return {
        ...DEFAULT_THEME_SETTINGS,
        darkMode: legacy ? legacy === 'dark' : true,
      };
    } catch {
      return DEFAULT_THEME_SETTINGS;
    }
  });

  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [systemInfo, setSystemInfo] = useState<SystemInfo | null>(null);
  const [targetPath, setTargetPath] = useState<string>('');
  const [scanMode, setScanMode] = useState<ScanMode>('full');
  const [progress, setProgress] = useState<ScanProgressState>(INITIAL_PROGRESS);
  const [detections, setDetections] = useState<DetectedThreat[]>([]);
  const [processes, setProcesses] = useState<ProcessInfo[]>([]);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [quarantineItems, setQuarantineItems] = useState<QuarantineItem[]>([]);
  const [reports, setReports] = useState<ScanSummaryReport[]>([]);
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);

  const [treeRefreshSignal, setTreeRefreshSignal] = useState<number>(0);
  const [pathReveal, setPathReveal] = useState<PathRevealInfo | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [customSounds, setCustomSounds] = useState<ScanSoundOption[]>(() => {
    try {
      const raw = localStorage.getItem('vigil-eyes-custom-sounds');
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (s): s is ScanSoundOption =>
          Boolean(s) &&
          typeof s.id === 'string' &&
          typeof s.label === 'string' &&
          typeof s.fileName === 'string' &&
          typeof s.src === 'string' &&
          s.src.startsWith('data:audio/')
      );
    } catch {
      return [];
    }
  });

  const allSounds = useMemo(
    () => [...SCAN_SOUNDS, ...customSounds],
    [customSounds]
  );

  const [selectedSoundId, setSelectedSoundId] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('vigil-eyes-scan-sound');
      if (!saved) return DEFAULT_SCAN_SOUND_ID;
      if (SCAN_SOUNDS.some((s) => s.id === saved)) return saved;
      const rawCustom = localStorage.getItem('vigil-eyes-custom-sounds');
      if (rawCustom) {
        const parsed = JSON.parse(rawCustom);
        if (
          Array.isArray(parsed) &&
          parsed.some((s) => s && s.id === saved)
        ) {
          return saved;
        }
      }
      return DEFAULT_SCAN_SOUND_ID;
    } catch {
      return DEFAULT_SCAN_SOUND_ID;
    }
  });

  const [surpriseSound, setSurpriseSound] = useState<boolean>(() => {
    try {
      return localStorage.getItem('vigil-eyes-scan-sound-surprise') === 'true';
    } catch {
      return false;
    }
  });

  const [playingSoundId, setPlayingSoundId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const soundConfigRef = useRef({ selectedSoundId, surpriseSound, customSounds });

  const [excludedFolders, setExcludedFolders] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('vigil-eyes-excluded-folders');
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed)
        ? parsed.filter((v): v is string => typeof v === 'string')
        : [];
    } catch {
      return [];
    }
  });

  const [fastScan, setFastScan] = useState<boolean>(() => {
    try {
      return localStorage.getItem('vigil-eyes-fast-scan') === 'true';
    } catch {
      return false;
    }
  });

  const [closeAppsModalOpen, setCloseAppsModalOpen] = useState<boolean>(false);
  const [pcShortcutModalOpen, setPcShortcutModalOpen] = useState<boolean>(false);
  const [donateModalOpen, setDonateModalOpen] = useState<boolean>(false);
  const [donateLinkCopied, setDonateLinkCopied] = useState<boolean>(false);
  const [personalVersion, setPersonalVersion] = useState<boolean>(() => {
    try {
      return localStorage.getItem('vigil-eyes-personal-version') === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (!donateModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDonateModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [donateModalOpen]);

  useEffect(() => {
    try {
      localStorage.setItem(
        'vigil-eyes-excluded-folders',
        JSON.stringify(excludedFolders)
      );
      localStorage.setItem('vigil-eyes-fast-scan', String(fastScan));
    } catch {
    }
    void fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ excludedFolders, fastScan }),
    }).catch(() => {
    });
  }, [excludedFolders, fastScan]);

  useEffect(() => {
    soundConfigRef.current = { selectedSoundId, surpriseSound, customSounds };
    try {
      localStorage.setItem('vigil-eyes-scan-sound', selectedSoundId);
      localStorage.setItem(
        'vigil-eyes-scan-sound-surprise',
        String(surpriseSound)
      );
    } catch {
    }
  }, [selectedSoundId, surpriseSound, customSounds]);

  const stopAudioPreview = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    setPlayingSoundId(null);
  }, []);

  const playSoundOption = useCallback(
    (sound: ScanSoundOption) => {
      stopAudioPreview();
      try {
        const audio = new Audio(sound.src);
        audioRef.current = audio;
        setPlayingSoundId(sound.id);
        audio.onended = () => {
          if (audioRef.current === audio) {
            audioRef.current = null;
            setPlayingSoundId(null);
          }
        };
        audio.onerror = () => {
          if (audioRef.current === audio) {
            audioRef.current = null;
            setPlayingSoundId(null);
          }
        };
        void audio.play().catch(() => {
          setPlayingSoundId(null);
        });
      } catch {
        setPlayingSoundId(null);
      }
    },
    [stopAudioPreview]
  );

  useLayoutEffect(() => {
    const root = document.documentElement;
    if (themeSettings.darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.setAttribute('data-theme-preset', themeSettings.preset);
    root.setAttribute('data-motion-mode', themeSettings.motion);

    const roundness = Math.max(
      0,
      Math.min(MAX_BORDER_ROUNDNESS, themeSettings.borderRoundness)
    );
    const isAppleUi = roundness >= MAX_BORDER_ROUNDNESS;
    root.setAttribute('data-apple-ui', isAppleUi ? 'true' : 'false');
    root.style.setProperty('--ve-radius-card', `${roundness}px`);
    root.style.setProperty(
      '--ve-radius-control',
      `${Math.round(roundness * 0.55)}px`
    );
    root.style.setProperty(
      '--ve-radius-thumb',
      `${Math.max(0, Math.round(roundness * 0.45))}px`
    );
    root.style.setProperty(
      '--ve-radius-pill',
      isAppleUi ? '9999px' : `${Math.round(roundness * 0.55)}px`
    );

    const activeBg = themeSettings.darkMode
      ? themeSettings.customColors.darkBg
      : themeSettings.customColors.lightBg;
    const activeCard = themeSettings.darkMode
      ? themeSettings.customColors.darkCard
      : themeSettings.customColors.lightCard;
    root.style.setProperty('--ve-custom-bg', activeBg);
    root.style.setProperty('--ve-custom-card', activeCard);
    root.style.setProperty(
      '--ve-custom-border',
      deriveBorderHex(activeCard, themeSettings.darkMode)
    );

    if (themeSettings.customBackgroundImage) {
      root.setAttribute('data-custom-bg', 'true');
      root.style.setProperty(
        '--ve-bg-image',
        `url("${themeSettings.customBackgroundImage}")`
      );
    } else {
      root.removeAttribute('data-custom-bg');
      root.style.removeProperty('--ve-bg-image');
    }
    root.style.setProperty(
      '--ve-bg-dim',
      String(
        Math.max(0, Math.min(0.85, themeSettings.customBackgroundDim ?? 0.45))
      )
    );
    root.style.setProperty(
      '--ve-bg-blur',
      `${Math.max(0, Math.min(24, themeSettings.customBackgroundBlur ?? 0))}px`
    );

    try {
      localStorage.setItem(
        'monolith-theme',
        themeSettings.darkMode ? 'dark' : 'light'
      );
      localStorage.setItem(
        'vigil-eyes-theme-settings',
        JSON.stringify(themeSettings)
      );
    } catch {
    }
  }, [themeSettings]);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
  }, []);

  const handleUploadCustomSound = useCallback(
    (file: File) => {
      const isAudioMime = file.type.startsWith('audio/');
      const isAudioExt = /\.(mp3|wav|ogg|m4a|aac|flac|webm|opus)$/i.test(
        file.name
      );
      if (!isAudioMime && !isAudioExt) {
        showNotice('Please select a valid audio file (MP3, WAV, OGG, M4A).');
        return;
      }
      if (file.size > 2.5 * 1024 * 1024) {
        showNotice(
          'Sound file must be 2.5 MB or smaller to save inside your browser.'
        );
        return;
      }

      const reader = new FileReader();
      reader.onload = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        if (!result.startsWith('data:audio/')) {
          showNotice('Could not read the selected audio file.');
          return;
        }
        const rawName = file.name.replace(/\.[^/.]+$/, '').trim() || 'Custom Sound';
        const cleanLabel = rawName.slice(0, 36);
        const newOption: ScanSoundOption = {
          id: `custom_${Date.now()}`,
          label: cleanLabel,
          fileName: file.name,
          src: result,
        };
        setCustomSounds((prev) => {
          const next = [...prev, newOption];
          try {
            localStorage.setItem(
              'vigil-eyes-custom-sounds',
              JSON.stringify(next)
            );
            setSurpriseSound(false);
            setSelectedSoundId(newOption.id);
            showNotice(`Added notification sound "${cleanLabel}".`);
            return next;
          } catch {
            showNotice(
              'Browser storage limit reached. Try removing an older custom sound or using a smaller clip.'
            );
            return prev;
          }
        });
      };
      reader.onerror = () => {
        showNotice('Failed to read the selected audio file.');
      };
      reader.readAsDataURL(file);
    },
    [showNotice]
  );

  const handleDeleteCustomSound = useCallback(
    (id: string) => {
      if (playingSoundId === id) {
        stopAudioPreview();
      }
      setCustomSounds((prev) => {
        const next = prev.filter((s) => s.id !== id);
        try {
          localStorage.setItem('vigil-eyes-custom-sounds', JSON.stringify(next));
        } catch {
        }
        return next;
      });
      setSelectedSoundId((prevId) =>
        prevId === id ? DEFAULT_SCAN_SOUND_ID : prevId
      );
      showNotice('Removed custom notification sound.');
    },
    [playingSoundId, stopAudioPreview, showNotice]
  );

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 4500);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    fetch('/api/system')
      .then((res) => res.json())
      .then((data: SystemInfo) => {
        setSystemInfo(data);
        setTargetPath((prev) => prev || data.workspaceDir);
      })
      .catch(() => {
      });
  }, []);

  useEffect(() => {
    const es = new EventSource('/api/scan/stream');

    es.addEventListener('snapshot', (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data);
        if (data.progress) {
          setProgress(data.progress);
          if (data.progress.targetPath) {
            setTargetPath((prev) => prev || data.progress.targetPath);
          }
        }
        if (Array.isArray(data.detections)) setDetections(data.detections);
        if (Array.isArray(data.processes)) setProcesses(data.processes);
        if (Array.isArray(data.logs)) setLogs(data.logs);
        if (Array.isArray(data.quarantine)) setQuarantineItems(data.quarantine);
        if (Array.isArray(data.reports)) setReports(data.reports);
      } catch {
      }
    });

    es.addEventListener('progress', (ev) => {
      try {
        const nextProgress: ScanProgressState = JSON.parse(
          (ev as MessageEvent).data
        );
        setProgress(nextProgress);
      } catch {
      }
    });

    es.addEventListener('detection', (ev) => {
      try {
        const threat: DetectedThreat = JSON.parse((ev as MessageEvent).data);
        setDetections((prev) =>
          prev.some((d) => d.id === threat.id) ? prev : [threat, ...prev]
        );
      } catch {
      }
    });

    es.addEventListener('log', (ev) => {
      try {
        const entry: LogEntry = JSON.parse((ev as MessageEvent).data);
        setLogs((prev) => [entry, ...prev].slice(0, 400));
      } catch {
      }
    });

    es.addEventListener('processes', (ev) => {
      try {
        const list: ProcessInfo[] = JSON.parse((ev as MessageEvent).data);
        setProcesses(list);
      } catch {
      }
    });

    es.addEventListener('completed', (ev) => {
      try {
        const report: ScanSummaryReport = JSON.parse((ev as MessageEvent).data);
        setReports((prev) => [report, ...prev.filter((r) => r.scanId !== report.scanId)]);
        setSelectedReportId(report.scanId);
        setTreeRefreshSignal((n) => n + 1);

        if (report.status === 'completed') {
          const cfg = soundConfigRef.current;
          const combined = [...SCAN_SOUNDS, ...cfg.customSounds];
          const soundToPlay = cfg.surpriseSound
            ? pickRandomScanSound(undefined, cfg.customSounds)
            : combined.find((s) => s.id === cfg.selectedSoundId) ||
              SCAN_SOUNDS[0];
          playSoundOption(soundToPlay);
        }
      } catch {
      }
    });

    return () => {
      es.close();
    };
  }, [playSoundOption]);

  const detectedPathsSet = useMemo(() => {
    const set = new Set<string>();
    for (const d of detections) {
      if (d.source === 'file' && d.actionState === 'unhandled') {
        set.add(d.path);
      }
    }
    return set;
  }, [detections]);

  const unhandledDetections = useMemo(
    () => detections.filter((d) => d.actionState === 'unhandled'),
    [detections]
  );

  const handlePrimaryScanAction = async () => {
    if (progress.status === 'scanning') {
      const res = await fetch('/api/scan/pause', { method: 'POST' });
      const data = await res.json();
      setProgress(data);
      return;
    }

    if (progress.status === 'paused') {
      const res = await fetch('/api/scan/resume', { method: 'POST' });
      const data = await res.json();
      setProgress(data);
      return;
    }

    const res = await fetch('/api/scan/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        targetPath: targetPath || systemInfo?.workspaceDir || '',
        mode: scanMode,
        excludedFolders,
        fastScan,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      showNotice(data.error || 'Unable to start scan.');
      return;
    }
    setDetections([]);
    setProgress(data);
  };

  const handleStopScan = async () => {
    const res = await fetch('/api/scan/stop', { method: 'POST' });
    const data = await res.json();
    setProgress(data);
  };

  const handleOpenLocation = async (filePath: string) => {
    try {
      const res = await fetch('/api/fs/open-location', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: filePath }),
      });
      const data: PathRevealInfo = await res.json();
      setPathReveal(data);
    } catch {
      showNotice('Unable to resolve file location.');
    }
  };

  const handleCreateTestSample = async () => {
    try {
      const res = await fetch('/api/fs/create-test-sample', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetDir: targetPath }),
      });
      const data = await res.json();
      if (!res.ok) {
        showNotice(data.error || 'Could not create test sample.');
        return;
      }
      setTreeRefreshSignal((n) => n + 1);
      showNotice(`Created EICAR test sample at ${data.path}. Run scan to detect.`);
    } catch {
      showNotice('Failed to create test sample.');
    }
  };

  const handleRefreshProcesses = async () => {
    try {
      const res = await fetch('/api/processes');
      const data = await res.json();
      if (Array.isArray(data.processes)) {
        setProcesses(data.processes);
      }
    } catch {
    }
  };

  const handleClearLogs = async () => {
    const res = await fetch('/api/logs/clear', { method: 'POST' });
    const data = await res.json();
    if (Array.isArray(data.logs)) setLogs(data.logs);
  };

  const handleQuarantineThreat = async (threat: DetectedThreat) => {
    setBusyId(threat.id);
    try {
      const res = await fetch('/api/quarantine/add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          path: threat.path,
          signature: threat.signature,
          severity: threat.severity,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showNotice(data.error || 'Quarantine failed.');
        return;
      }
      if (Array.isArray(data.items)) setQuarantineItems(data.items);
      setTreeRefreshSignal((n) => n + 1);
      showNotice(`Moved ${threat.name} into quarantine vault.`);
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteThreat = async (threat: DetectedThreat) => {
    setBusyId(threat.id);
    try {
      const res = await fetch('/api/files/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: threat.path }),
      });
      const data = await res.json();
      if (!res.ok) {
        showNotice(data.error || 'Delete failed.');
        return;
      }
      setTreeRefreshSignal((n) => n + 1);
      showNotice(`Deleted ${threat.name} from disk.`);
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteBatchThreats = async (threats: DetectedThreat[]) => {
    if (threats.length === 0) return;
    try {
      const res = await fetch('/api/files/delete-batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paths: threats.map((t) => t.path) }),
      });
      const data = await res.json();
      if (!res.ok) {
        showNotice(data.error || 'Batch delete failed.');
        return;
      }
      setTreeRefreshSignal((n) => n + 1);
      const deletedCount = Array.isArray(data.deleted) ? data.deleted.length : 0;
      const failedCount = Array.isArray(data.failed) ? data.failed.length : 0;
      showNotice(
        failedCount > 0
          ? `Deleted ${deletedCount} file(s); ${failedCount} could not be deleted.`
          : `Deleted ${deletedCount} selected file(s) from disk.`
      );
    } catch {
      showNotice('Batch delete failed.');
    }
  };

  const handleRestoreQuarantine = async (id: string) => {
    setBusyId(id);
    try {
      const res = await fetch('/api/quarantine/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      const data = await res.json();
      if (!res.ok) {
        showNotice(data.error || 'Restore failed.');
        return;
      }
      if (Array.isArray(data.items)) setQuarantineItems(data.items);
      setTreeRefreshSignal((n) => n + 1);
      showNotice(`Restored ${data.restored.fileName} to original path.`);
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteQuarantine = async (id: string) => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/quarantine/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) {
        showNotice(data.error || 'Deletion failed.');
        return;
      }
      if (Array.isArray(data.items)) setQuarantineItems(data.items);
      showNotice(`Permanently removed ${data.deleted.fileName} from vault.`);
    } finally {
      setBusyId(null);
    }
  };

  const navRef = useRef<HTMLElement | null>(null);
  const navBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const scanModeWrapRef = useRef<HTMLDivElement | null>(null);
  const scanModeBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useLayoutEffect(() => {
    const updateNavIndicator = () => {
      const nav = navRef.current;
      const btn = navBtnRefs.current[activeTab];
      if (!nav || !btn) return;
      nav.style.setProperty('--ve-nav-x', `${btn.offsetLeft}px`);
      nav.style.setProperty('--ve-nav-w', `${btn.offsetWidth}px`);
    };
    updateNavIndicator();
    window.addEventListener('resize', updateNavIndicator);
    return () => window.removeEventListener('resize', updateNavIndicator);
  }, [
    activeTab,
    quarantineItems.length,
    reports.length,
  ]);

  useLayoutEffect(() => {
    const updateScanModeIndicator = () => {
      const wrap = scanModeWrapRef.current;
      const btn = scanModeBtnRefs.current[scanMode];
      if (!wrap || !btn) return;
      wrap.style.setProperty('--ve-slide-x', `${btn.offsetLeft}px`);
      wrap.style.setProperty('--ve-slide-w', `${btn.offsetWidth}px`);
    };
    updateScanModeIndicator();
    window.addEventListener('resize', updateScanModeIndicator);
    return () => window.removeEventListener('resize', updateScanModeIndicator);
  }, [scanMode]);

  const isScanning = progress.status === 'scanning';
  const isPaused = progress.status === 'paused';
  const isActive = isScanning || isPaused;

  return (
    <div className="ve-app-root min-h-screen bg-[#FAFAFA] dark:bg-[#080808] text-black dark:text-white transition-colors duration-150">
      <header className="sticky top-0 z-30 border-b border-neutral-200 dark:border-neutral-800 bg-white/80 dark:bg-[#0D0D0D]/80 backdrop-blur-xl">
        <div className="max-w-[1440px] mx-auto px-6 h-20 flex items-center justify-between gap-8">
          <div className="inline-flex items-center gap-3.5 whitespace-nowrap shrink-0">
            <a
              href="#dashboard"
              onClick={(e) => {
                e.preventDefault();
                setActiveTab('dashboard');
              }}
              aria-label="Go to Dashboard"
              className="inline-flex items-center shrink-0"
            >
              <img
                src="/assets/reqassets/New_Project_25_8CFB172__1__736f72aa.png"
                alt="Vigil Eyes logo"
                className="w-14 h-14 object-contain grayscale invert dark:invert-0 shrink-0"
              />
            </a>
            {!personalVersion && (
              <button
                type="button"
                onClick={() => setDonateModalOpen(true)}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold border border-black dark:border-white bg-black text-white dark:bg-white dark:text-black hover:opacity-85 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Heart className="w-3.5 h-3.5" />
                Donate
              </button>
            )}
          </div>

          <nav
            ref={navRef}
            aria-label="Primary sections"
            className="relative flex items-center gap-7 overflow-x-auto h-20"
          >
            {(
              [
                ['dashboard', 'Dashboard'],
                ['storage', 'Storage'],
                ['processes', 'Processes'],
                ['quarantine', 'Quarantine'],
                ['report', 'Report'],
                ['settings', 'Settings'],
              ] as const
            ).map(([key, label]) => {
              const active = activeTab === key;
              return (
                <button
                  key={key}
                  ref={(el) => {
                    navBtnRefs.current[key] = el;
                  }}
                  type="button"
                  onClick={() => setActiveTab(key)}
                  className={`h-full inline-flex items-center text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'text-black dark:text-white'
                      : 'text-neutral-500 dark:text-neutral-400 hover:text-black dark:hover:text-white'
                  }`}
                >
                  {label}
                  {key === 'quarantine' && quarantineItems.length > 0 && (
                    <span className="ml-1.5 font-mono text-[11px] tabular-nums">
                      ({quarantineItems.length})
                    </span>
                  )}
                  {key === 'report' && reports.length > 0 && (
                    <span className="ml-1.5 font-mono text-[11px] tabular-nums">
                      ({reports.length})
                    </span>
                  )}
                </button>
              );
            })}
            <span
              aria-hidden="true"
              className="ve-nav-indicator pointer-events-none absolute bottom-0 left-0 h-0.5 bg-black dark:bg-white"
            />
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => void handlePrimaryScanAction()}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold bg-black text-white dark:bg-white dark:text-black hover:opacity-85 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isScanning ? (
                <>
                  <Pause className="w-3.5 h-3.5" />
                  Pause Scan
                </>
              ) : isPaused ? (
                <>
                  <Play className="w-3.5 h-3.5" />
                  Resume Scan
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" />
                  Start Scan
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-[1440px] mx-auto px-6 py-6 space-y-6">
        <section className="border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0D0D0D] p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
            <label htmlFor="target-path-input" className="sr-only">
              Scan target directory path
            </label>
            <input
              id="target-path-input"
              type="text"
              value={targetPath}
              onChange={(e) => setTargetPath(e.target.value)}
              disabled={isActive}
              placeholder="Enter local directory path to scan..."
              className="flex-1 min-w-[220px] px-3 py-2 text-xs font-mono border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#080808] text-black dark:text-white placeholder:text-neutral-400 focus:outline-none focus:border-black dark:focus:border-white disabled:opacity-60"
            />

            <div
              ref={scanModeWrapRef}
              className="relative flex items-center border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0A0A0A] p-0.5 shrink-0 overflow-hidden"
            >
              <span
                aria-hidden="true"
                className="ve-pos-indicator pointer-events-none absolute inset-y-0.5 left-0 bg-black dark:bg-white"
              />
              {(
                [
                  ['full', 'Full Scan'],
                  ['quick', 'Quick Scan'],
                  ['processes', 'Processes Only'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  ref={(el) => {
                    scanModeBtnRefs.current[mode] = el;
                  }}
                  type="button"
                  disabled={isActive}
                  onClick={() => setScanMode(mode)}
                  className={`relative z-10 px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed ${
                    scanMode === mode
                      ? 'text-white dark:text-black'
                      : 'text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isActive && (
              <button
                type="button"
                onClick={() => void handleStopScan()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-neutral-300 dark:border-neutral-700 text-black dark:text-white hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Square className="w-3 h-3" />
                Stop Scan
              </button>
            )}

            <button
              type="button"
              onClick={() => setPcShortcutModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:border-black dark:hover:border-white hover:text-black dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="Create a desktop shortcut or download a launcher to run Vigil Eyes locally on your PC"
            >
              <Monitor className="w-3.5 h-3.5" />
              PC Shortcut
            </button>

            <button
              type="button"
              onClick={() => void handleCreateTestSample()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:border-black dark:hover:border-white hover:text-black dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="Creates a harmless EICAR standard antivirus test file to verify non-destructive detection"
            >
              <FlaskConical className="w-3.5 h-3.5" />
              Test Sample
            </button>
          </div>
        </section>

        {notice && (
          <div className="flex items-center justify-between gap-4 px-4 py-2.5 border border-black dark:border-white bg-white dark:bg-[#0D0D0D] text-xs font-mono">
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="p-0.5 hover:opacity-70 cursor-pointer"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <section className="border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0D0D0D]">
          <div className="p-5 space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-4">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2.5">
                  <h1 className="text-lg font-display font-semibold tracking-tight text-black dark:text-white">
                    {isScanning
                      ? 'Scanning Local Files & Running Processes'
                      : isPaused
                        ? 'Scan Paused'
                        : progress.status === 'completed'
                          ? 'Scan Complete'
                          : progress.status === 'stopped'
                            ? 'Scan Stopped'
                            : 'Local Endpoint Protection'}
                  </h1>
                  <span className="font-mono text-xs uppercase text-neutral-500 dark:text-neutral-400">
                    {progress.status}
                  </span>
                </div>
                <p
                  className="text-xs font-mono text-neutral-500 dark:text-neutral-400 truncate mt-1"
                  title={progress.currentPath}
                >
                  {progress.currentPath}
                </p>
              </div>

              <div className="flex items-baseline gap-4 shrink-0">
                {(progress.status === 'completed' ||
                  progress.status === 'stopped') &&
                  reports.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('report')}
                      className="px-3 py-1.5 text-xs font-medium bg-black text-white dark:bg-white dark:text-black hover:opacity-85 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      View Summary Report
                    </button>
                  )}
                <span className="text-3xl font-display font-semibold font-mono tabular-nums text-black dark:text-white">
                  {progress.percent}%
                </span>
              </div>
            </div>

            <div
              role="progressbar"
              aria-valuenow={progress.percent}
              aria-valuemin={0}
              aria-valuemax={100}
              className="w-full h-2 bg-neutral-200 dark:bg-neutral-800 overflow-hidden"
            >
              <div
                className="ve-progress-fill h-full bg-black dark:bg-white"
                style={{ width: `${progress.percent}%` }}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 border-t border-neutral-200 dark:border-neutral-800 divide-y lg:divide-y-0 lg:divide-x divide-neutral-200 dark:divide-neutral-800">
            <div className="px-5 py-3">
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                Files Scanned
              </div>
              <div className="text-base font-mono font-semibold tabular-nums text-black dark:text-white mt-0.5">
                {progress.filesScanned.toLocaleString()}
                <span className="text-xs font-normal text-neutral-400 dark:text-neutral-500 ml-1.5">
                  ({formatBytes(progress.bytesScanned)})
                </span>
              </div>
            </div>

            <div className="px-5 py-3">
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                Active Processes Checked
              </div>
              <div className="text-base font-mono font-semibold tabular-nums text-black dark:text-white mt-0.5">
                {processes.length.toLocaleString()}
              </div>
            </div>

            <div className="px-5 py-3">
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                Threats Detected
              </div>
              <div className="text-base font-mono font-semibold tabular-nums text-black dark:text-white mt-0.5">
                {unhandledDetections.length}
                <span className="text-xs font-normal text-neutral-400 dark:text-neutral-500 ml-1.5">
                  active · {detections.length} total
                </span>
              </div>
            </div>

            <div className="px-5 py-3">
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                Elapsed Time
              </div>
              <div className="text-base font-mono font-semibold tabular-nums text-black dark:text-white mt-0.5">
                {formatDuration(progress.elapsedMs)}
              </div>
            </div>
          </div>
        </section>

        <div key={activeTab} className="ve-tab-panel">
        {activeTab === 'dashboard' && (
          <div className="space-y-6">
            {detections.length > 0 && (
              <section className="border border-black dark:border-white bg-white dark:bg-[#0D0D0D]">
                <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-b border-neutral-200 dark:border-neutral-800">
                  <div className="flex items-center gap-2">
                    <FileWarning className="w-4 h-4 text-black dark:text-white" />
                    <h2 className="text-sm font-semibold text-black dark:text-white">
                      Detected Threats — Manual Review Required
                    </h2>
                  </div>
                  <span className="text-xs font-mono text-neutral-500 dark:text-neutral-400">
                    Files are never auto-deleted. Open location to delete yourself or review in Report.
                  </span>
                </div>

                <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
                  {detections.slice(0, 5).map((threat) => (
                    <div
                      key={threat.id}
                      className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-black dark:text-white">
                            {threat.name}
                          </span>
                          <span className="text-neutral-400">·</span>
                          <span className="font-mono text-[11px] uppercase font-semibold">
                            {threat.severity}
                          </span>
                          <span className="text-neutral-400">·</span>
                          <span className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                            {threat.signature}
                          </span>
                          {threat.actionState !== 'unhandled' && (
                            <>
                              <span className="text-neutral-400">·</span>
                              <span className="font-mono text-[11px] uppercase underline">
                                {threat.actionState}
                              </span>
                            </>
                          )}
                        </div>
                        <div
                          className="font-mono text-[11px] text-neutral-600 dark:text-neutral-300 truncate"
                          title={threat.path}
                        >
                          {threat.path}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={threat.actionState === 'deleted'}
                          onClick={() => void handleOpenLocation(threat.path)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-neutral-300 dark:border-neutral-700 text-black dark:text-white hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black disabled:opacity-35 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <FolderOpen className="w-3.5 h-3.5" />
                          Open Location
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveTab('report')}
                          className="px-3 py-1.5 text-xs font-medium bg-black text-white dark:bg-white dark:text-black hover:opacity-85 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Manage in Report
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              <div className="lg:col-span-5 lg:relative">
                <FileTree
                  targetPath={targetPath || systemInfo?.workspaceDir || ''}
                  onSelectTargetPath={(newPath) => setTargetPath(newPath)}
                  onOpenLocation={(p) => void handleOpenLocation(p)}
                  quickPaths={systemInfo?.quickPaths || []}
                  refreshSignal={treeRefreshSignal}
                  liveCurrentPath={progress.currentPath}
                  isScanning={isActive}
                  detectedPaths={detectedPathsSet}
                />
              </div>

              <div className="lg:col-span-7 space-y-6">
                <ProcessMonitor
                  processes={processes}
                  onRefresh={() => void handleRefreshProcesses()}
                  onOpenLocation={(p) => void handleOpenLocation(p)}
                  compact
                />

                <LogsPanel
                  logs={logs}
                  onClear={() => void handleClearLogs()}
                  onOpenLocation={(p) => void handleOpenLocation(p)}
                />
              </div>
            </div>

            {(progress.status === 'completed' ||
              progress.status === 'stopped') &&
              reports.length > 0 && (
                <SummaryReport
                  reports={reports}
                  selectedReportId={selectedReportId}
                  onSelectReport={(id) => setSelectedReportId(id)}
                  onOpenLocation={(p) => void handleOpenLocation(p)}
                  onQuarantineThreat={handleQuarantineThreat}
                  onDeleteThreat={handleDeleteThreat}
                  onDeleteBatchThreats={handleDeleteBatchThreats}
                  busyThreatId={busyId}
                  onNotice={showNotice}
                />
              )}
          </div>
        )}

        {activeTab === 'storage' && (
          <StorageManager
            targetPath={targetPath || systemInfo?.workspaceDir || ''}
            quickPaths={systemInfo?.quickPaths || []}
            liveCurrentPath={progress.currentPath}
            isScanning={isActive}
            detectedPaths={detectedPathsSet}
            refreshSignal={treeRefreshSignal}
            onSelectTargetPath={(newPath) => setTargetPath(newPath)}
            onOpenLocation={(p) => void handleOpenLocation(p)}
            onNotice={(msg) => {
              showNotice(msg);
              setTreeRefreshSignal((n) => n + 1);
            }}
          />
        )}

        {activeTab === 'processes' && (
          <ProcessMonitor
            processes={processes}
            onRefresh={() => void handleRefreshProcesses()}
            onOpenLocation={(p) => void handleOpenLocation(p)}
          />
        )}

        {activeTab === 'quarantine' && (
          <QuarantinePanel
            items={quarantineItems}
            onRestore={handleRestoreQuarantine}
            onDelete={handleDeleteQuarantine}
            busyId={busyId}
          />
        )}

        {activeTab === 'report' && (
          <SummaryReport
            reports={reports}
            selectedReportId={selectedReportId}
            onSelectReport={(id) => setSelectedReportId(id)}
            onOpenLocation={(p) => void handleOpenLocation(p)}
            onQuarantineThreat={handleQuarantineThreat}
            onDeleteThreat={handleDeleteThreat}
            onDeleteBatchThreats={handleDeleteBatchThreats}
            busyThreatId={busyId}
            onNotice={showNotice}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsPanel
            selectedSoundId={selectedSoundId}
            customSounds={customSounds}
            surpriseMode={surpriseSound}
            playingSoundId={playingSoundId}
            onSelectSound={(id) => {
              setSurpriseSound(false);
              setSelectedSoundId(id);
            }}
            onUploadCustomSound={handleUploadCustomSound}
            onDeleteCustomSound={handleDeleteCustomSound}
            onToggleSurprise={() => {
              stopAudioPreview();
              setSurpriseSound((prev) => !prev);
            }}
            onPreviewSound={(explicitSound) => {
              if (explicitSound) {
                playSoundOption(explicitSound);
                return;
              }
              if (surpriseSound) {
                const picked = pickRandomScanSound(undefined, customSounds);
                playSoundOption(picked);
                return;
              }
              const active =
                allSounds.find((s) => s.id === selectedSoundId) ||
                SCAN_SOUNDS[0];
              playSoundOption(active);
            }}
            onStopPreview={stopAudioPreview}
            excludedFolders={excludedFolders}
            onAddExcludedFolder={(folder) => {
              const trimmed = folder.trim();
              if (!trimmed) return;
              setExcludedFolders((prev) =>
                prev.some((f) => f.toLowerCase() === trimmed.toLowerCase())
                  ? prev
                  : [...prev, trimmed]
              );
            }}
            onRemoveExcludedFolder={(folder) => {
              setExcludedFolders((prev) => prev.filter((f) => f !== folder));
            }}
            fastScan={fastScan}
            onToggleFastScan={() => {
              setFastScan((prev) => {
                const next = !prev;
                if (next) {
                  void handleRefreshProcesses();
                  setCloseAppsModalOpen(true);
                }
                return next;
              });
            }}
            onOpenCloseAppsPopup={() => {
              void handleRefreshProcesses();
              setCloseAppsModalOpen(true);
            }}
            theme={themeSettings}
            onToggleDarkMode={() =>
              setThemeSettings((prev) => ({
                ...prev,
                darkMode: !prev.darkMode,
              }))
            }
            onUpdateTheme={(patch) =>
              setThemeSettings((prev) => ({ ...prev, ...patch }))
            }
            onResetTheme={() => setThemeSettings(DEFAULT_THEME_SETTINGS)}
            personalVersion={personalVersion}
            onUnlockPersonalVersion={() => {
              setPersonalVersion(true);
              setDonateModalOpen(false);
              try {
                localStorage.setItem('vigil-eyes-personal-version', 'true');
              } catch {
              }
            }}
            onResetPersonalVersion={() => {
              setPersonalVersion(false);
              try {
                localStorage.removeItem('vigil-eyes-personal-version');
              } catch {
              }
            }}
            onNotice={showNotice}
          />
        )}
        </div>
      </main>

      <PathRevealModal info={pathReveal} onClose={() => setPathReveal(null)} />

      <PcShortcutModal
        open={pcShortcutModalOpen}
        systemInfo={systemInfo}
        onClose={() => setPcShortcutModalOpen(false)}
      />

      <CloseAppsModal
        open={closeAppsModalOpen}
        processes={processes}
        onRefresh={handleRefreshProcesses}
        onTerminatePids={async (pids) => {
          try {
            const res = await fetch('/api/processes/terminate', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ pids }),
            });
            const data = await res.json();
            if (!res.ok) {
              return {
                terminatedCount: 0,
                failedCount: pids.length,
                error: data.error || 'Unable to close apps.',
              };
            }
            if (Array.isArray(data.processes)) {
              setProcesses(data.processes);
            }
            return {
              terminatedCount: Array.isArray(data.terminated)
                ? data.terminated.length
                : 0,
              failedCount: Array.isArray(data.failed) ? data.failed.length : 0,
            };
          } catch {
            return {
              terminatedCount: 0,
              failedCount: pids.length,
              error: 'Failed to communicate with local process manager.',
            };
          }
        }}
        onClose={() => setCloseAppsModalOpen(false)}
      />

      {!personalVersion && (
        <div
          className="ve-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
          data-open={donateModalOpen ? 'true' : 'false'}
        role="dialog"
        aria-modal="true"
        aria-hidden={!donateModalOpen}
        aria-labelledby="donate-modal-title"
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            setDonateModalOpen(false);
          }
        }}
      >
        <div className="ve-modal-card w-full max-w-md border border-black dark:border-white bg-white dark:bg-[#0D0D0D] text-black dark:text-white shadow-2xl">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-neutral-200 dark:border-neutral-800">
            <div className="flex items-center gap-2.5">
              <img
                src="/assets/reqassets/download_83abdc56.png"
                alt="WizTree logo"
                className="w-5 h-5 object-contain shrink-0"
              />
              <span
                id="donate-modal-title"
                className="font-mono text-xs uppercase tracking-wider font-semibold"
              >
                Support WizTree
              </span>
            </div>
            <button
              type="button"
              onClick={() => setDonateModalOpen(false)}
              aria-label="Close donation popup"
              tabIndex={donateModalOpen ? 0 : -1}
              className="p-1 text-neutral-500 hover:text-black dark:hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 space-y-4">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0A0A0A] flex items-center justify-center shrink-0 p-2">
                <img
                  src="/assets/reqassets/download_83abdc56.png"
                  alt="WizTree icon"
                  className="w-full h-full object-contain"
                />
              </div>
              <p className="text-sm font-medium leading-relaxed text-black dark:text-white">
                This software is heavily inspired by{' '}
                <span className="font-semibold">WizTree</span>, and you should
                support them!
              </p>
            </div>

            <p className="text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
              WizTree is a remarkably fast disk space analyzer built by
              Antibody Software. If you enjoy using the storage analyzer and
              treemap features here, consider donating to support their
              original work.
            </p>

            <div className="flex items-center justify-between gap-2 p-2.5 border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0A0A0A]">
              <span className="font-mono text-[11px] text-neutral-700 dark:text-neutral-300 truncate select-all">
                https:
              </span>
              <button
                type="button"
                tabIndex={donateModalOpen ? 0 : -1}
                onClick={() => {
                  void navigator.clipboard
                    .writeText('https://antibody-software.com/wiztreedonate')
                    .then(() => {
                      setDonateLinkCopied(true);
                      setTimeout(() => setDonateLinkCopied(false), 1800);
                    })
                    .catch(() => {});
                }}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-mono border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:border-black dark:hover:border-white hover:text-black dark:hover:text-white transition-colors shrink-0 cursor-pointer"
              >
                {donateLinkCopied ? (
                  <>
                    <Check className="w-3 h-3" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    Copy
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0A0A0A]">
            <button
              type="button"
              tabIndex={donateModalOpen ? 0 : -1}
              onClick={() => setDonateModalOpen(false)}
              className="px-4 py-2 text-xs font-medium border border-neutral-300 dark:border-neutral-700 text-black dark:text-white hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors cursor-pointer"
            >
              Close
            </button>
            <a
              href="https://antibody-software.com/wiztreedonate"
              target="_blank"
              rel="noopener noreferrer"
              tabIndex={donateModalOpen ? 0 : -1}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-black text-white dark:bg-white dark:text-black hover:opacity-85 transition-opacity whitespace-nowrap"
            >
              Visit WizTree Donate
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
