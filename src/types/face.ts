export interface FaceBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type FaceQualityLabel = 'Good' | 'Fair' | 'Low';

export interface FaceQualityMetrics {
  label: FaceQualityLabel;
  faceWidthPx: number;
  faceHeightPx: number;
  sharpnessScore: number;
  brightness: number;
  symmetryScore: number;
  notes: string[];
}

export interface DetectedFace {
  id: string;
  index: number;
  box: FaceBox;
  descriptor: Float32Array;
  thumbnailUrl: string;
  detectionScore: number;
  quality: FaceQualityMetrics;
}

export interface IndexedFace {
  box: FaceBox;
  descriptor: number[];
  detectionScore: number;
  quality: FaceQualityMetrics;
}

/**
 * Preserves the exact reference-photo single-face workflow:
 * All detected faces are shown as selectable thumbnails, and strictly ONE
 * selectedFaceId is used as the search identity.
 */
export interface ReferencePhotoState {
  file: File;
  name: string;
  previewUrl: string;
  naturalWidth: number;
  naturalHeight: number;
  faces: DetectedFace[];
  selectedFaceId: string | null;
}

export interface StagedTargetFile {
  id: string;
  name: string;
  relativePath: string;
  fullPath: string;
  folderPath: string;
  size: number;
  lastModified: number;
  source: 'desktop' | 'web';
  file?: File;
  fileHandle?: FileSystemFileHandle;
}

export interface StagedFolderSelection {
  rootName: string;
  rootPath: string;
  folderCount: number;
  files: StagedTargetFile[];
  discoveryIssues: ScanIntegrityIssue[];
}

export interface ScannedPhoto {
  id: string;
  name: string;
  relativePath: string;
  fullPath: string;
  folderPath: string;
  size: number;
  lastModified: number;
  contentHash: string;
  width: number;
  height: number;
  thumbnailUrl: string;
  faces: IndexedFace[];
  fromCache: boolean;
  source: 'desktop' | 'web';
  file?: File;
  fileHandle?: FileSystemFileHandle;
  status: 'indexed' | 'unreadable' | 'error';
  error?: string;
}

export type MatchCategory = 'high' | 'review' | 'none';
export type ReviewDecision = 'pending' | 'confirmed' | 'dismissed';
export type CategoryFilter = 'matches' | 'high' | 'review' | 'none' | 'issues';
export type ViewMode = 'grid' | 'list';
export type SortOption = 'similarity' | 'path' | 'name' | 'quality';

export interface MatchedFaceHit {
  box: FaceBox;
  distance: number;
  similarityScore: number;
  quality: FaceQualityMetrics;
  detectionScore: number;
}

export interface EvaluatedPhotoResult {
  photo: ScannedPhoto;
  category: MatchCategory;
  reviewDecision: ReviewDecision;
  bestHit: MatchedFaceHit | null;
  hits: MatchedFaceHit[];
  bestSimilarity: number;
  bestDistance: number;
  qualityLabel: FaceQualityLabel;
  processingStatus: string;
}

export type IntegrityIssueKind =
  | 'permission'
  | 'unreadable'
  | 'unsupported'
  | 'duplicate'
  | 'error';

export interface ScanIntegrityIssue {
  id: string;
  kind: IntegrityIssueKind;
  path: string;
  folderPath: string;
  reason: string;
  duplicateOf?: string;
}

export type ScanLifecycleStatus =
  | 'idle'
  | 'scanning'
  | 'paused'
  | 'completed'
  | 'cancelled';

export interface ScanProgress {
  total: number;
  processed: number;
  facesDetected: number;
  highMatches: number;
  reviewMatches: number;
  cacheHits: number;
  issuesCount: number;
  currentFile: string;
  status: ScanLifecycleStatus;
  backend: string;
  photosPerSec: number | null;
  etaSeconds: number | null;
  elapsedMs: number;
}

export interface DesktopWalkResult {
  rootPath: string;
  rootName: string;
  folderCount: number;
  files: Array<{
    name: string;
    fullPath: string;
    relativePath: string;
    folderPath: string;
    size: number;
    lastModified: number;
  }>;
  issues: Array<{
    kind: IntegrityIssueKind;
    path: string;
    folderPath: string;
    reason: string;
  }>;
}

export interface RenameFileResult {
  ok: boolean;
  newName?: string;
  newFullPath?: string;
  error?: string;
}

export interface FocalMatchDesktopBridge {
  isDesktop: boolean;
  runtime: 'tauri' | 'electron';
  selectFolder: () => Promise<{rootPath: string; rootName: string} | null>;
  selectReferencePhoto?: () => Promise<File | null>;
  readClipboardImage?: () => Promise<File | null>;
  walkDirectory: (rootPath: string) => Promise<DesktopWalkResult>;
  readFileWithHash: (
    fullPath: string
  ) => Promise<{bytes: Uint8Array; sha256: string}>;
  openOriginalPhoto: (fullPath: string) => Promise<{ok: boolean; error?: string}>;
  openContainingFolder: (fullPath: string) => Promise<{ok: boolean; error?: string}>;
  renamePhotoFile?: (fullPath: string, newStem: string) => Promise<RenameFileResult>;
}

declare global {
  interface Window {
    focalMatchDesktop?: FocalMatchDesktopBridge;
  }
}
