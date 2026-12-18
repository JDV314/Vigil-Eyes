import { execFile } from 'child_process';
import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import type { FileTreeNode, ScanMode, SystemInfo } from './src/types.ts';
import {
  isProtectedProcess,
  terminateProcessesByPid,
} from './server/processMonitor.ts';
import {
  deleteDetectedFile,
  deleteQuarantineItem,
  isProtectedSystemPath,
  listQuarantineItems,
  QUARANTINE_DIR,
  quarantineFile,
  restoreQuarantineItem,
} from './server/quarantine.ts';
import {
  buildWindowsExeOnPC,
  createDesktopShortcutOnPC,
  getBuiltExePath,
  getShortcutDownloadPayload,
  type ShortcutPlatform,
} from './server/shortcut.ts';
import {
  deleteLeftoverFolder,
  deleteLeftoverFoldersBatch,
  scanLeftoverFolders,
} from './server/leftovers.ts';
import { analyzeStorage, deleteStorageItem } from './server/storage.ts';
import { scanner } from './server/scanner.ts';

const PORT = Number(process.env.PORT) || 3000;

function getSystemInfo(): SystemInfo {
  const homeDir = os.homedir();
  const workspaceDir = process.cwd();
  const rootPath = path.parse(workspaceDir).root || '/';

  const quickPaths: { label: string; path: string }[] = [
    { label: 'Workspace', path: workspaceDir },
    { label: 'Home', path: homeDir },
    { label: 'Temp', path: os.tmpdir() },
    { label: rootPath === '/' ? 'Root (/)' : `Drive (${rootPath})`, path: rootPath },
  ];

  const downloads = path.join(homeDir, 'Downloads');
  if (fs.existsSync(downloads)) {
    quickPaths.splice(2, 0, { label: 'Downloads', path: downloads });
  }

  return {
    platform: os.platform(),
    hostname: os.hostname(),
    arch: os.arch(),
    homeDir,
    workspaceDir,
    rootPath,
    quickPaths,
  };
}

function computeDirectorySize(dirPath: string): number {
  let totalBytes = 0;
  let visitedEntries = 0;
  const maxEntries = 12000;
  const stack: string[] = [dirPath];
  const skipDirs = new Set(['/proc', '/sys', '/dev', '/run', QUARANTINE_DIR]);

  while (stack.length > 0 && visitedEntries < maxEntries) {
    const current = stack.pop()!;
    if (skipDirs.has(current)) continue;

    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (visitedEntries >= maxEntries) break;
      visitedEntries++;
      const childPath = path.join(current, entry.name);
      if (skipDirs.has(childPath) || entry.isSymbolicLink()) continue;

      if (entry.isDirectory()) {
        stack.push(childPath);
      } else if (entry.isFile()) {
        try {
          totalBytes += fs.lstatSync(childPath).size;
        } catch {
        }
      }
    }
  }

  return totalBytes;
}

function readDirectoryTree(rawDirPath: string): {
  currentPath: string;
  parentPath: string | null;
  nodes: FileTreeNode[];
} {
  if (rawDirPath.includes('\0')) {
    throw new Error('Invalid path.');
  }

  const target = path.resolve(rawDirPath || process.cwd());
  const stat = fs.lstatSync(target);
  if (!stat.isDirectory()) {
    throw new Error('Path is not a directory.');
  }

  const entries = fs.readdirSync(target, { withFileTypes: true });
  const nodes: FileTreeNode[] = [];

  for (const entry of entries) {
    const fullPath = path.join(target, entry.name);
    if (fullPath === QUARANTINE_DIR) continue;

    let size = 0;
    let modifiedAt = '';
    let isDir = entry.isDirectory();

    try {
      const st = fs.lstatSync(fullPath);
      modifiedAt = st.mtime.toISOString();
      if (entry.isSymbolicLink()) {
        isDir = false;
        size = st.size;
      } else if (isDir) {
        size = computeDirectorySize(fullPath);
      } else {
        size = st.size;
      }
    } catch {
      continue;
    }

    nodes.push({
      name: entry.name,
      path: fullPath,
      type: isDir ? 'directory' : 'file',
      size,
      modifiedAt,
      extension: isDir ? '' : path.extname(entry.name).toLowerCase(),
      scanState: isDir ? 'unscanned' : scanner.getFileState(fullPath),
      hasChildren: isDir,
    });
  }

  nodes.sort((a, b) => {
    if (a.type !== b.type) return a.type === 'directory' ? -1 : 1;
    return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
  });

  const parent = path.dirname(target);
  return {
    currentPath: target,
    parentPath: parent !== target ? parent : null,
    nodes: nodes.slice(0, 400),
  };
}

function openFileLocationOnOS(
  rawPath: string
): Promise<{
  opened: boolean;
  headless: boolean;
  directory: string;
  filePath: string;
  commandHint: string;
  message: string;
}> {
  return new Promise((resolve) => {
    if (!rawPath || rawPath.includes('\0')) {
      resolve({
        opened: false,
        headless: false,
        directory: '',
        filePath: '',
        commandHint: '',
        message: 'Invalid file path.',
      });
      return;
    }

    const resolved = path.resolve(rawPath);
    const exists = fs.existsSync(resolved);
    let directory = resolved;

    if (exists) {
      try {
        directory = fs.lstatSync(resolved).isDirectory()
          ? resolved
          : path.dirname(resolved);
      } catch {
        directory = path.dirname(resolved);
      }
    } else {
      directory = path.dirname(resolved);
    }

    const platform = os.platform();
    const commandHint =
      platform === 'win32'
        ? `explorer.exe /select,"${resolved}"`
        : platform === 'darwin'
          ? `open -R "${resolved}"`
          : `xdg-open "${directory}"`;

    if (platform === 'win32') {
      execFile('explorer.exe', [`/select,${resolved}`], { windowsHide: false }, (err) => {
        if (err) {
          resolve({
            opened: false,
            headless: false,
            directory,
            filePath: resolved,
            commandHint,
            message: 'Unable to invoke Windows Explorer; copy the path below to open manually.',
          });
        } else {
          resolve({
            opened: true,
            headless: false,
            directory,
            filePath: resolved,
            commandHint,
            message: 'Opened file location in Windows Explorer.',
          });
        }
      });
      return;
    }

    if (platform === 'darwin') {
      execFile('open', ['-R', resolved], (err) => {
        if (err) {
          resolve({
            opened: false,
            headless: false,
            directory,
            filePath: resolved,
            commandHint,
            message: 'Unable to invoke Finder; copy the path below to open manually.',
          });
        } else {
          resolve({
            opened: true,
            headless: false,
            directory,
            filePath: resolved,
            commandHint,
            message: 'Revealed file location in macOS Finder.',
          });
        }
      });
      return;
    }

    if (!process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) {
      resolve({
        opened: false,
        headless: true,
        directory,
        filePath: resolved,
        commandHint,
        message:
          'Headless environment detected (no desktop GUI). Use the exact pathway below to navigate and delete the file locally.',
      });
      return;
    }

    execFile('xdg-open', [directory], (err) => {
      if (err) {
        resolve({
          opened: false,
          headless: true,
          directory,
          filePath: resolved,
          commandHint,
          message:
            'Could not launch local file manager. Use the exact pathway below to open manually.',
        });
      } else {
        resolve({
          opened: true,
          headless: false,
          directory,
          filePath: resolved,
          commandHint,
          message: 'Opened containing directory in system file manager.',
        });
      }
    });
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  await scanner.refreshProcesses();

  setInterval(() => {
    const status = scanner.getProgress().status;
    if (status !== 'scanning') {
      void scanner.refreshProcesses();
    }
  }, 3000);

  app.get('/api/system', (_req, res) => {
    res.json(getSystemInfo());
  });

  app.post('/api/system/create-shortcut', async (req, res) => {
    try {
      const projectDir =
        typeof req.body?.projectDir === 'string'
          ? req.body.projectDir
          : undefined;
      const result = await createDesktopShortcutOnPC(projectDir);
      scanner.addLog(
        result.created ? 'action' : 'info',
        result.message,
        result.shortcutPath || result.targetPath
      );
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Unable to create desktop shortcut.',
      });
    }
  });

  app.get('/api/system/shortcut-file', (req, res) => {
    try {
      const rawOs = typeof req.query.os === 'string' ? req.query.os : 'python';
      const target: ShortcutPlatform =
        rawOs === 'python' ||
        rawOs === 'macos' ||
        rawOs === 'linux' ||
        rawOs === 'linux-desktop'
          ? rawOs
          : 'windows';
      const projectDir =
        typeof req.query.projectDir === 'string'
          ? req.query.projectDir
          : undefined;

      const payload = getShortcutDownloadPayload(target, projectDir);
      res.setHeader('Content-Type', payload.mimeType);
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${payload.filename}"`
      );
      res.send(payload.content);
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Unable to generate launcher file.',
      });
    }
  });

  app.post('/api/system/build-exe', async (req, res) => {
    try {
      const projectDir =
        typeof req.body?.projectDir === 'string'
          ? req.body.projectDir
          : undefined;
      const result = await buildWindowsExeOnPC(projectDir);
      scanner.addLog('action', result.message, result.exePath);
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Unable to build Windows executable.',
      });
    }
  });

  app.get('/api/system/download-exe', (_req, res) => {
    const exePath = getBuiltExePath();
    if (!exePath) {
      res.status(404).json({
        error: 'VigilEyes.exe has not been compiled yet. Build it first.',
      });
      return;
    }
    res.download(exePath, 'VigilEyes.exe');
  });

  app.get('/api/scan/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    sendEvent('snapshot', {
      ...scanner.getSnapshot(),
      logs: scanner.getLogs(),
      quarantine: listQuarantineItems(),
    });

    const onProgress = (data: unknown) => sendEvent('progress', data);
    const onDetection = (data: unknown) => sendEvent('detection', data);
    const onLog = (data: unknown) => sendEvent('log', data);
    const onProcesses = (data: unknown) => sendEvent('processes', data);
    const onCompleted = (data: unknown) => sendEvent('completed', data);
    const onState = (data: unknown) => sendEvent('snapshot', data);

    scanner.on('progress', onProgress);
    scanner.on('detection', onDetection);
    scanner.on('log', onLog);
    scanner.on('processes', onProcesses);
    scanner.on('completed', onCompleted);
    scanner.on('state', onState);

    const heartbeat = setInterval(() => {
      res.write(': heartbeat\n\n');
    }, 15000);

    req.on('close', () => {
      clearInterval(heartbeat);
      scanner.off('progress', onProgress);
      scanner.off('detection', onDetection);
      scanner.off('log', onLog);
      scanner.off('processes', onProcesses);
      scanner.off('completed', onCompleted);
      scanner.off('state', onState);
    });
  });

  app.get('/api/settings', (_req, res) => {
    res.json(scanner.getScanSettings());
  });

  app.post('/api/settings', (req, res) => {
    const excludedFolders = Array.isArray(req.body?.excludedFolders)
      ? req.body.excludedFolders
      : undefined;
    const fastScan =
      typeof req.body?.fastScan === 'boolean' ? req.body.fastScan : undefined;
    const updated = scanner.setScanSettings({ excludedFolders, fastScan });
    res.json(updated);
  });

  app.post('/api/scan/start', async (req, res) => {
    try {
      const targetPath =
        typeof req.body?.targetPath === 'string'
          ? req.body.targetPath
          : process.cwd();
      const mode: ScanMode =
        req.body?.mode === 'quick' ||
        req.body?.mode === 'processes' ||
        req.body?.mode === 'full'
          ? req.body.mode
          : 'full';
      if (
        Array.isArray(req.body?.excludedFolders) ||
        typeof req.body?.fastScan === 'boolean'
      ) {
        scanner.setScanSettings({
          excludedFolders: req.body?.excludedFolders,
          fastScan: req.body?.fastScan,
        });
      }
      const progress = await scanner.startScan(targetPath, mode);
      res.json(progress);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to start scan.',
      });
    }
  });

  app.post('/api/scan/pause', (_req, res) => {
    res.json(scanner.pause());
  });

  app.post('/api/scan/resume', (_req, res) => {
    res.json(scanner.resume());
  });

  app.post('/api/scan/stop', (_req, res) => {
    res.json(scanner.stop());
  });

  app.get('/api/processes', async (_req, res) => {
    const procs = await scanner.refreshProcesses();
    res.json({
      processes: procs.map((p) => ({
        ...p,
        canTerminate: !isProtectedProcess(p),
      })),
    });
  });

  app.post('/api/processes/terminate', async (req, res) => {
    const rawPids: unknown[] = Array.isArray(req.body?.pids)
      ? req.body.pids
      : [];
    const pids = rawPids
      .map((v: unknown) => Number(v))
      .filter((n: number) => Number.isInteger(n) && n > 1);

    if (pids.length === 0) {
      res.status(400).json({ error: 'No valid process IDs provided.' });
      return;
    }

    const result = await terminateProcessesByPid(pids);
    for (const closed of result.terminated) {
      scanner.addLog(
        'action',
        `Closed running app ${closed.name} (PID ${closed.pid}) to maximize scan performance.`
      );
    }
    const procs = await scanner.refreshProcesses();
    res.json({
      ...result,
      processes: procs.map((p) => ({
        ...p,
        canTerminate: !isProtectedProcess(p),
      })),
    });
  });

  app.get('/api/logs', (_req, res) => {
    res.json({ logs: scanner.getLogs() });
  });

  app.post('/api/logs/clear', (_req, res) => {
    scanner.clearLogs();
    res.json({ logs: scanner.getLogs() });
  });

  app.get('/api/fs/tree', (req, res) => {
    try {
      const dirPath =
        typeof req.query.path === 'string' ? req.query.path : process.cwd();
      const tree = readDirectoryTree(dirPath);
      res.json(tree);
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error ? err.message : 'Unable to read directory.',
      });
    }
  });

  app.get('/api/fs/storage', (req, res) => {
    try {
      const dirPath =
        typeof req.query.path === 'string' ? req.query.path : process.cwd();
      const analysis = analyzeStorage(dirPath);
      res.json(analysis);
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error ? err.message : 'Unable to analyze storage.',
      });
    }
  });

  app.post('/api/fs/delete-item', (req, res) => {
    try {
      const itemPath =
        typeof req.body?.path === 'string' ? req.body.path : '';
      const result = deleteStorageItem(itemPath);
      scanner.addLog(
        'action',
        `Storage Manager removed ${result.type} ${path.basename(result.deletedPath)}.`,
        result.deletedPath
      );
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Unable to delete storage item.',
      });
    }
  });

  app.get('/api/system/leftover-folders', async (req, res) => {
    try {
      const targetPath =
        typeof req.query.targetPath === 'string'
          ? req.query.targetPath
          : undefined;
      const folders = await scanLeftoverFolders(targetPath);
      res.json({ folders });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Unable to scan for leftover folders.',
      });
    }
  });

  app.post('/api/system/delete-leftover-folder', (req, res) => {
    try {
      const folderPath =
        typeof req.body?.path === 'string' ? req.body.path : '';
      const result = deleteLeftoverFolder(folderPath);
      scanner.addLog(
        'action',
        `Cleaned leftover program trace folder ${path.basename(result.deletedPath)}.`,
        result.deletedPath
      );
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Unable to delete leftover folder.',
      });
    }
  });

  app.post('/api/system/delete-leftovers-batch', (req, res) => {
    try {
      const rawPaths: unknown[] = Array.isArray(req.body?.paths)
        ? req.body.paths
        : [];
      const paths = rawPaths.filter(
        (p): p is string => typeof p === 'string' && p.length > 0
      );
      const result = deleteLeftoverFoldersBatch(paths);
      for (const d of result.deleted) {
        scanner.addLog(
          'action',
          `Cleaned leftover program trace folder ${path.basename(d.path)}.`,
          d.path
        );
      }
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Unable to batch clean leftover folders.',
      });
    }
  });

  app.post('/api/fs/open-location', async (req, res) => {
    const filePath =
      typeof req.body?.path === 'string' ? req.body.path : '';
    const result = await openFileLocationOnOS(filePath);
    scanner.addLog(
      'action',
      result.opened
        ? `Opened local folder for ${path.basename(result.filePath)}`
        : `Inspected pathway for ${path.basename(result.filePath || filePath)}`,
      result.filePath
    );
    res.json(result);
  });

  app.post('/api/fs/create-test-sample', (req, res) => {
    try {
      const baseDir =
        typeof req.body?.targetDir === 'string' &&
        fs.existsSync(path.resolve(req.body.targetDir))
          ? path.resolve(req.body.targetDir)
          : process.cwd();
      const sampleDir = path.join(baseDir, 'scan-samples');
      if (!fs.existsSync(sampleDir)) {
        fs.mkdirSync(sampleDir, { recursive: true });
      }
      const samplePath = path.join(sampleDir, 'eicar_test_sample.com');
      const eicarContent = [
        'X5O!P%@AP[4',
        '\\PZX54(P^)7CC)7}$',
        'EICAR-STANDARD-',
        'ANTIVIRUS-TEST-FILE!',
        '$H+H*',
      ].join('');
      fs.writeFileSync(samplePath, eicarContent, 'utf8');
      scanner.addLog(
        'info',
        'Created harmless EICAR standard antivirus test sample for verification.',
        samplePath
      );
      res.json({ path: samplePath, directory: sampleDir });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Unable to create test sample.',
      });
    }
  });

  app.get('/api/quarantine', (_req, res) => {
    res.json({ items: listQuarantineItems() });
  });

  app.post('/api/quarantine/add', (req, res) => {
    try {
      const filePath =
        typeof req.body?.path === 'string' ? req.body.path : '';
      const signature =
        typeof req.body?.signature === 'string'
          ? req.body.signature
          : 'Detected-Threat';
      const severity =
        req.body?.severity === 'critical' ||
        req.body?.severity === 'high' ||
        req.body?.severity === 'medium'
          ? req.body.severity
          : 'high';

      const item = quarantineFile(filePath, signature, severity);
      scanner.markThreatAction(filePath, 'quarantined');
      scanner.addLog(
        'action',
        `Quarantined file ${item.fileName} to isolated vault.`,
        item.originalPath
      );
      res.json({ item, items: listQuarantineItems() });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error ? err.message : 'Failed to quarantine file.',
      });
    }
  });

  app.post('/api/quarantine/restore', (req, res) => {
    try {
      const id = typeof req.body?.id === 'string' ? req.body.id : '';
      const item = restoreQuarantineItem(id);
      scanner.markFileRestored(item.originalPath);
      scanner.addLog(
        'action',
        `Restored ${item.fileName} from quarantine to original location.`,
        item.originalPath
      );
      res.json({ restored: item, items: listQuarantineItems() });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error ? err.message : 'Failed to restore item.',
      });
    }
  });

  app.delete('/api/quarantine/:id', (req, res) => {
    try {
      const id = req.params.id;
      const item = deleteQuarantineItem(id);
      scanner.addLog(
        'action',
        `Permanently deleted quarantined item ${item.fileName}.`,
        item.originalPath
      );
      res.json({ deleted: item, items: listQuarantineItems() });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Failed to delete quarantine item.',
      });
    }
  });

  app.post('/api/files/delete', (req, res) => {
    try {
      const filePath =
        typeof req.body?.path === 'string' ? req.body.path : '';
      if (isProtectedSystemPath(filePath)) {
        res.status(403).json({ error: 'Protected system path cannot be deleted.' });
        return;
      }
      const result = deleteDetectedFile(filePath);
      scanner.markThreatAction(filePath, 'deleted');
      scanner.addLog(
        'action',
        `User deleted detected file ${path.basename(result.deletedPath)}.`,
        result.deletedPath
      );
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to delete file.',
      });
    }
  });

  app.post('/api/files/delete-batch', (req, res) => {
    const rawPaths: unknown[] = Array.isArray(req.body?.paths) ? req.body.paths : [];
    const paths = rawPaths.filter(
      (p: unknown): p is string => typeof p === 'string' && p.length > 0
    );

    if (paths.length === 0) {
      res.status(400).json({ error: 'No valid file paths provided.' });
      return;
    }

    const deleted: string[] = [];
    const failed: { path: string; error: string }[] = [];

    for (const filePath of paths) {
      try {
        if (isProtectedSystemPath(filePath)) {
          failed.push({
            path: filePath,
            error: 'Protected system path cannot be deleted.',
          });
          continue;
        }
        const result = deleteDetectedFile(filePath);
        scanner.markThreatAction(filePath, 'deleted');
        scanner.addLog(
          'action',
          `User deleted detected file ${path.basename(result.deletedPath)}.`,
          result.deletedPath
        );
        deleted.push(result.deletedPath);
      } catch (err) {
        failed.push({
          path: filePath,
          error: err instanceof Error ? err.message : 'Failed to delete file.',
        });
      }
    }

    res.json({ deleted, failed });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Vigil Eyes listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Monolith server:', err);
  process.exit(1);
});
