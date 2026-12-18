export type ScanStatus =
  | 'idle'
  | 'scanning'
  | 'paused'
  | 'completed'
  | 'stopped';

export type ScanMode = 'full' | 'quick' | 'processes';

export type ThreatSeverity = 'critical' | 'high' | 'medium';

export type DetectionSource = 'file' | 'process';

export type ThreatRecommendation = 'delete_recommended' | 'review_false_positive';

export interface DetectedThreat {
  id: string;
  source: DetectionSource;
  name: string;
  path: string;
  directory: string;
  severity: ThreatSeverity;
  lethalityScore: number;
  recommendation: ThreatRecommendation;
  recommendationReason: string;
  signature: string;
  details: string;
  sha256?: string;
  sizeBytes?: number;
  pid?: number;
  detectedAt: string;
  actionState: 'unhandled' | 'quarantined' | 'deleted';
}

export interface ProcessInfo {
  pid: number;
  ppid: number;
  name: string;
  user: string;
  cpu: number;
  mem: number;
  exePath: string;
  commandLine: string;
  status: 'nominal' | 'flagged';
  flagReason?: string;
  severity?: ThreatSeverity;
  canTerminate?: boolean;
}

export interface FileTreeNode {
  name: string;
  path: string;
  type: 'directory' | 'file';
  size: number;
  modifiedAt: string;
  extension: string;
  scanState: 'unscanned' | 'scanning' | 'clean' | 'threat' | 'quarantined';
  hasChildren?: boolean;
}

export interface LogEntry {
  id: string;
  timestamp: string;
  level: 'info' | 'scan' | 'process' | 'warning' | 'threat' | 'action';
  message: string;
  path?: string;
}

export interface QuarantineItem {
  id: string;
  fileName: string;
  originalPath: string;
  vaultFileName: string;
  sha256: string;
  sizeBytes: number;
  signature: string;
  severity: ThreatSeverity;
  quarantinedAt: string;
}

export interface ScanProgressState {
  scanId: string | null;
  status: ScanStatus;
  mode: ScanMode;
  targetPath: string;
  currentPath: string;
  filesDiscovered: number;
  filesScanned: number;
  bytesScanned: number;
  processesScanned: number;
  threatsFound: number;
  startedAt: string | null;
  elapsedMs: number;
  percent: number;
}

export type LeftoverFolderCategory =
  | 'program_files'
  | 'documents'
  | 'app_data'
  | 'cache_temp'
  | 'empty_folder';

export interface LeftoverFolderItem {
  id: string;
  name: string;
  path: string;
  category: LeftoverFolderCategory;
  categoryLabel: string;
  sizeBytes: number;
  fileCount: number;
  lastModified: string;
  reason: string;
  recommendation: 'safe_to_clean' | 'review_first';
  empty: boolean;
}

export interface ScanSummaryReport {
  scanId: string;
  mode: ScanMode;
  targetPath: string;
  startedAt: string;
  completedAt: string;
  durationMs: number;
  totalFilesDiscovered: number;
  filesScanned: number;
  bytesScanned: number;
  processesScanned: number;
  threatsDetected: number;
  fileThreats: number;
  processThreats: number;
  status: 'completed' | 'stopped';
  detections: DetectedThreat[];
  leftoverFolders?: LeftoverFolderItem[];
}

export interface SystemInfo {
  platform: string;
  hostname: string;
  arch: string;
  homeDir: string;
  workspaceDir: string;
  rootPath: string;
  quickPaths: { label: string; path: string }[];
}

export interface StorageNode {
  name: string;
  path: string;
  type: 'directory' | 'file';
  size: number;
  percentOfParent: number;
  itemsCount: number;
  filesCount: number;
  foldersCount: number;
  modifiedAt: string;
  extension: string;
  children?: StorageNode[];
}

export interface StorageExtensionStat {
  extension: string;
  label: string;
  color: string;
  size: number;
  percent: number;
  filesCount: number;
}

export interface StorageFlatFile {
  name: string;
  path: string;
  size: number;
  percentOfTotal: number;
  modifiedAt: string;
  extension: string;
  color: string;
}

export interface StorageDiskInfo {
  totalBytes: number;
  usedBytes: number;
  freeBytes: number;
  usedPercent: number;
  freePercent: number;
}

export interface StorageAnalysisReport {
  targetPath: string;
  parentPath: string | null;
  scanDurationMs: number;
  truncated: boolean;
  disk: StorageDiskInfo;
  root: StorageNode;
  extensions: StorageExtensionStat[];
  topFiles: StorageFlatFile[];
}

