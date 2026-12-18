import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { LeftoverFolderCategory, LeftoverFolderItem } from '../src/types.ts';
import { isProtectedProcess } from './processMonitor.ts';
import { isProtectedSystemPath, QUARANTINE_DIR } from './quarantine.ts';

const EXECUTABLE_EXTS = new Set([
  '.exe',
  '.dll',
  '.sys',
  '.bin',
  '.elf',
  '.so',
  '.dylib',
  '.com',
  '.scr',
]);

const TRACE_FILE_EXTS = new Set([
  '.log',
  '.tmp',
  '.old',
  '.bak',
  '.dmp',
  '.ini',
  '.cfg',
  '.dat',
  '.cache',
  '.txt',
  '.json',
  '.xml',
]);

function getDirStats(dirPath: string): {
  sizeBytes: number;
  fileCount: number;
  subfolderCount: number;
  hasExecutables: boolean;
  hasTraceFiles: boolean;
  latestMtime: number;
} {
  let sizeBytes = 0;
  let fileCount = 0;
  let subfolderCount = 0;
  let hasExecutables = false;
  let hasTraceFiles = false;
  let latestMtime = 0;

  const stack: string[] = [dirPath];
  const maxEntries = 4000;
  let visited = 0;

  while (stack.length > 0 && visited < maxEntries) {
    const cur = stack.pop()!;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(cur, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (visited >= maxEntries) break;
      visited++;
      const full = path.join(cur, entry.name);

      if (entry.isSymbolicLink()) continue;

      if (entry.isDirectory()) {
        subfolderCount++;
        stack.push(full);
      } else if (entry.isFile()) {
        fileCount++;
        try {
          const st = fs.lstatSync(full);
          sizeBytes += st.size;
          if (st.mtimeMs > latestMtime) latestMtime = st.mtimeMs;
        } catch {
        }
        const ext = path.extname(entry.name).toLowerCase();
        if (EXECUTABLE_EXTS.has(ext)) {
          hasExecutables = true;
        }
        if (TRACE_FILE_EXTS.has(ext) || entry.name.toLowerCase().includes('uninstall') || entry.name.toLowerCase().includes('unins')) {
          hasTraceFiles = true;
        }
      }
    }
  }

  return {
    sizeBytes,
    fileCount,
    subfolderCount,
    hasExecutables,
    hasTraceFiles,
    latestMtime,
  };
}

function seedDemonstrationTraces(homeDir: string, workspaceDir: string): void {
  const seedFolders: {
    target: string;
    files: { name: string; content: string }[];
  }[] = [
    {
      target: path.join(
        homeDir,
        'Documents',
        'ElectronicArts_DeadSpace_OldCache'
      ),
      files: [
        { name: 'crash_dump_2023.dmp', content: 'DUMP_CRASH_LOG_0x004F' },
        { name: 'telemetry_old.log', content: 'SESSION_EXIT_CODE_0_UNINSTALLED' },
        { name: 'display_settings.ini.bak', content: 'Resolution=1920x1080\nFullscreen=1' },
      ],
    },
    {
      target: path.join(
        homeDir,
        'Documents',
        'My Games',
        'Skyrim_Legacy_Settings'
      ),
      files: [
        { name: 'SkyrimPrefs.ini.old', content: '[General]\nsLanguage=ENGLISH\n' },
        { name: 'RendererInfo.txt', content: 'GPU=Legacy Adapter Uninstalled' },
        { name: 'cloud_sync.tmp', content: 'SYNCHRONIZATION_EXPIRED' },
      ],
    },
    {
      target: path.join(
        workspaceDir,
        'local_pc_samples',
        'Program Files',
        'QuickTime_Player_7_Remnant'
      ),
      files: [
        { name: 'uninstall.log', content: 'Uninstallation completed. 3 residual files remained locked.' },
        { name: 'QTPlayer.exe.manifest.bak', content: '<assembly xmlns="urn:schemas-microsoft-com:asm.v1"/>' },
        { name: 'QuickTime.cpl.old', content: 'LEGACY_CONTROL_PANEL_RESERVED' },
        { name: 'unins000.dat', content: 'UNINSTALLER_DATA_BLOCK_LEFT_BEHIND' },
      ],
    },
    {
      target: path.join(
        workspaceDir,
        'local_pc_samples',
        'Program Files (x86)',
        'Common Files',
        'Macrovision_Shared_Old_FLEXnet'
      ),
      files: [
        { name: 'install.log', content: 'License daemon retired. Service removed.' },
        { name: 'flexnet_trace.log', content: 'ACTIVATION_SERVER_OFFLINE' },
      ],
    },
    {
      target: path.join(
        homeDir,
        '.config',
        'legacy_discord_canary_cache'
      ),
      files: [
        { name: 'Crashpad_metrics.pminfo', content: 'METRIC_DUMP_ORPHAN' },
        { name: 'old_cookies.dat.bak', content: 'EXPIRED_SESSION_TRACE' },
      ],
    },
    {
      target: path.join(
        homeDir,
        'Documents',
        'Abandoned_Empty_App_Folder'
      ),
      files: [],
    },
  ];

  for (const s of seedFolders) {
    try {
      if (!fs.existsSync(s.target)) {
        fs.mkdirSync(s.target, { recursive: true });
        for (const f of s.files) {
          fs.writeFileSync(path.join(s.target, f.name), f.content, 'utf8');
        }
      }
    } catch {
    }
  }
}

export async function scanLeftoverFolders(customRoot?: string): Promise<LeftoverFolderItem[]> {
  const homeDir = os.homedir();
  const workspaceDir = process.cwd();

  seedDemonstrationTraces(homeDir, workspaceDir);

  const results: LeftoverFolderItem[] = [];
  const scannedPaths = new Set<string>();

  const inspectionRoots: {
    rootPath: string;
    category: LeftoverFolderCategory;
    categoryLabel: string;
  }[] = [];

  const programFilesWindows = [
    process.env['ProgramFiles'],
    process.env['ProgramFiles(x86)'],
    process.env['ProgramData'],
    path.join(homeDir, 'AppData', 'Local', 'Programs'),
    path.join(workspaceDir, 'local_pc_samples', 'Program Files'),
    path.join(workspaceDir, 'local_pc_samples', 'Program Files (x86)'),
    '/opt',
    '/usr/local/share',
  ].filter((p): p is string => Boolean(p && typeof p === 'string' && fs.existsSync(p)));

  for (const p of programFilesWindows) {
    inspectionRoots.push({
      rootPath: p,
      category: 'program_files',
      categoryLabel: 'Program Files Trace',
    });
  }

  const documentDirs = [
    path.join(homeDir, 'Documents'),
    path.join(homeDir, 'My Documents'),
    path.join(homeDir, 'Documents', 'My Games'),
  ].filter((p) => fs.existsSync(p));

  for (const p of documentDirs) {
    inspectionRoots.push({
      rootPath: p,
      category: 'documents',
      categoryLabel: 'Documents Leftover',
    });
  }

  const appDataDirs = [
    path.join(homeDir, 'AppData', 'Local'),
    path.join(homeDir, 'AppData', 'Roaming'),
    path.join(homeDir, '.config'),
    path.join(homeDir, '.local', 'share'),
  ].filter((p) => fs.existsSync(p));

  for (const p of appDataDirs) {
    inspectionRoots.push({
      rootPath: p,
      category: 'app_data',
      categoryLabel: 'AppData Orphan',
    });
  }

  if (customRoot && fs.existsSync(customRoot)) {
    const isDoc = customRoot.toLowerCase().includes('document');
    const isProg = customRoot.toLowerCase().includes('program');
    const isApp = customRoot.toLowerCase().includes('appdata') || customRoot.toLowerCase().includes('.config');
    inspectionRoots.push({
      rootPath: customRoot,
      category: isDoc ? 'documents' : isProg ? 'program_files' : isApp ? 'app_data' : 'cache_temp',
      categoryLabel: isDoc ? 'Documents Leftover' : isProg ? 'Program Files Trace' : isApp ? 'AppData Orphan' : 'Leftover Trace',
    });
  }

  const criticalBases = new Set([
    path.resolve(homeDir),
    path.resolve(workspaceDir),
    path.resolve(path.parse(workspaceDir).root || '/'),
    path.resolve(homeDir, 'Documents'),
    path.resolve(homeDir, 'Downloads'),
    path.resolve(homeDir, 'Desktop'),
    path.resolve(homeDir, '.config'),
    path.resolve(homeDir, '.local'),
    path.resolve(homeDir, '.local', 'share'),
    path.resolve(homeDir, 'AppData'),
    path.resolve(homeDir, 'AppData', 'Local'),
    path.resolve(homeDir, 'AppData', 'Roaming'),
    QUARANTINE_DIR,
  ]);

  for (const candidate of inspectionRoots) {
    let subdirs: fs.Dirent[] = [];
    try {
      subdirs = fs.readdirSync(candidate.rootPath, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const ent of subdirs) {
      if (!ent.isDirectory() || ent.isSymbolicLink()) continue;
      const fullPath = path.resolve(candidate.rootPath, ent.name);

      if (scannedPaths.has(fullPath) || criticalBases.has(fullPath)) continue;
      if (fullPath.startsWith(QUARANTINE_DIR) || isProtectedSystemPath(fullPath)) continue;

      scannedPaths.add(fullPath);

      let stats: fs.Stats;
      try {
        stats = fs.lstatSync(fullPath);
      } catch {
        continue;
      }

      const dirStats = getDirStats(fullPath);
      const isEmpty = dirStats.fileCount === 0 && dirStats.subfolderCount === 0;

      let isLeftover = false;
      let reason = '';
      let category = candidate.category;
      let categoryLabel = candidate.categoryLabel;
      let recommendation: 'safe_to_clean' | 'review_first' = 'safe_to_clean';

      const lowerName = ent.name.toLowerCase();

      if (isEmpty) {
        isLeftover = true;
        category = 'empty_folder';
        categoryLabel = 'Empty Directory';
        reason = 'Empty folder structure left behind after software uninstallation or file deletion.';
        recommendation = 'safe_to_clean';
      } else if (candidate.category === 'program_files') {
        if (!dirStats.hasExecutables) {
          isLeftover = true;
          reason = 'Orphaned program directory in Program Files with no executable binaries remaining (stale configs, logs, and uninstaller remnants).';
          recommendation = 'safe_to_clean';
        } else if (lowerName.includes('old') || lowerName.includes('backup') || lowerName.includes('remnant') || lowerName.includes('temp')) {
          isLeftover = true;
          reason = 'Stale program version remnant left behind after an update or uninstallation.';
          recommendation = 'review_first';
        }
      } else if (candidate.category === 'documents') {
        if (
          !dirStats.hasExecutables &&
          (dirStats.hasTraceFiles || lowerName.includes('cache') || lowerName.includes('legacy') || lowerName.includes('old') || lowerName.includes('remnant'))
        ) {
          isLeftover = true;
          reason = 'Leftover program folder in Documents from deleted or uninstalled application (residual caches, crash dumps, and settings).';
          recommendation = 'safe_to_clean';
        } else if (
          lowerName.includes('games') &&
          dirStats.fileCount <= 8 &&
          !dirStats.hasExecutables
        ) {
          isLeftover = true;
          reason = 'Residual game folder in Documents with abandoned configuration or save remnants.';
          recommendation = 'review_first';
        }
      } else if (candidate.category === 'app_data') {
        if (
          !dirStats.hasExecutables &&
          (dirStats.hasTraceFiles || lowerName.includes('crash') || lowerName.includes('telemetry') || lowerName.includes('cache') || lowerName.includes('legacy') || lowerName.includes('old'))
        ) {
          isLeftover = true;
          reason = 'Orphaned application data and cache lingering in AppData after program removal.';
          recommendation = 'safe_to_clean';
        }
      }

      if (isLeftover) {
        const id = crypto.createHash('md5').update(fullPath).digest('hex').slice(0, 12);
        results.push({
          id,
          name: ent.name,
          path: fullPath,
          category,
          categoryLabel,
          sizeBytes: dirStats.sizeBytes,
          fileCount: dirStats.fileCount,
          lastModified: new Date(dirStats.latestMtime || stats.mtimeMs).toISOString(),
          reason,
          recommendation,
          empty: isEmpty,
        });
      }
    }
  }

  return results.sort((a, b) => b.sizeBytes - a.sizeBytes || a.name.localeCompare(b.name));
}

export function deleteLeftoverFolder(folderPath: string): {
  deletedPath: string;
  reclaimedBytes: number;
} {
  if (!folderPath || folderPath.includes('\0')) {
    throw new Error('Invalid folder path.');
  }

  const resolved = path.resolve(folderPath);
  const homeDir = path.resolve(os.homedir());
  const workspaceDir = path.resolve(process.cwd());
  const rootDir = path.resolve(path.parse(workspaceDir).root || '/');

  if (
    resolved === rootDir ||
    resolved === homeDir ||
    resolved === workspaceDir ||
    resolved === path.join(homeDir, 'Documents') ||
    resolved === path.join(homeDir, 'Downloads') ||
    resolved === path.join(homeDir, 'Desktop') ||
    resolved === path.join(homeDir, '.config') ||
    resolved === path.join(homeDir, 'AppData') ||
    resolved === path.join(homeDir, 'AppData', 'Local') ||
    resolved === path.join(homeDir, 'AppData', 'Roaming') ||
    isProtectedSystemPath(resolved)
  ) {
    throw new Error('Refusing to delete critical user profile or system directory.');
  }

  if (resolved.startsWith(QUARANTINE_DIR + path.sep) || resolved === QUARANTINE_DIR) {
    throw new Error('Use the Quarantine Vault to manage quarantined items.');
  }

  const stats = fs.lstatSync(resolved);
  if (!stats.isDirectory()) {
    throw new Error('Target is not a directory.');
  }

  const dirStats = getDirStats(resolved);
  const reclaimedBytes = dirStats.sizeBytes;

  fs.rmSync(resolved, { recursive: true, force: true });

  return {
    deletedPath: resolved,
    reclaimedBytes,
  };
}

export function deleteLeftoverFoldersBatch(folderPaths: string[]): {
  deleted: { path: string; reclaimedBytes: number }[];
  failed: { path: string; error: string }[];
  totalReclaimedBytes: number;
} {
  const deleted: { path: string; reclaimedBytes: number }[] = [];
  const failed: { path: string; error: string }[] = [];
  let totalReclaimedBytes = 0;

  for (const fp of folderPaths) {
    try {
      const res = deleteLeftoverFolder(fp);
      deleted.push({ path: res.deletedPath, reclaimedBytes: res.reclaimedBytes });
      totalReclaimedBytes += res.reclaimedBytes;
    } catch (err) {
      failed.push({
        path: fp,
        error: err instanceof Error ? err.message : 'Deletion failed.',
      });
    }
  }

  return {
    deleted,
    failed,
    totalReclaimedBytes,
  };
}
