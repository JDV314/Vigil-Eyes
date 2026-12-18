import crypto from 'crypto';
import { EventEmitter } from 'events';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type {
  DetectedThreat,
  LeftoverFolderItem,
  LogEntry,
  ProcessInfo,
  ScanMode,
  ScanProgressState,
  ScanSummaryReport,
  ThreatSeverity,
} from '../src/types.ts';
import { scanLeftoverFolders } from './leftovers.ts';
import { inspectRunningProcesses } from './processMonitor.ts';
import { QUARANTINE_DIR } from './quarantine.ts';

const EICAR_SIG = [
  'X5O!P%@AP[4',
  '\\PZX54(P^)7CC)7}$',
  'EICAR-STANDARD-',
  'ANTIVIRUS-TEST-FILE!',
  '$H+H*',
].join('');

const SUSPICIOUS_TEXT_PATTERNS: {
  signature: string;
  severity: ThreatSeverity;
  details: string;
  pattern: RegExp;
}[] = [
  {
    signature: 'Reverse-Shell-Pattern',
    severity: 'critical',
    details: 'Contains interactive shell redirection or socket binding pattern.',
    pattern: new RegExp(
      [
        'bash\\s+-i\\s+>&\\s+/dev/',
        'tcp/|nc\\s+-e\\s+/bin/(?:ba)?sh|',
        'mkfifo\\s+/tmp/.*nc\\s+',
      ].join(''),
      'i'
    ),
  },
  {
    signature: 'Encoded-Downloader-Payload',
    severity: 'high',
    details: 'Contains obfuscated script execution or remote payload downloader.',
    pattern: new RegExp(
      [
        'invoke-expression\\s*\\(\\s*new-object\\s+net\\.webclient|',
        'powershell[^\\n]{0,60}-encoded',
        'command|',
        'wscript\\.shell.*-windowstyle\\s+hidden',
      ].join(''),
      'i'
    ),
  },
  {
    signature: 'CryptoMiner-Stratum-Config',
    severity: 'high',
    details: 'References cryptocurrency mining pool stratum protocol.',
    pattern: new RegExp(
      ['stratum\\+(?:tcp|ssl)://', '|xmrig[^\\n]{0,80}--donate-level'].join(''),
      'i'
    ),
  },
];

const DOUBLE_EXT_REGEX =
  /\.(pdf|docx?|xlsx?|pptx?|txt|jpe?g|png|gif|mp4|zip)\.(exe|scr|bat|cmd|vbs|ps1|pif|com|hta|js)$/i;

const EXECUTABLE_EXTS = new Set([
  '.exe',
  '.dll',
  '.scr',
  '.bat',
  '.cmd',
  '.ps1',
  '.vbs',
  '.sh',
  '.bin',
  '.elf',
  '.so',
  '.dylib',
  '.com',
  '.msi',
]);

const DOCUMENT_MEDIA_EXTS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.gif',
  '.webp',
  '.pdf',
  '.txt',
  '.md',
  '.csv',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
]);

const SKIP_VIRTUAL_DIRS = new Set([
  '/proc',
  '/sys',
  '/dev',
  '/run',
]);

function computeShannonEntropy(buffer: Buffer): number {
  if (buffer.length === 0) return 0;
  const freq = new Uint32Array(256);
  for (let i = 0; i < buffer.length; i++) {
    freq[buffer[i]]++;
  }
  let entropy = 0;
  const len = buffer.length;
  for (let i = 0; i < 256; i++) {
    const count = freq[i];
    if (count === 0) continue;
    const p = count / len;
    entropy -= p * Math.log2(p);
  }
  return entropy;
}

function isBinaryMagic(buf: Buffer): 'pe' | 'elf' | 'macho' | null {
  if (buf.length >= 2 && buf[0] === 0x4d && buf[1] === 0x5a) return 'pe';
  if (
    buf.length >= 4 &&
    buf[0] === 0x7f &&
    buf[1] === 0x45 &&
    buf[2] === 0x4c &&
    buf[3] === 0x46
  ) {
    return 'elf';
  }
  if (
    buf.length >= 4 &&
    ((buf[0] === 0xcf && buf[1] === 0xfa && buf[2] === 0xed && buf[3] === 0xfe) ||
      (buf[0] === 0xfe && buf[1] === 0xed && buf[2] === 0xfa && buf[3] === 0xcf))
  ) {
    return 'macho';
  }
  return null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function classifyDetection(
  signature: string,
  severity: ThreatSeverity,
  targetPath: string
): {
  lethalityScore: number;
  recommendation: 'delete_recommended' | 'review_false_positive';
  recommendationReason: string;
} {
  const lowerPath = targetPath.toLowerCase();
  const isDevOrAppPath =
    lowerPath.includes('node_modules') ||
    lowerPath.includes('.vscode') ||
    lowerPath.includes('.cargo') ||
    lowerPath.includes('.nvm') ||
    lowerPath.includes('/usr/lib') ||
    lowerPath.includes('program files');

  const signatureScores: Record<string, number> = {
    'Reverse-Shell-Pattern': 98,
    'Suspicious-Shell-Invocation': 97,
    'EICAR-Standard-AntiVirus-Test-File': 95,
    'Deleted-Binary-In-Memory': 94,
    'Disguised-Executable-Payload': 92,
    'Encoded-Downloader-Payload': 90,
    'CryptoMiner-Stratum-Config': 88,
    'CryptoMiner-Process-Indicator': 87,
    'Masquerading-Double-Extension': 86,
    'Encoded-Script-Execution': 62,
    'Volatile-Temp-Executable': 58,
    'Temp-Directory-Execution': 55,
    'Hidden-Executable-Binary': 52,
    'High-Entropy-Packed-Binary': 38,
  };

  const baseScore =
    signatureScores[signature] ??
    (severity === 'critical' ? 92 : severity === 'high' ? 75 : 42);

  const falsePositiveSignatures = new Set([
    'High-Entropy-Packed-Binary',
    'Hidden-Executable-Binary',
    'Volatile-Temp-Executable',
    'Temp-Directory-Execution',
    'Encoded-Script-Execution',
  ]);

  if (falsePositiveSignatures.has(signature) || (isDevOrAppPath && baseScore < 85)) {
    return {
      lethalityScore: Math.max(15, baseScore - (isDevOrAppPath ? 12 : 0)),
      recommendation: 'review_false_positive',
      recommendationReason:
        'Heuristic-only trigger commonly seen in packed installers, compilers, or developer tooling. Review before deleting to avoid breaking local apps.',
    };
  }

  return {
    lethalityScore: baseScore,
    recommendation: 'delete_recommended',
    recommendationReason:
      'Matched high-confidence malicious signature or deceptive payload structure. Recommended for removal or quarantine.',
  };
}

interface FileCheckResult {
  threat: Omit<DetectedThreat, 'id' | 'detectedAt' | 'actionState'> | null;
}

async function inspectSingleFile(
  filePath: string,
  sizeBytes: number,
  fastScan = false
): Promise<FileCheckResult> {
  const fileName = path.basename(filePath);
  const directory = path.dirname(filePath);
  const ext = path.extname(fileName).toLowerCase();

  if (DOUBLE_EXT_REGEX.test(fileName)) {
    const sig = 'Masquerading-Double-Extension';
    return {
      threat: {
        source: 'file',
        name: fileName,
        path: filePath,
        directory,
        severity: 'high',
        ...classifyDetection(sig, 'high', filePath),
        signature: sig,
        details:
          'File uses a deceptive document/media extension followed by an executable suffix.',
        sizeBytes,
      },
    };
  }

  const sampleLimit = fastScan ? 131072 : 262144;
  const maxSample = Math.min(sizeBytes, sampleLimit);
  if (maxSample <= 0) {
    return { threat: null };
  }

  let sample: Buffer;
  let sha256 = '';
  const fh = await fs.promises.open(filePath, 'r');
  try {
    sample = Buffer.allocUnsafe(maxSample);
    const { bytesRead } = await fh.read(sample, 0, maxSample, 0);
    sample = sample.subarray(0, bytesRead);

    const hashLimit = fastScan ? 2 * 1024 * 1024 : 25 * 1024 * 1024;
    const hash = crypto.createHash('sha256');
    hash.update(sample);
    if (sizeBytes > bytesRead && sizeBytes <= hashLimit) {
      const chunk = Buffer.allocUnsafe(65536);
      let pos = bytesRead;
      while (pos < sizeBytes) {
        const res = await fh.read(chunk, 0, chunk.length, pos);
        if (res.bytesRead === 0) break;
        hash.update(chunk.subarray(0, res.bytesRead));
        pos += res.bytesRead;
      }
    }
    sha256 = hash.digest('hex');
  } finally {
    await fh.close();
  }

  const magic = isBinaryMagic(sample);

  const textView = sample.toString('utf8');
  if (textView.includes(EICAR_SIG)) {
    const sig = 'EICAR-Standard-AntiVirus-Test-File';
    return {
      threat: {
        source: 'file',
        name: fileName,
        path: filePath,
        directory,
        severity: 'critical',
        ...classifyDetection(sig, 'critical', filePath),
        signature: sig,
        details:
          'Matched standard EICAR test virus signature inside file payload.',
        sha256,
        sizeBytes,
      },
    };
  }

  if (magic && DOCUMENT_MEDIA_EXTS.has(ext)) {
    const sig = 'Disguised-Executable-Payload';
    return {
      threat: {
        source: 'file',
        name: fileName,
        path: filePath,
        directory,
        severity: 'high',
        ...classifyDetection(sig, 'high', filePath),
        signature: sig,
        details: `File carries a ${ext} extension but starts with a native ${magic.toUpperCase()} executable header.`,
        sha256,
        sizeBytes,
      },
    };
  }

  if (!magic || sizeBytes < 512 * 1024) {
    for (const rule of SUSPICIOUS_TEXT_PATTERNS) {
      if (rule.pattern.test(textView)) {
        return {
          threat: {
            source: 'file',
            name: fileName,
            path: filePath,
            directory,
            severity: rule.severity,
            ...classifyDetection(rule.signature, rule.severity, filePath),
            signature: rule.signature,
            details: rule.details,
            sha256,
            sizeBytes,
          },
        };
      }
    }
  }

  const lowerPath = filePath.toLowerCase();
  const inTemp =
    lowerPath.includes('/tmp/') ||
    lowerPath.includes('/dev/shm/') ||
    lowerPath.includes('\\temp\\');
  if (magic && (fileName.startsWith('.') || inTemp)) {
    const sig = inTemp ? 'Volatile-Temp-Executable' : 'Hidden-Executable-Binary';
    return {
      threat: {
        source: 'file',
        name: fileName,
        path: filePath,
        directory,
        severity: 'high',
        ...classifyDetection(sig, 'high', filePath),
        signature: sig,
        details: inTemp
          ? 'Compiled native executable found inside a temporary staging directory.'
          : 'Hidden dotfile contains a compiled native executable header.',
        sha256,
        sizeBytes,
      },
    };
  }

  if (
    (magic || EXECUTABLE_EXTS.has(ext)) &&
    sample.length >= 4096 &&
    !lowerPath.includes('node_modules')
  ) {
    const entropy = computeShannonEntropy(sample);
    if (entropy > 7.65) {
      const sig = 'High-Entropy-Packed-Binary';
      return {
        threat: {
          source: 'file',
          name: fileName,
          path: filePath,
          directory,
          severity: 'medium',
          ...classifyDetection(sig, 'medium', filePath),
          signature: sig,
          details: `Executable exhibits packed/encrypted byte entropy (${entropy.toFixed(2)} bits/byte).`,
          sha256,
          sizeBytes,
        },
      };
    }
  }

  return { threat: null };
}

class ScannerEngine extends EventEmitter {
  private progress: ScanProgressState = {
    scanId: null,
    status: 'idle',
    mode: 'full',
    targetPath: process.cwd(),
    currentPath: '',
    filesDiscovered: 0,
    filesScanned: 0,
    bytesScanned: 0,
    processesScanned: 0,
    threatsFound: 0,
    startedAt: null,
    elapsedMs: 0,
    percent: 0,
  };

  private logs: LogEntry[] = [];
  private detections: DetectedThreat[] = [];
  private latestProcesses: ProcessInfo[] = [];
  private fileStates = new Map<string, 'scanning' | 'clean' | 'threat' | 'quarantined'>();
  private reports: ScanSummaryReport[] = [];
  private excludedFolders: string[] = [];
  private fastScan = false;
  private pauseFlag = false;
  private stopFlag = false;
  private startTimestamp = 0;

  constructor() {
    super();
    this.addLog('info', 'Vigil Eyes local engine initialized. Ready to scan files and processes.');
  }

  setScanSettings(settings: {
    excludedFolders?: string[];
    fastScan?: boolean;
  }): { excludedFolders: string[]; fastScan: boolean } {
    if (Array.isArray(settings.excludedFolders)) {
      const cleaned = settings.excludedFolders
        .map((s) => (typeof s === 'string' ? s.trim() : ''))
        .filter((s) => s.length > 0 && !s.includes('\0'));
      this.excludedFolders = Array.from(new Set(cleaned));
    }
    if (typeof settings.fastScan === 'boolean') {
      this.fastScan = settings.fastScan;
    }
    return this.getScanSettings();
  }

  getScanSettings(): { excludedFolders: string[]; fastScan: boolean } {
    return {
      excludedFolders: [...this.excludedFolders],
      fastScan: this.fastScan,
    };
  }

  private isExcludedFolder(fullPath: string): boolean {
    if (this.excludedFolders.length === 0) return false;
    const normalized = path.resolve(fullPath);
    const baseName = path.basename(normalized);
    for (const rule of this.excludedFolders) {
      if (!rule.includes('/') && !rule.includes('\\')) {
        if (baseName.toLowerCase() === rule.toLowerCase()) {
          return true;
        }
      } else {
        const resolvedRule = path.resolve(rule);
        if (
          normalized === resolvedRule ||
          normalized.startsWith(resolvedRule + path.sep)
        ) {
          return true;
        }
      }
    }
    return false;
  }

  getProgress(): ScanProgressState {
    if (this.progress.status === 'scanning' && this.startTimestamp > 0) {
      return {
        ...this.progress,
        elapsedMs: Date.now() - this.startTimestamp,
      };
    }
    return { ...this.progress };
  }

  getLogs(): LogEntry[] {
    return [...this.logs];
  }

  clearLogs(): void {
    this.logs = [];
    this.addLog('info', 'Scan log cleared by operator.');
  }

  getDetections(): DetectedThreat[] {
    return [...this.detections];
  }

  getReports(): ScanSummaryReport[] {
    return [...this.reports];
  }

  getLatestProcesses(): ProcessInfo[] {
    return [...this.latestProcesses];
  }

  getFileState(filePath: string): 'unscanned' | 'scanning' | 'clean' | 'threat' | 'quarantined' {
    return this.fileStates.get(path.resolve(filePath)) || 'unscanned';
  }

  markThreatAction(
    filePath: string,
    actionState: 'quarantined' | 'deleted'
  ): void {
    const resolved = path.resolve(filePath);
    for (const det of this.detections) {
      if (path.resolve(det.path) === resolved) {
        det.actionState = actionState;
      }
    }
    for (const rep of this.reports) {
      for (const det of rep.detections) {
        if (path.resolve(det.path) === resolved) {
          det.actionState = actionState;
        }
      }
    }
    if (actionState === 'quarantined') {
      this.fileStates.set(resolved, 'quarantined');
    } else {
      this.fileStates.delete(resolved);
    }
    this.emit('state', this.getSnapshot());
  }

  markFileRestored(filePath: string): void {
    const resolved = path.resolve(filePath);
    this.fileStates.set(resolved, 'unscanned' as never);
    this.fileStates.delete(resolved);
    this.emit('state', this.getSnapshot());
  }

  addLog(level: LogEntry['level'], message: string, itemPath?: string): void {
    const entry: LogEntry = {
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      level,
      message,
      path: itemPath,
    };
    this.logs.unshift(entry);
    if (this.logs.length > 400) {
      this.logs.length = 400;
    }
    this.emit('log', entry);
  }

  getSnapshot() {
    return {
      progress: this.getProgress(),
      detections: this.getDetections(),
      processes: this.getLatestProcesses(),
      reports: this.getReports(),
    };
  }

  async refreshProcesses(): Promise<ProcessInfo[]> {
    const procs = await inspectRunningProcesses();
    this.latestProcesses = procs;
    this.emit('processes', procs);
    return procs;
  }

  pause(): ScanProgressState {
    if (this.progress.status === 'scanning') {
      this.pauseFlag = true;
      this.progress.status = 'paused';
      this.progress.elapsedMs = Date.now() - this.startTimestamp;
      this.addLog('warning', 'Scan paused by operator.');
      this.emit('progress', this.getProgress());
    }
    return this.getProgress();
  }

  resume(): ScanProgressState {
    if (this.progress.status === 'paused') {
      this.pauseFlag = false;
      this.progress.status = 'scanning';
      this.addLog('info', 'Scan resumed by operator.');
      this.emit('progress', this.getProgress());
    }
    return this.getProgress();
  }

  stop(): ScanProgressState {
    if (
      this.progress.status === 'scanning' ||
      this.progress.status === 'paused'
    ) {
      this.stopFlag = true;
      this.pauseFlag = false;
      this.addLog('warning', 'Scan stop requested by operator.');
    }
    return this.getProgress();
  }

  async startScan(targetPath: string, mode: ScanMode): Promise<ScanProgressState> {
    if (
      this.progress.status === 'scanning' ||
      this.progress.status === 'paused'
    ) {
      throw new Error('A scan is already active.');
    }

    const resolvedTarget = path.resolve(targetPath || process.cwd());
    if (mode !== 'processes' && !fs.existsSync(resolvedTarget)) {
      throw new Error(`Target path does not exist: ${resolvedTarget}`);
    }

    const scanId = crypto.randomUUID();
    const startedAt = new Date().toISOString();
    this.startTimestamp = Date.now();
    this.pauseFlag = false;
    this.stopFlag = false;
    this.detections = [];
    this.fileStates.clear();

    this.progress = {
      scanId,
      status: 'scanning',
      mode,
      targetPath: resolvedTarget,
      currentPath: 'Initializing real-time process audit...',
      filesDiscovered: 0,
      filesScanned: 0,
      bytesScanned: 0,
      processesScanned: 0,
      threatsFound: 0,
      startedAt,
      elapsedMs: 0,
      percent: 0,
    };

    this.addLog(
      'info',
      `Started ${mode} scan${this.fastScan ? ' (Fast Mode)' : ''} on ${mode === 'processes' ? 'all running processes' : resolvedTarget}`,
      resolvedTarget
    );
    this.emit('progress', this.getProgress());

    void this.runScanLoop(scanId, startedAt, resolvedTarget, mode);
    return this.getProgress();
  }

  private async runProcessAudit(seenProcessKeys: Set<string>): Promise<void> {
    const procs = await inspectRunningProcesses();
    this.latestProcesses = procs;
    this.progress.processesScanned = procs.length;
    this.emit('processes', procs);

    for (const proc of procs) {
      if (proc.status === 'flagged') {
        const key = `${proc.pid}:${proc.exePath}:${proc.flagReason}`;
        if (!seenProcessKeys.has(key)) {
          seenProcessKeys.add(key);
          const resolvedExe = proc.exePath
            ? proc.exePath.replace(' (deleted)', '')
            : '';
          const sig = (proc.flagReason || 'Flagged-Process').split(':')[0];
          const sev = proc.severity || 'high';
          const threatPath = resolvedExe || proc.commandLine;
          const threat: DetectedThreat = {
            id: crypto.randomUUID(),
            source: 'process',
            name: `${proc.name} (PID ${proc.pid})`,
            path: threatPath,
            directory: resolvedExe ? path.dirname(resolvedExe) : '',
            severity: sev,
            ...classifyDetection(sig, sev, threatPath),
            signature: sig,
            details: proc.flagReason || 'Suspicious running process behavior.',
            pid: proc.pid,
            detectedAt: new Date().toISOString(),
            actionState: 'unhandled',
          };
          this.detections.unshift(threat);
          this.progress.threatsFound = this.detections.length;
          this.addLog(
            'threat',
            `Flagged active process ${proc.name} (PID ${proc.pid}): ${threat.signature}`,
            threat.path
          );
          this.emit('detection', threat);
        }
      }
    }
  }

  private async runScanLoop(
    scanId: string,
    startedAt: string,
    resolvedTarget: string,
    mode: ScanMode
  ): Promise<void> {
    const seenProcessKeys = new Set<string>();
    let lastProgressEmit = 0;
    let lastProcessPoll = 0;

    try {
      await this.runProcessAudit(seenProcessKeys);
      lastProcessPoll = Date.now();
      this.addLog(
        'process',
        `Audited ${this.progress.processesScanned} active OS processes in real time.`
      );

      if (mode !== 'processes') {
        const queue: string[] = [];

        if (mode === 'quick') {
          const home = os.homedir();
          const candidates = [
            resolvedTarget,
            path.join(home, 'Downloads'),
            path.join(home, 'Desktop'),
            path.join(home, 'Documents'),
            os.tmpdir(),
          ];
          const unique = new Set<string>();
          for (const dir of candidates) {
            const p = path.resolve(dir);
            if (!unique.has(p) && fs.existsSync(p)) {
              unique.add(p);
              queue.push(p);
            }
          }
        } else {
          queue.push(resolvedTarget);
        }

        const fileQueue: { path: string; size: number }[] = [];
        const loggedExcluded = new Set<string>();
        let dirIndex = 0;
        const useFast = this.fastScan;
        const queueLookahead = useFast ? 1000 : 250;
        const batchSize = useFast ? 16 : 1;
        const procPollMs = useFast ? 5000 : 2000;

        while (
          (dirIndex < queue.length || fileQueue.length > 0) &&
          !this.stopFlag
        ) {
          while (this.pauseFlag && !this.stopFlag) {
            await sleep(120);
          }
          if (this.stopFlag) break;

          while (
            dirIndex < queue.length &&
            fileQueue.length < queueLookahead &&
            !this.stopFlag
          ) {
            const dirPath = queue[dirIndex++];
            if (
              SKIP_VIRTUAL_DIRS.has(dirPath) ||
              dirPath === QUARANTINE_DIR ||
              dirPath.startsWith(QUARANTINE_DIR + path.sep)
            ) {
              continue;
            }
            if (this.isExcludedFolder(dirPath)) {
              if (!loggedExcluded.has(dirPath)) {
                loggedExcluded.add(dirPath);
                this.addLog('info', `Skipped excluded folder: ${dirPath}`, dirPath);
              }
              continue;
            }

            let entries: fs.Dirent[];
            try {
              entries = await fs.promises.readdir(dirPath, {
                withFileTypes: true,
              });
            } catch {
              continue;
            }

            for (const entry of entries) {
              const fullPath = path.join(dirPath, entry.name);
              if (
                SKIP_VIRTUAL_DIRS.has(fullPath) ||
                fullPath === QUARANTINE_DIR ||
                fullPath.startsWith(QUARANTINE_DIR + path.sep)
              ) {
                continue;
              }
              if (entry.isSymbolicLink()) continue;

              if (entry.isDirectory()) {
                if (this.isExcludedFolder(fullPath)) {
                  if (!loggedExcluded.has(fullPath)) {
                    loggedExcluded.add(fullPath);
                    this.addLog('info', `Skipped excluded folder: ${fullPath}`, fullPath);
                  }
                  continue;
                }
                queue.push(fullPath);
              } else if (entry.isFile()) {
                try {
                  const st = await fs.promises.lstat(fullPath);
                  fileQueue.push({ path: fullPath, size: st.size });
                  this.progress.filesDiscovered++;
                } catch {
                }
              }
            }
          }

          if (fileQueue.length > 0) {
            const batch = fileQueue.splice(0, batchSize);
            const lastItem = batch[batch.length - 1];
            this.progress.currentPath = lastItem.path;
            for (const item of batch) {
              this.fileStates.set(item.path, 'scanning');
            }

            await Promise.all(
              batch.map(async (item) => {
                try {
                  const result = await inspectSingleFile(
                    item.path,
                    item.size,
                    useFast
                  );
                  this.progress.filesScanned++;
                  this.progress.bytesScanned += item.size;

                  if (result.threat) {
                    this.fileStates.set(item.path, 'threat');
                    const threat: DetectedThreat = {
                      ...result.threat,
                      id: crypto.randomUUID(),
                      detectedAt: new Date().toISOString(),
                      actionState: 'unhandled',
                    };
                    this.detections.unshift(threat);
                    this.progress.threatsFound = this.detections.length;
                    this.addLog(
                      'threat',
                      `Detected ${threat.signature} (${threat.severity.toUpperCase()})`,
                      threat.path
                    );
                    this.emit('detection', threat);
                  } else {
                    this.fileStates.set(item.path, 'clean');
                  }
                } catch {
                  this.fileStates.set(item.path, 'clean');
                  this.progress.filesScanned++;
                }
              })
            );

            const now = Date.now();
            if (now - lastProcessPoll >= procPollMs) {
              lastProcessPoll = now;
              await this.runProcessAudit(seenProcessKeys);
            }

            if (now - lastProgressEmit >= 60) {
              lastProgressEmit = now;
              const pendingDirs = Math.max(0, queue.length - dirIndex);
              const denom = Math.max(
                1,
                this.progress.filesDiscovered + pendingDirs * 4
              );
              this.progress.percent = Math.min(
                98,
                Math.round((this.progress.filesScanned / denom) * 100)
              );
              this.progress.elapsedMs = now - this.startTimestamp;
              this.emit('progress', this.getProgress());
            }

            if (useFast) {
              if (this.progress.filesScanned % 80 === 0) {
                await new Promise<void>((r) => setImmediate(r));
              }
            } else if (this.progress.filesScanned % 12 === 0) {
              await sleep(2);
            }
          }
        }
      } else {
        for (let step = 1; step <= 10 && !this.stopFlag; step++) {
          while (this.pauseFlag && !this.stopFlag) {
            await sleep(120);
          }
          if (this.stopFlag) break;
          await this.runProcessAudit(seenProcessKeys);
          this.progress.percent = step * 10;
          this.progress.currentPath = `Real-time process inspection pass ${step}/10`;
          this.progress.elapsedMs = Date.now() - this.startTimestamp;
          this.emit('progress', this.getProgress());
          await sleep(250);
        }
      }

      const finalStatus: 'completed' | 'stopped' = this.stopFlag
        ? 'stopped'
        : 'completed';
      const completedAt = new Date().toISOString();
      const durationMs = Date.now() - this.startTimestamp;

      this.progress.status = finalStatus;
      this.progress.percent = finalStatus === 'completed' ? 100 : this.progress.percent;
      this.progress.elapsedMs = durationMs;
      this.progress.currentPath =
        finalStatus === 'completed'
          ? 'Scan complete. No files were automatically deleted.'
          : 'Scan stopped by operator.';

      let leftoverFolders: LeftoverFolderItem[] = [];
      try {
        leftoverFolders = await scanLeftoverFolders(resolvedTarget);
      } catch {
        leftoverFolders = [];
      }

      const report: ScanSummaryReport = {
        scanId,
        mode,
        targetPath: resolvedTarget,
        startedAt,
        completedAt,
        durationMs,
        totalFilesDiscovered: this.progress.filesDiscovered,
        filesScanned: this.progress.filesScanned,
        bytesScanned: this.progress.bytesScanned,
        processesScanned: this.progress.processesScanned,
        threatsDetected: this.detections.length,
        fileThreats: this.detections.filter((d) => d.source === 'file').length,
        processThreats: this.detections.filter((d) => d.source === 'process').length,
        status: finalStatus,
        detections: [...this.detections],
        leftoverFolders,
      };

      this.reports.unshift(report);
      if (this.reports.length > 20) {
        this.reports.length = 20;
      }

      this.addLog(
        finalStatus === 'completed' ? 'info' : 'warning',
        `Scan ${finalStatus}: ${report.filesScanned} files and ${report.processesScanned} processes checked; ${report.threatsDetected} threat(s) found.`
      );
      this.emit('completed', report);
      this.emit('progress', this.getProgress());
    } catch (err) {
      this.progress.status = 'stopped';
      this.addLog(
        'warning',
        `Scan interrupted: ${err instanceof Error ? err.message : 'Unknown error'}`
      );
      this.emit('progress', this.getProgress());
    }
  }
}

export const scanner = new ScannerEngine();
