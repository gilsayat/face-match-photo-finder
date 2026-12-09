import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {InspectorRail} from './components/InspectorRail';
import {LightboxModal} from './components/LightboxModal';
import {RenameFileModal} from './components/RenameFileModal';
import {ResultsLightTable} from './components/ResultsLightTable';
import {ResultsToolbar} from './components/ResultsToolbar';
import {
  clearDescriptorCache,
  getCachedEmbeddingsByHash,
  setCachedEmbeddingsByHash,
} from './services/descriptorCache';
import {getDesktopBridge} from './services/desktopBridge';
import {
  analyzeReferencePhoto,
  distanceToSimilarityScore,
  ensureFaceModelsLoaded,
  euclideanDistance,
  evaluatePhotosAgainstReferenceFace,
  extractPhotoFacesFromBlob,
  generateThumbnailFromBlob,
  getActiveEngineBackend,
  qualityRank,
} from './services/faceEngine';
import {
  discoverFromFileList,
  isSupportedPhotoExtension,
  readTargetFileWithHash,
  selectAndDiscoverTargetFolder,
} from './services/folderScanner';
import {exportMatchesAsZip} from './services/zipExport';
import type {
  CategoryFilter,
  EvaluatedPhotoResult,
  ReferencePhotoState,
  ReviewDecision,
  ScanIntegrityIssue,
  ScanProgress,
  ScannedPhoto,
  SortOption,
  StagedFolderSelection,
  StagedTargetFile,
  ViewMode,
} from './types/face';

const INITIAL_PROGRESS: ScanProgress = {
  total: 0,
  processed: 0,
  facesDetected: 0,
  highMatches: 0,
  reviewMatches: 0,
  cacheHits: 0,
  issuesCount: 0,
  currentFile: '',
  status: 'idle',
  backend: 'webgl',
  photosPerSec: null,
  etaSeconds: null,
  elapsedMs: 0,
};

let runtimeIssueSeq = 0;
function makeRuntimeIssue(
  kind: ScanIntegrityIssue['kind'],
  target: StagedTargetFile,
  reason: string,
  duplicateOf?: string
): ScanIntegrityIssue {
  runtimeIssueSeq += 1;
  return {
    id: `rt-issue-${Date.now()}-${runtimeIssueSeq}`,
    kind,
    path: target.fullPath,
    folderPath: target.folderPath,
    reason,
    duplicateOf,
  };
}

export function App() {
  const [modelStatus, setModelStatus] = useState('Loading offline models...');

  // Step 1: Single reference photo + strictly one selected face
  const [reference, setReference] = useState<ReferencePhotoState | null>(null);
  const [isAnalyzingRef, setIsAnalyzingRef] = useState(false);
  const [refError, setRefError] = useState<string | null>(null);

  // Step 2: Target folder staging + search configuration
  const [stagedFolder, setStagedFolder] = useState<StagedFolderSelection | null>(null);
  const [isDiscoveringFolder, setIsDiscoveringFolder] = useState(false);
  const [batchSize, setBatchSize] = useState<1 | 2 | 4>(2);
  const [useCache, setUseCache] = useState(true);

  // Step 3: Scan results & integrity log
  const [scannedPhotos, setScannedPhotos] = useState<ScannedPhoto[]>([]);
  const [integrityIssues, setIntegrityIssues] = useState<ScanIntegrityIssue[]>([]);
  const [scanProgress, setScanProgress] = useState<ScanProgress>(INITIAL_PROGRESS);

  // Step 4: Strict precision thresholds & review state
  const [highThreshold, setHighThreshold] = useState(75);
  const [reviewThreshold, setReviewThreshold] = useState(60);
  const [reviewDecisions, setReviewDecisions] = useState<Record<string, ReviewDecision>>({});
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('matches');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('similarity');
  const [viewMode, setViewMode] = useState<ViewMode>('list');

  // Selection, lightbox, rename modal, exports, toast
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [preserveFolders, setPreserveFolders] = useState(true);
  const [isExportingZip, setIsExportingZip] = useState(false);
  const [zipProgress, setZipProgress] = useState(0);
  const [lightboxPhotoId, setLightboxPhotoId] = useState<string | null>(null);
  const [renameTargetId, setRenameTargetId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Refs for pause/resume/cancel, session reset guard, active scan telemetry clock, and hidden fallback folder input
  const fallbackFolderInputRef = useRef<HTMLInputElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const scanSessionRef = useRef<number>(0);
  const isPausedRef = useRef(false);
  const resumeResolverRef = useRef<(() => void) | null>(null);
  const pausedAtRef = useRef<number | null>(null);
  const accumulatedPauseMsRef = useRef<number>(0);
  const rollingSamplesRef = useRef<Array<{t: number; count: number}>>([]);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 3200);
  }, []);

  // Preload offline models on mount
  useEffect(() => {
    let active = true;
    ensureFaceModelsLoaded((msg) => {
      if (active) setModelStatus(msg);
    })
      .then((backend) => {
        if (active) {
          setScanProgress((prev) => ({...prev, backend}));
        }
      })
      .catch((err) => {
        if (active) {
          setModelStatus(
            err instanceof Error ? `Model error: ${err.message}` : 'Model initialization failed'
          );
        }
      });
    return () => {
      active = false;
    };
  }, []);

  // Cleanup reference preview object URL on change/unmount
  useEffect(() => {
    const url = reference?.previewUrl;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [reference?.previewUrl]);

  // Set webkitdirectory attributes cleanly on the hidden fallback input
  useEffect(() => {
    const input = fallbackFolderInputRef.current;
    if (input) {
      input.setAttribute('webkitdirectory', '');
      input.setAttribute('directory', '');
    }
  }, []);

  // Prevent WebView2 / browser from navigating away if a file is dropped outside the dropzone
  useEffect(() => {
    const preventNavigation = (e: DragEvent) => {
      e.preventDefault();
    };
    window.addEventListener('dragover', preventNavigation);
    window.addEventListener('drop', preventNavigation);
    return () => {
      window.removeEventListener('dragover', preventNavigation);
      window.removeEventListener('drop', preventNavigation);
    };
  }, []);

  const selectedRefFace = useMemo(
    () => reference?.faces.find((f) => f.id === reference.selectedFaceId) ?? null,
    [reference]
  );

  // Live evaluation of all indexed photos against ONLY the single selected reference face
  const evaluatedResults = useMemo(
    () =>
      evaluatePhotosAgainstReferenceFace(
        scannedPhotos,
        selectedRefFace,
        highThreshold,
        reviewThreshold,
        reviewDecisions
      ),
    [scannedPhotos, selectedRefFace, highThreshold, reviewThreshold, reviewDecisions]
  );

  const categoryCounts = useMemo(() => {
    let high = 0;
    let review = 0;
    let none = 0;
    for (const r of evaluatedResults) {
      if (r.category === 'high') high += 1;
      else if (r.category === 'review') review += 1;
      else none += 1;
    }
    return {
      matches: high + review,
      high,
      review,
      none,
      issues: integrityIssues.length,
    };
  }, [evaluatedResults, integrityIssues.length]);

  const visibleResults = useMemo(() => {
    if (categoryFilter === 'issues') return [];

    const q = searchQuery.trim().toLowerCase();
    const filtered = evaluatedResults.filter((item) => {
      if (categoryFilter === 'matches' && item.category === 'none') return false;
      if (categoryFilter === 'high' && item.category !== 'high') return false;
      if (categoryFilter === 'review' && item.category !== 'review') return false;
      if (categoryFilter === 'none' && item.category !== 'none') return false;

      if (q) {
        const hay = `${item.photo.name} ${item.photo.fullPath} ${item.photo.folderPath}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...filtered];
    sorted.sort((a, b) => {
      if (sortBy === 'similarity') {
        if (b.bestSimilarity !== a.bestSimilarity) return b.bestSimilarity - a.bestSimilarity;
        return a.bestDistance - b.bestDistance;
      }
      if (sortBy === 'quality') {
        const qDiff = qualityRank(b.qualityLabel) - qualityRank(a.qualityLabel);
        if (qDiff !== 0) return qDiff;
        return b.bestSimilarity - a.bestSimilarity;
      }
      if (sortBy === 'path') {
        return a.photo.fullPath.localeCompare(b.photo.fullPath);
      }
      return a.photo.name.localeCompare(b.photo.name);
    });
    return sorted;
  }, [evaluatedResults, categoryFilter, searchQuery, sortBy]);

  // Keep selectedIds synced to visible items when filters change
  const visibleSelectedCount = useMemo(() => {
    let count = 0;
    for (const item of visibleResults) {
      if (selectedIds.has(item.photo.id)) count += 1;
    }
    return count;
  }, [visibleResults, selectedIds]);

  const lightboxIndex = useMemo(() => {
    if (!lightboxPhotoId) return -1;
    return visibleResults.findIndex((r) => r.photo.id === lightboxPhotoId);
  }, [lightboxPhotoId, visibleResults]);

  const activeLightboxResult: EvaluatedPhotoResult | null =
    lightboxIndex >= 0 ? visibleResults[lightboxIndex] : null;

  const activeRenameResult: EvaluatedPhotoResult | null = useMemo(() => {
    if (!renameTargetId) return null;
    return evaluatedResults.find((r) => r.photo.id === renameTargetId) ?? null;
  }, [renameTargetId, evaluatedResults]);

  const hasSessionData =
    scanProgress.status !== 'idle' ||
    scannedPhotos.length > 0 ||
    (categoryFilter === 'issues' && integrityIssues.length > 0);

  const canClearAll = Boolean(
    reference ||
      refError ||
      stagedFolder ||
      scannedPhotos.length > 0 ||
      integrityIssues.length > 0 ||
      scanProgress.status !== 'idle'
  );

  // STEP 1 HANDLERS
  const handleReferenceFile = useCallback(
    async (file: File) => {
      setIsAnalyzingRef(true);
      setRefError(null);
      try {
        const analysis = await analyzeReferencePhoto(file);
        const firstFaceId = analysis.faces.length > 0 ? analysis.faces[0].id : null;
        setReference({
          file,
          name: file.name,
          previewUrl: analysis.previewUrl,
          naturalWidth: analysis.naturalWidth,
          naturalHeight: analysis.naturalHeight,
          faces: analysis.faces,
          selectedFaceId: firstFaceId,
        });
        setReviewDecisions({});
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Unable to analyze reference photo';
        setRefError(message);
        showToast(message);
      } finally {
        setIsAnalyzingRef(false);
      }
    },
    [showToast]
  );

  const handleBrowseReference = useCallback(async (): Promise<boolean> => {
    const desktop = getDesktopBridge();
    if (!desktop?.selectReferencePhoto) {
      return false;
    }
    try {
      const file = await desktop.selectReferencePhoto();
      if (file) {
        await handleReferenceFile(file);
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to open reference photo';
      setRefError(message);
      showToast(message);
    }
    return true;
  }, [handleReferenceFile, showToast]);

  const handleClearReference = useCallback(() => {
    setReference(null);
    setRefError(null);
  }, []);

  const handlePasteReference = useCallback(async () => {
    if (scanProgress.status === 'scanning' || scanProgress.status === 'paused') {
      showToast('Cancel the active search before changing the reference photo');
      return;
    }

    // 1. Native Tauri Windows clipboard reader (works offline without HTTPS clipboard permissions)
    const desktop = getDesktopBridge();
    if (desktop?.readClipboardImage) {
      try {
        const nativeFile = await desktop.readClipboardImage();
        if (nativeFile) {
          await handleReferenceFile(nativeFile);
          showToast('Pasted reference photo');
          return;
        }
        showToast('No image found in clipboard');
        return;
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Unable to read clipboard image'
        );
        return;
      }
    }

    // 2. Web Clipboard API fallback
    if (!navigator.clipboard || typeof navigator.clipboard.read !== 'function') {
      showToast('Press Ctrl+V to paste an image from your clipboard');
      return;
    }

    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const imageType = item.types.find((t) => t.startsWith('image/'));
        if (imageType) {
          const blob = await item.getType(imageType);
          const ext = imageType.split('/')[1]?.split(';')[0] || 'png';
          const file = new File([blob], `pasted-reference.${ext}`, {type: imageType});
          await handleReferenceFile(file);
          showToast('Pasted reference photo');
          return;
        }
      }
      showToast('No image found in clipboard');
    } catch {
      showToast('Press Ctrl+V to paste an image from your clipboard');
    }
  }, [handleReferenceFile, scanProgress.status, showToast]);

  // Global Ctrl+V / Cmd+V listener for pasting a reference photo anywhere in the app
  useEffect(() => {
    const onWindowPaste = (e: ClipboardEvent) => {
      if (scanProgress.status === 'scanning' || scanProgress.status === 'paused') return;

      const activeEl = document.activeElement;
      if (
        activeEl &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          (activeEl as HTMLElement).isContentEditable)
      ) {
        return;
      }

      const data = e.clipboardData;
      let imageFile: File | null = null;
      if (data?.items) {
        for (let i = 0; i < data.items.length; i++) {
          const item = data.items[i];
          if (item.kind === 'file') {
            const candidate = item.getAsFile();
            if (
              candidate &&
              (candidate.type.startsWith('image/') ||
                isSupportedPhotoExtension(candidate.name))
            ) {
              imageFile = candidate;
              break;
            }
          }
        }
      }
      if (!imageFile && data?.files) {
        for (let i = 0; i < data.files.length; i++) {
          const candidate = data.files[i];
          if (
            candidate.type.startsWith('image/') ||
            isSupportedPhotoExtension(candidate.name)
          ) {
            imageFile = candidate;
            break;
          }
        }
      }

      if (imageFile) {
        e.preventDefault();
        const namedFile =
          imageFile.name && imageFile.name.trim().length > 0
            ? imageFile
            : new File(
                [imageFile],
                `pasted-reference.${imageFile.type.split('/')[1] || 'png'}`,
                {type: imageFile.type || 'image/png'}
              );
        void handleReferenceFile(namedFile);
        showToast('Pasted reference photo');
        return;
      }

      // In Tauri Windows .exe, fall back to native clipboard image read on Ctrl+V
      const desktop = getDesktopBridge();
      if (desktop?.readClipboardImage) {
        e.preventDefault();
        void handlePasteReference();
      }
    };

    window.addEventListener('paste', onWindowPaste);
    return () => window.removeEventListener('paste', onWindowPaste);
  }, [handlePasteReference, handleReferenceFile, scanProgress.status, showToast]);

  const handleSelectFace = useCallback((faceId: string) => {
    setReference((prev) => (prev ? {...prev, selectedFaceId: faceId} : prev));
    setReviewDecisions({});
    setSelectedIds(new Set());
  }, []);

  // STEP 2 HANDLERS: NATIVE FOLDER DISCOVERY (STAGING ONLY, EXPLICIT START)
  const applyStagedFolder = useCallback(
    (selection: StagedFolderSelection) => {
      setStagedFolder(selection);
      setScannedPhotos([]);
      setSelectedIds(new Set());
      setReviewDecisions({});
      setIntegrityIssues(selection.discoveryIssues);
      setScanProgress({
        ...INITIAL_PROGRESS,
        total: selection.files.length,
        issuesCount: selection.discoveryIssues.length,
        backend: getActiveEngineBackend(),
      });
      if (selection.files.length === 0) {
        showToast(
          selection.discoveryIssues.length > 0
            ? `No supported photos found (${selection.discoveryIssues.length} skipped)`
            : 'No supported photos found in that folder'
        );
      } else {
        showToast(
          `Folder ready: ${selection.files.length.toLocaleString()} photos across ${selection.folderCount} ${
            selection.folderCount === 1 ? 'folder' : 'folders'
          }`
        );
      }
    },
    [showToast]
  );

  const handleSelectFolder = useCallback(async () => {
    setIsDiscoveringFolder(true);
    try {
      const selection = await selectAndDiscoverTargetFolder();
      if (selection) {
        applyStagedFolder(selection);
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'FALLBACK_REQUIRED') {
        fallbackFolderInputRef.current?.click();
      } else {
        showToast(err instanceof Error ? err.message : 'Unable to access folder');
      }
    } finally {
      setIsDiscoveringFolder(false);
    }
  }, [applyStagedFolder, showToast]);

  const handleFallbackFolderChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const list = e.target.files;
      if (list && list.length > 0) {
        const selection = discoverFromFileList(list);
        applyStagedFolder(selection);
      }
      e.target.value = '';
    },
    [applyStagedFolder]
  );

  // STEP 3 HANDLERS: BATCHED ASYNC RECURSIVE SEARCH WITH PAUSE / RESUME / CANCEL
  const waitIfPaused = useCallback(async (signal: AbortSignal) => {
    if (!isPausedRef.current) return;
    await new Promise<void>((resolve) => {
      const onAbort = () => {
        resumeResolverRef.current = null;
        resolve();
      };
      signal.addEventListener('abort', onAbort, {once: true});
      resumeResolverRef.current = () => {
        signal.removeEventListener('abort', onAbort);
        resolve();
      };
    });
  }, []);

  const handlePauseScan = useCallback(() => {
    if (!isPausedRef.current) {
      isPausedRef.current = true;
      pausedAtRef.current = performance.now();
    }
    setScanProgress((prev) =>
      prev.status === 'scanning' ? {...prev, status: 'paused', etaSeconds: null} : prev
    );
  }, []);

  const handleResumeScan = useCallback(() => {
    if (pausedAtRef.current !== null) {
      const pauseDelta = Math.max(0, performance.now() - pausedAtRef.current);
      accumulatedPauseMsRef.current += pauseDelta;
      // Shift rolling window timestamps forward by pauseDelta so pause duration never skews live speed
      rollingSamplesRef.current = rollingSamplesRef.current.map((sample) => ({
        t: sample.t + pauseDelta,
        count: sample.count,
      }));
      pausedAtRef.current = null;
    }
    isPausedRef.current = false;
    setScanProgress((prev) =>
      prev.status === 'paused' ? {...prev, status: 'scanning'} : prev
    );
    const resolver = resumeResolverRef.current;
    resumeResolverRef.current = null;
    resolver?.();
  }, []);

  const handleCancelScan = useCallback(() => {
    if (pausedAtRef.current !== null) {
      accumulatedPauseMsRef.current += Math.max(0, performance.now() - pausedAtRef.current);
      pausedAtRef.current = null;
    }
    isPausedRef.current = false;
    abortControllerRef.current?.abort();
    const resolver = resumeResolverRef.current;
    resumeResolverRef.current = null;
    resolver?.();
  }, []);

  const handleClearAll = useCallback(() => {
    scanSessionRef.current += 1;
    isPausedRef.current = false;
    pausedAtRef.current = null;
    accumulatedPauseMsRef.current = 0;
    rollingSamplesRef.current = [];
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    const resolver = resumeResolverRef.current;
    resumeResolverRef.current = null;
    resolver?.();

    setReference(null);
    setRefError(null);
    setIsAnalyzingRef(false);
    setStagedFolder(null);
    setScannedPhotos([]);
    setIntegrityIssues([]);
    setSelectedIds(new Set());
    setReviewDecisions({});
    setSearchQuery('');
    setCategoryFilter('matches');
    setLightboxPhotoId(null);
    setRenameTargetId(null);
    setScanProgress({
      ...INITIAL_PROGRESS,
      backend: getActiveEngineBackend(),
    });
    showToast('Cleared reference, folder, and search results');
  }, [showToast]);

  const handleStartSearch = useCallback(async () => {
    if (!selectedRefFace || !stagedFolder || stagedFolder.files.length === 0) return;

    // Abort any lingering run and establish a fresh session id
    abortControllerRef.current?.abort();
    const runSessionId = scanSessionRef.current + 1;
    scanSessionRef.current = runSessionId;
    const controller = new AbortController();
    abortControllerRef.current = controller;
    isPausedRef.current = false;
    resumeResolverRef.current = null;

    const backend = await ensureFaceModelsLoaded((msg) => setModelStatus(msg));
    if (scanSessionRef.current !== runSessionId) return;

    const files = stagedFolder.files;
    const baseIssues = [...stagedFolder.discoveryIssues];

    const startedAt = performance.now();
    pausedAtRef.current = null;
    accumulatedPauseMsRef.current = 0;
    rollingSamplesRef.current = [{t: startedAt, count: 0}];
    let smoothedSpeed: number | null = null;
    const ROLLING_WINDOW_MS = 5000;
    const SPEED_EMA_ALPHA = 0.35;

    setScannedPhotos([]);
    setSelectedIds(new Set());
    setReviewDecisions({});
    setIntegrityIssues(baseIssues);
    setCategoryFilter('matches');
    setScanProgress({
      total: files.length,
      processed: 0,
      facesDetected: 0,
      highMatches: 0,
      reviewMatches: 0,
      cacheHits: 0,
      issuesCount: baseIssues.length,
      currentFile: files[0]?.relativePath ?? '',
      status: 'scanning',
      backend,
      photosPerSec: null,
      etaSeconds: null,
      elapsedMs: 0,
    });

    const seenHashes = new Map<string, string>();
    const refDescriptor = selectedRefFace.descriptor;
    const effReview = Math.min(reviewThreshold, highThreshold);

    let processed = 0;
    let facesDetected = 0;
    let highMatches = 0;
    let reviewMatches = 0;
    let cacheHits = 0;
    let issuesCount = baseIssues.length;

    const processSingleTarget = async (
      target: StagedTargetFile
    ): Promise<{photo?: ScannedPhoto; issue?: ScanIntegrityIssue; wasCacheHit?: boolean}> => {
      try {
        const {blob, sha256} = await readTargetFileWithHash(target);
        if (controller.signal.aborted) return {};

        const existingPath = seenHashes.get(sha256);
        if (existingPath) {
          return {
            issue: makeRuntimeIssue(
              'duplicate',
              target,
              'Byte-identical duplicate skipped to prevent duplicate results',
              existingPath
            ),
          };
        }
        seenHashes.set(sha256, target.fullPath);

        if (useCache) {
          const cached = await getCachedEmbeddingsByHash(sha256);
          if (cached) {
            const thumbnailUrl = await generateThumbnailFromBlob(blob, target.name);
            return {
              wasCacheHit: true,
              photo: {
                id: target.id,
                name: target.name,
                relativePath: target.relativePath,
                fullPath: target.fullPath,
                folderPath: target.folderPath,
                size: target.size,
                lastModified: target.lastModified,
                contentHash: sha256,
                width: cached.width,
                height: cached.height,
                thumbnailUrl,
                faces: cached.faces,
                fromCache: true,
                source: target.source,
                file: target.file,
                fileHandle: target.fileHandle,
                status: 'indexed',
              },
            };
          }
        }

        const extracted = await extractPhotoFacesFromBlob(blob, target.name);
        if (useCache) {
          void setCachedEmbeddingsByHash(sha256, {
            width: extracted.width,
            height: extracted.height,
            faces: extracted.faces,
          });
        }

        return {
          wasCacheHit: false,
          photo: {
            id: target.id,
            name: target.name,
            relativePath: target.relativePath,
            fullPath: target.fullPath,
            folderPath: target.folderPath,
            size: target.size,
            lastModified: target.lastModified,
            contentHash: sha256,
            width: extracted.width,
            height: extracted.height,
            thumbnailUrl: extracted.thumbnailUrl,
            faces: extracted.faces,
            fromCache: false,
            source: target.source,
            file: target.file,
            fileHandle: target.fileHandle,
            status: 'indexed',
          },
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to process photograph';
        const isUnreadable =
          msg.toLowerCase().includes('unreadable') ||
          msg.toLowerCase().includes('corrupt') ||
          msg.toLowerCase().includes('invalid image');
        return {
          issue: makeRuntimeIssue(isUnreadable ? 'unreadable' : 'error', target, msg),
        };
      }
    };

    for (let i = 0; i < files.length; i += batchSize) {
      await waitIfPaused(controller.signal);
      if (controller.signal.aborted) break;

      const batch = files.slice(i, i + batchSize);
      setScanProgress((prev) => ({
        ...prev,
        currentFile: batch[0]?.relativePath ?? prev.currentFile,
      }));

      const outcomes = await Promise.all(batch.map((target) => processSingleTarget(target)));
      if (controller.signal.aborted || scanSessionRef.current !== runSessionId) break;

      const newPhotos: ScannedPhoto[] = [];
      const newIssues: ScanIntegrityIssue[] = [];

      for (const out of outcomes) {
        processed += 1;
        if (out.photo) {
          newPhotos.push(out.photo);
          facesDetected += out.photo.faces.length;
          if (out.wasCacheHit) cacheHits += 1;

          // Track live potential match counters against the single selected reference face
          let bestScore = 0;
          for (const face of out.photo.faces) {
            const dist = euclideanDistance(refDescriptor, face.descriptor);
            const score = distanceToSimilarityScore(dist);
            if (score > bestScore) bestScore = score;
          }
          if (out.photo.faces.length > 0) {
            if (bestScore >= highThreshold) highMatches += 1;
            else if (bestScore >= effReview) reviewMatches += 1;
          }
        }
        if (out.issue) {
          newIssues.push(out.issue);
          issuesCount += 1;
        }
      }

      if (scanSessionRef.current !== runSessionId) break;

      if (newPhotos.length > 0) {
        setScannedPhotos((prev) => [...prev, ...newPhotos]);
      }
      if (newIssues.length > 0) {
        setIntegrityIssues((prev) => [...prev, ...newIssues]);
      }

      const now = performance.now();
      const currentPausedMs =
        accumulatedPauseMsRef.current +
        (pausedAtRef.current !== null ? Math.max(0, now - pausedAtRef.current) : 0);
      const activeElapsedMs = Math.max(1, now - startedAt - currentPausedMs);

      const samples = rollingSamplesRef.current;
      samples.push({t: now, count: processed});
      while (samples.length > 2 && now - samples[1].t > ROLLING_WINDOW_MS) {
        samples.shift();
      }

      const anchor = samples[0];
      const windowMs = now - anchor.t;
      const windowCount = processed - anchor.count;
      let instantRate: number | null = null;
      if (windowMs >= 120 && windowCount > 0) {
        instantRate = windowCount / (windowMs / 1000);
      } else if (activeElapsedMs >= 150 && processed > 0) {
        instantRate = processed / (activeElapsedMs / 1000);
      }

      if (instantRate !== null && Number.isFinite(instantRate) && instantRate > 0) {
        smoothedSpeed =
          smoothedSpeed === null
            ? instantRate
            : SPEED_EMA_ALPHA * instantRate + (1 - SPEED_EMA_ALPHA) * smoothedSpeed;
      }

      const remaining = Math.max(0, files.length - processed);
      const etaSeconds =
        !isPausedRef.current && smoothedSpeed !== null && smoothedSpeed > 0.01 && remaining > 0
          ? remaining / smoothedSpeed
          : null;

      setScanProgress({
        total: files.length,
        processed,
        facesDetected,
        highMatches,
        reviewMatches,
        cacheHits,
        issuesCount,
        currentFile: batch[batch.length - 1]?.relativePath ?? '',
        status: isPausedRef.current ? 'paused' : 'scanning',
        backend,
        photosPerSec: smoothedSpeed,
        etaSeconds,
        elapsedMs: activeElapsedMs,
      });

      // Yield briefly to keep UI responsive on large collections
      await new Promise((r) => window.setTimeout(r, 0));
    }

    if (scanSessionRef.current !== runSessionId) {
      return;
    }

    const cancelled = controller.signal.aborted;
    const endNow = performance.now();
    const totalPausedMs =
      accumulatedPauseMsRef.current +
      (pausedAtRef.current !== null ? Math.max(0, endNow - pausedAtRef.current) : 0);
    const finalElapsedMs = Math.max(1, endNow - startedAt - totalPausedMs);
    const averageSpeed = processed > 0 ? processed / (finalElapsedMs / 1000) : null;

    setScanProgress((prev) => ({
      ...prev,
      processed,
      facesDetected,
      highMatches,
      reviewMatches,
      cacheHits,
      issuesCount,
      currentFile: '',
      status: cancelled ? 'cancelled' : 'completed',
      photosPerSec: averageSpeed,
      etaSeconds: null,
      elapsedMs: finalElapsedMs,
    }));

    showToast(
      cancelled
        ? `Search cancelled after ${processed.toLocaleString()} files`
        : `Search complete · ${highMatches} high confidence, ${reviewMatches} review required`
    );
  }, [
    selectedRefFace,
    stagedFolder,
    batchSize,
    useCache,
    highThreshold,
    reviewThreshold,
    waitIfPaused,
    showToast,
  ]);

  // THRESHOLD HANDLERS
  const handleHighThresholdChange = useCallback((val: number) => {
    setHighThreshold(val);
    setReviewThreshold((prev) => Math.min(prev, val));
  }, []);

  const handleReviewThresholdChange = useCallback(
    (val: number) => {
      setReviewThreshold(Math.min(val, highThreshold));
    },
    [highThreshold]
  );

  // REVIEW, SELECTION & FILE ACTIONS
  const handleSetReviewDecision = useCallback(
    (photoId: string, decision: ReviewDecision) => {
      setReviewDecisions((prev) => ({...prev, [photoId]: decision}));
    },
    []
  );

  const handleToggleSelect = useCallback((photoId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(photoId)) next.delete(photoId);
      else next.add(photoId);
      return next;
    });
  }, []);

  const handleToggleSelectAll = useCallback(() => {
    if (visibleResults.length === 0) return;
    if (visibleSelectedCount === visibleResults.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(visibleResults.map((r) => r.photo.id)));
    }
  }, [visibleResults, visibleSelectedCount]);

  const handleCopyText = useCallback(
    async (text: string, label: string) => {
      try {
        await navigator.clipboard.writeText(text);
        showToast(label);
      } catch {
        showToast('Clipboard permission unavailable');
      }
    },
    [showToast]
  );

  const handleOpenOriginal = useCallback(
    async (result: EvaluatedPhotoResult) => {
      const desktop = getDesktopBridge();
      if (desktop?.isDesktop && result.photo.source === 'desktop') {
        const res = await desktop.openOriginalPhoto(result.photo.fullPath);
        if (!res.ok) {
          showToast(res.error || 'Could not open original file');
        }
        return;
      }
      setLightboxPhotoId(result.photo.id);
    },
    [showToast]
  );

  const handleOpenFolder = useCallback(
    async (result: EvaluatedPhotoResult) => {
      const desktop = getDesktopBridge();
      if (desktop?.isDesktop && result.photo.source === 'desktop') {
        const res = await desktop.openContainingFolder(result.photo.fullPath);
        if (!res.ok) {
          showToast(res.error || 'Could not open containing folder');
        }
        return;
      }
      await handleCopyText(result.photo.folderPath, `Copied folder path: ${result.photo.folderPath}`);
    },
    [handleCopyText, showToast]
  );

  // EXPORTS
  const getExportTargets = useCallback((): EvaluatedPhotoResult[] => {
    if (visibleSelectedCount > 0) {
      return visibleResults.filter((r) => selectedIds.has(r.photo.id));
    }
    return visibleResults;
  }, [visibleResults, selectedIds, visibleSelectedCount]);

  const handleCopyPaths = useCallback(() => {
    const targets = getExportTargets();
    if (targets.length === 0) return;
    const text = targets.map((r) => r.photo.fullPath).join('\n');
    void handleCopyText(
      text,
      `Copied ${targets.length.toLocaleString()} file ${targets.length === 1 ? 'path' : 'paths'}`
    );
  }, [getExportTargets, handleCopyText]);

  const handleOpenRenameModal = useCallback(() => {
    const selectedVisible = visibleResults.filter((r) => selectedIds.has(r.photo.id));
    if (selectedVisible.length !== 1) return;
    setRenameTargetId(selectedVisible[0].photo.id);
  }, [visibleResults, selectedIds]);

  const handleConfirmRename = useCallback(
    async (photoId: string, newStem: string): Promise<{ok: boolean; error?: string}> => {
      const targetPhoto = scannedPhotos.find((p) => p.id === photoId);
      if (!targetPhoto) {
        return {ok: false, error: 'Selected photo is no longer available.'};
      }

      const replacePathFilename = (pathStr: string, nextName: string): string => {
        const lastSlash = Math.max(pathStr.lastIndexOf('/'), pathStr.lastIndexOf('\\'));
        if (lastSlash < 0) return nextName;
        return `${pathStr.slice(0, lastSlash + 1)}${nextName}`;
      };

      let newName = '';
      let newFullPath = '';

      const desktop = getDesktopBridge();
      if (desktop?.isDesktop && targetPhoto.source === 'desktop' && desktop.renamePhotoFile) {
        const res = await desktop.renamePhotoFile(targetPhoto.fullPath, newStem);
        if (!res.ok || !res.newName || !res.newFullPath) {
          return {ok: false, error: res.error || 'Could not rename photo on disk.'};
        }
        newName = res.newName;
        newFullPath = res.newFullPath;
      } else {
        const lastDot = targetPhoto.name.lastIndexOf('.');
        const ext =
          lastDot > 0 && lastDot < targetPhoto.name.length - 1
            ? targetPhoto.name.slice(lastDot)
            : '';
        const candidateName = `${newStem.trim()}${ext}`;
        const movableHandle = targetPhoto.fileHandle as
          | (FileSystemFileHandle & {move?: (name: string) => Promise<void>})
          | undefined;

        if (movableHandle && typeof movableHandle.move === 'function') {
          try {
            await movableHandle.move(candidateName);
            newName = candidateName;
            newFullPath = replacePathFilename(targetPhoto.fullPath, candidateName);
          } catch (err) {
            return {
              ok: false,
              error: err instanceof Error ? err.message : 'Browser denied renaming this file.',
            };
          }
        } else {
          return {
            ok: false,
            error: 'Direct disk renaming requires the Windows desktop app (.exe).',
          };
        }
      }

      const newRelativePath = replacePathFilename(targetPhoto.relativePath, newName);

      setScannedPhotos((prev) =>
        prev.map((p) =>
          p.id === photoId
            ? {
                ...p,
                name: newName,
                fullPath: newFullPath,
                relativePath: newRelativePath,
              }
            : p
        )
      );

      setStagedFolder((prev) =>
        prev
          ? {
              ...prev,
              files: prev.files.map((f) =>
                f.id === photoId
                  ? {
                      ...f,
                      name: newName,
                      fullPath: newFullPath,
                      relativePath: newRelativePath,
                    }
                  : f
              ),
            }
          : prev
      );

      showToast(`Renamed to ${newName}`);
      return {ok: true};
    },
    [scannedPhotos, showToast]
  );

  const handleDownloadZip = useCallback(async () => {
    const targets = getExportTargets();
    if (targets.length === 0) return;
    setIsExportingZip(true);
    setZipProgress(0);
    try {
      await exportMatchesAsZip(targets, {
        preserveFolders,
        onProgress: setZipProgress,
      });
      showToast(`Exported ${targets.length.toLocaleString()} photos to ZIP`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'ZIP export failed');
    } finally {
      setIsExportingZip(false);
    }
  }, [getExportTargets, preserveFolders, showToast]);

  const handleClearCache = useCallback(async () => {
    await clearDescriptorCache();
    showToast('Cleared cached face embeddings');
  }, [showToast]);

  const handlePrevLightbox = useCallback(() => {
    if (visibleResults.length === 0 || lightboxIndex < 0) return;
    const prevIdx = (lightboxIndex - 1 + visibleResults.length) % visibleResults.length;
    setLightboxPhotoId(visibleResults[prevIdx].photo.id);
  }, [visibleResults, lightboxIndex]);

  const handleNextLightbox = useCallback(() => {
    if (visibleResults.length === 0 || lightboxIndex < 0) return;
    const nextIdx = (lightboxIndex + 1) % visibleResults.length;
    setLightboxPhotoId(visibleResults[nextIdx].photo.id);
  }, [visibleResults, lightboxIndex]);

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#0B0C0E] text-[#F3F4F6]">
      {/* Hidden native folder picker fallback for browsers without showDirectoryPicker */}
      <input
        ref={fallbackFolderInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={handleFallbackFolderChange}
      />

      <div id="workspace" className="flex-1 min-h-0 flex flex-row overflow-hidden">
        <InspectorRail
          reference={reference}
          isAnalyzingRef={isAnalyzingRef}
          refError={refError}
          stagedFolder={stagedFolder}
          isDiscoveringFolder={isDiscoveringFolder}
          scanProgress={scanProgress}
          modelStatus={modelStatus}
          batchSize={batchSize}
          useCache={useCache}
          onReferenceFile={handleReferenceFile}
          onBrowseReference={handleBrowseReference}
          onPasteReference={handlePasteReference}
          onClearReference={handleClearReference}
          onSelectFace={handleSelectFace}
          onSelectFolder={handleSelectFolder}
          onBatchSizeChange={setBatchSize}
          onUseCacheChange={setUseCache}
          onStartSearch={handleStartSearch}
          onPauseScan={handlePauseScan}
          onResumeScan={handleResumeScan}
          onCancelScan={handleCancelScan}
          onClearAll={handleClearAll}
          canClearAll={canClearAll}
          onClearCache={handleClearCache}
          onOpenIssuesTab={() => setCategoryFilter('issues')}
        />

        <main className="flex-1 min-w-0 min-h-0 flex flex-col bg-[#0B0C0E]">
          {hasSessionData && (
            <ResultsToolbar
              categoryFilter={categoryFilter}
              counts={categoryCounts}
              highThreshold={highThreshold}
              reviewThreshold={reviewThreshold}
              searchQuery={searchQuery}
              sortBy={sortBy}
              viewMode={viewMode}
              visibleCount={visibleResults.length}
              selectedCount={visibleSelectedCount}
              preserveFolders={preserveFolders}
              isExportingZip={isExportingZip}
              zipProgress={zipProgress}
              onCategoryChange={setCategoryFilter}
              onHighThresholdChange={handleHighThresholdChange}
              onReviewThresholdChange={handleReviewThresholdChange}
              onSearchQueryChange={setSearchQuery}
              onSortChange={setSortBy}
              onViewModeChange={setViewMode}
              onToggleSelectAll={handleToggleSelectAll}
              onPreserveFoldersChange={setPreserveFolders}
              onCopyPaths={handleCopyPaths}
              onRenameSelected={handleOpenRenameModal}
              onDownloadZip={handleDownloadZip}
            />
          )}

          <ResultsLightTable
            hasSessionData={hasSessionData}
            isScanning={scanProgress.status === 'scanning'}
            categoryFilter={categoryFilter}
            results={visibleResults}
            issues={integrityIssues}
            scannedCount={evaluatedResults.length}
            noMatchCount={categoryCounts.none}
            issuesCount={categoryCounts.issues}
            viewMode={viewMode}
            selectedIds={selectedIds}
            onToggleSelect={handleToggleSelect}
            onOpenLightbox={(res) => setLightboxPhotoId(res.photo.id)}
            onOpenOriginal={handleOpenOriginal}
            onOpenFolder={handleOpenFolder}
            onCopyPath={(p) => void handleCopyText(p, 'Copied full file path')}
            onSetReviewDecision={handleSetReviewDecision}
            onCategoryChange={setCategoryFilter}
          />

          <footer className="shrink-0 py-1.5 text-center text-[10px] tracking-wide text-[#525A69] select-none">
            Created by Gil Sayat
          </footer>
        </main>
      </div>

      <LightboxModal
        result={activeLightboxResult}
        referenceFace={selectedRefFace}
        currentIndex={lightboxIndex}
        totalCount={visibleResults.length}
        onClose={() => setLightboxPhotoId(null)}
        onPrev={handlePrevLightbox}
        onNext={handleNextLightbox}
        onCopyPath={(p) => void handleCopyText(p, 'Copied file path')}
        onOpenOriginal={handleOpenOriginal}
        onOpenFolder={handleOpenFolder}
        onSetReviewDecision={handleSetReviewDecision}
      />

      <RenameFileModal
        result={activeRenameResult}
        onClose={() => setRenameTargetId(null)}
        onConfirm={handleConfirmRename}
      />

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 right-4 z-50 rounded-md border border-[#343B48] bg-[#16191F] px-3.5 py-2 text-xs text-[#F3F4F6] shadow-lg"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}

export default App;
