import React, {useRef, useState} from 'react';
import {
  Check,
  ClipboardPaste,
  FolderOpen,
  ImagePlus,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Search,
  Square,
  Trash2,
  UserCheck,
  AlertTriangle,
} from 'lucide-react';
import type {
  DetectedFace,
  FaceQualityLabel,
  ReferencePhotoState,
  ScanProgress,
  StagedFolderSelection,
} from '../types/face';
import {isSupportedPhotoExtension} from '../services/folderScanner';

interface InspectorRailProps {
  reference: ReferencePhotoState | null;
  isAnalyzingRef: boolean;
  refError: string | null;
  stagedFolder: StagedFolderSelection | null;
  isDiscoveringFolder: boolean;
  scanProgress: ScanProgress;
  modelStatus: string;
  batchSize: 1 | 2 | 4;
  useCache: boolean;
  onReferenceFile: (file: File) => void;
  onBrowseReference: () => Promise<boolean>;
  onPasteReference: () => void;
  onClearReference: () => void;
  onSelectFace: (faceId: string) => void;
  onSelectFolder: () => void;
  onBatchSizeChange: (size: 1 | 2 | 4) => void;
  onUseCacheChange: (enabled: boolean) => void;
  onStartSearch: () => void;
  onPauseScan: () => void;
  onResumeScan: () => void;
  onCancelScan: () => void;
  onClearAll: () => void;
  canClearAll: boolean;
  onClearCache: () => void;
  onOpenIssuesTab: () => void;
}

function qualityTextColor(label: FaceQualityLabel): string {
  switch (label) {
    case 'Good':
      return 'text-[#6EE7B7]';
    case 'Fair':
      return 'text-[#E5A93C]';
    case 'Low':
      return 'text-[#FCA5A5]';
  }
}

function formatScanSpeed(photosPerSec: number): string {
  if (photosPerSec >= 100) {
    return `${Math.round(photosPerSec).toLocaleString()} photos/sec`;
  }
  return `${photosPerSec.toFixed(1)} photos/sec`;
}

function formatCompactDuration(totalSeconds: number): string {
  const safeSec = Math.max(0, totalSeconds);
  if (safeSec < 1) return '< 1s';
  const rounded = Math.round(safeSec);
  if (rounded < 60) return `${rounded}s`;
  const hours = Math.floor(rounded / 3600);
  const mins = Math.floor((rounded % 3600) / 60);
  const secs = rounded % 60;
  if (hours > 0) {
    return `${hours}h ${String(mins).padStart(2, '0')}m`;
  }
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

export const InspectorRail: React.FC<InspectorRailProps> = ({
  reference,
  isAnalyzingRef,
  refError,
  stagedFolder,
  isDiscoveringFolder,
  scanProgress,
  modelStatus,
  batchSize,
  useCache,
  onReferenceFile,
  onBrowseReference,
  onPasteReference,
  onClearReference,
  onSelectFace,
  onSelectFolder,
  onBatchSizeChange,
  onUseCacheChange,
  onStartSearch,
  onPauseScan,
  onResumeScan,
  onCancelScan,
  onClearAll,
  canClearAll,
  onClearCache,
  onOpenIssuesTab,
}) => {
  const refInputRef = useRef<HTMLInputElement>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const selectedFace: DetectedFace | null =
    reference?.faces.find((f) => f.id === reference.selectedFaceId) ?? null;

  const isScanning = scanProgress.status === 'scanning';
  const isPaused = scanProgress.status === 'paused';
  const isActiveRun = isScanning || isPaused;
  const hasCompletedRun =
    scanProgress.status === 'completed' || scanProgress.status === 'cancelled';

  const canStartSearch =
    Boolean(selectedFace) &&
    Boolean(stagedFolder && stagedFolder.files.length > 0) &&
    !isActiveRun &&
    !isAnalyzingRef &&
    !isDiscoveringFolder;

  const progressRatio =
    scanProgress.total > 0
      ? Math.min(1, Math.max(0, scanProgress.processed / scanProgress.total))
      : 0;
  const progressPctFloat = progressRatio * 100;
  const progressPct = Math.round(progressPctFloat);

  const totalMatches = scanProgress.highMatches + scanProgress.reviewMatches;

  const handleRefDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file && (file.type.startsWith('image/') || isSupportedPhotoExtension(file.name))) {
      onReferenceFile(file);
    }
  };

  const handleOpenBrowse = async () => {
    if (isActiveRun || isAnalyzingRef) return;
    const handledNatively = await onBrowseReference();
    if (!handledNatively) {
      refInputRef.current?.click();
    }
  };

  return (
    <aside
      aria-label="Reference and folder controls"
      className="w-[260px] xl:w-[304px] shrink-0 h-full border-r border-[#222731] bg-[#111317] flex flex-col overflow-y-auto"
    >
      {/* SIDEBAR TOP UTILITY STRIP: ONE-CLICK CLEAR ALL */}
      <div className="px-4 py-2.5 border-b border-[#222731] flex items-center justify-between gap-2 shrink-0">
        <span className="text-[11px] font-medium text-[#9AA2B1] select-none whitespace-nowrap">
          Search Controls
        </span>
        <button
          type="button"
          onClick={onClearAll}
          disabled={!canClearAll}
          title="Clear reference photo, target folder, and all search results"
          className="inline-flex items-center gap-1 rounded border border-[#272C36] bg-[#16191F] px-2 py-1 text-[11px] font-medium text-[#9AA2B1] hover:border-[#3A4252] hover:bg-[#1D2129] hover:text-[#F3F4F6] disabled:opacity-35 disabled:hover:border-[#272C36] disabled:hover:bg-[#16191F] disabled:hover:text-[#9AA2B1] transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-3 h-3" />
          Clear All
        </button>
      </div>

      {/* STEP 1: REFERENCE PHOTO & SINGLE-FACE SELECTION */}
      <section className="p-4 border-b border-[#222731]">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#9AA2B1] whitespace-nowrap">
            1. Reference
          </h2>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onPasteReference}
              disabled={isActiveRun || isAnalyzingRef}
              title="Paste image from clipboard (Ctrl+V)"
              className="inline-flex items-center gap-1 text-[11px] text-[#9AA2B1] hover:text-[#E5A93C] disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
            >
              <ClipboardPaste className="w-3 h-3" />
              Paste
            </button>
            {reference && (
              <button
                type="button"
                onClick={onClearReference}
                disabled={isActiveRun}
                className="text-[11px] text-[#697282] hover:text-[#F3F4F6] disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
              >
                Replace
              </button>
            )}
          </div>
        </div>

        <input
          ref={refInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/bmp"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onReferenceFile(file);
            e.target.value = '';
          }}
        />

        {!reference ? (
          <div
            role="button"
            tabIndex={0}
            onClick={() => void handleOpenBrowse()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                void handleOpenBrowse();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setIsDragOver(true);
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={handleRefDrop}
            className={`group rounded-md border border-dashed px-4 py-6 text-center transition-colors duration-150 cursor-pointer ${
              isDragOver
                ? 'border-[#E5A93C] bg-[#E5A93C]/8'
                : 'border-[#272C36] bg-[#16191F] hover:border-[#3A4252]'
            }`}
          >
            {isAnalyzingRef ? (
              <div className="flex flex-col items-center gap-2 py-2">
                <Loader2 className="w-5 h-5 text-[#E5A93C] animate-spin" />
                <p className="text-xs text-[#F3F4F6] font-medium">Detecting faces...</p>
                <p className="text-[11px] text-[#697282]">{modelStatus}</p>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-1.5">
                <ImagePlus className="w-5 h-5 text-[#9AA2B1] group-hover:text-[#E5A93C] transition-colors" />
                <p className="text-xs font-medium text-[#F3F4F6]">Drop or paste photo</p>
                <p className="text-[11px] text-[#697282]">
                  Click to browse or press Ctrl+V
                </p>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            {/* Reference photo with proportional numbered bounding boxes */}
            <div className="relative rounded-md overflow-hidden border border-[#272C36] bg-[#0B0C0E] flex items-center justify-center">
              <div
                className="relative w-full"
                style={{
                  aspectRatio: `${reference.naturalWidth} / ${reference.naturalHeight}`,
                  maxHeight: '210px',
                }}
              >
                <img
                  src={reference.previewUrl}
                  alt={reference.name}
                  className="w-full h-full object-contain block"
                />
                {reference.faces.map((face) => {
                  const isSelected = face.id === reference.selectedFaceId;
                  const leftPct = (face.box.x / reference.naturalWidth) * 100;
                  const topPct = (face.box.y / reference.naturalHeight) * 100;
                  const widthPct = (face.box.width / reference.naturalWidth) * 100;
                  const heightPct = (face.box.height / reference.naturalHeight) * 100;

                  return (
                    <button
                      key={face.id}
                      type="button"
                      onClick={() => onSelectFace(face.id)}
                      title={`Select Face #${face.index} (${face.quality.label} quality)`}
                      aria-label={`Select Face #${face.index}`}
                      aria-pressed={isSelected}
                      style={{
                        left: `${leftPct}%`,
                        top: `${topPct}%`,
                        width: `${widthPct}%`,
                        height: `${heightPct}%`,
                      }}
                      className={`absolute rounded-[2px] border-2 transition-all duration-150 cursor-pointer ${
                        isSelected
                          ? 'border-[#E5A93C] shadow-[0_0_0_1px_rgba(11,12,14,0.9)] z-10'
                          : 'border-white/50 hover:border-white/90 bg-black/15'
                      }`}
                    >
                      <span
                        className={`absolute -top-4 left-0 px-1 text-[10px] font-mono font-semibold leading-3.5 rounded-t-[2px] tabular-nums ${
                          isSelected
                            ? 'bg-[#E5A93C] text-[#0B0C0E]'
                            : 'bg-[#0B0C0E]/85 text-[#F3F4F6]'
                        }`}
                      >
                        #{face.index}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Multi-face selectable thumbnails */}
            {reference.faces.length > 0 ? (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#9AA2B1]">
                    {reference.faces.length === 1
                      ? '1 face detected (auto-selected)'
                      : `${reference.faces.length} faces detected — pick one`}
                  </span>
                  {selectedFace && (
                    <span className="font-mono text-[#E5A93C] tabular-nums">
                      Face #{selectedFace.index}
                    </span>
                  )}
                </div>

                {reference.faces.length > 1 && (
                  <div
                    role="radiogroup"
                    aria-label="Select one reference face"
                    className="grid grid-cols-4 gap-1.5"
                  >
                    {reference.faces.map((face) => {
                      const isSelected = face.id === reference.selectedFaceId;
                      return (
                        <button
                          key={face.id}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          onClick={() => onSelectFace(face.id)}
                          className={`relative rounded overflow-hidden border transition-all cursor-pointer ${
                            isSelected
                              ? 'border-[#E5A93C] ring-1 ring-[#E5A93C]/40'
                              : 'border-[#272C36] opacity-65 hover:opacity-100'
                          }`}
                        >
                          <img
                            src={face.thumbnailUrl}
                            alt={`Face #${face.index}`}
                            className="w-full aspect-square object-cover block"
                          />
                          <span
                            className={`absolute bottom-0 left-0 right-0 px-1 py-0.5 text-[10px] font-mono tabular-nums flex items-center justify-between ${
                              isSelected
                                ? 'bg-[#E5A93C] text-[#0B0C0E] font-semibold'
                                : 'bg-[#0B0C0E]/85 text-[#F3F4F6]'
                            }`}
                          >
                            <span>#{face.index}</span>
                            {isSelected && <Check className="w-2.5 h-2.5" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Selected Face Preview */}
                {selectedFace && (
                  <div className="rounded-md border border-[#272C36] bg-[#16191F] p-2.5 flex items-center gap-2.5">
                    <img
                      src={selectedFace.thumbnailUrl}
                      alt={`Selected Face #${selectedFace.index}`}
                      className="w-12 h-12 rounded border border-[#E5A93C]/70 object-cover shrink-0 bg-[#0B0C0E]"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-xs font-medium text-[#F3F4F6]">
                        <UserCheck className="w-3.5 h-3.5 text-[#E5A93C] shrink-0" />
                        <span className="truncate">Selected Face #{selectedFace.index}</span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#9AA2B1] tabular-nums truncate">
                        <span className={qualityTextColor(selectedFace.quality.label)}>
                          {selectedFace.quality.label}
                        </span>
                        {' · '}
                        {selectedFace.quality.faceWidthPx}×{selectedFace.quality.faceHeightPx}px
                        {' · '}
                        {selectedFace.quality.notes[0]}
                      </div>
                      <p className="mt-0.5 text-[10px] text-[#697282] truncate">
                        Only this face will be matched
                      </p>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded border border-[#7F1D1D]/60 bg-[#7F1D1D]/15 px-3 py-2 text-[11px] text-[#FCA5A5]">
                No valid face detected. Try a clearer, front-facing photo.
              </div>
            )}
          </div>
        )}

        {refError && (
          <p className="mt-2 text-[11px] text-[#FCA5A5] leading-snug">{refError}</p>
        )}
      </section>

      {/* STEP 2: TARGET FOLDER & EXPLICIT SEARCH CONTROLS */}
      <section className="p-4 border-b border-[#222731] space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#9AA2B1]">
            2. Target Folder
          </h2>
          {stagedFolder && (
            <span className="text-[10px] font-mono text-[#697282] tabular-nums">
              {stagedFolder.folderCount} {stagedFolder.folderCount === 1 ? 'folder' : 'folders'}
            </span>
          )}
        </div>

        {/* Single native folder selector button — NO drag-and-drop */}
        <button
          type="button"
          onClick={onSelectFolder}
          disabled={isActiveRun || isDiscoveringFolder}
          className="w-full inline-flex items-center justify-center gap-2 rounded-md border border-[#272C36] bg-[#16191F] px-3 py-2 text-xs font-medium text-[#F3F4F6] hover:border-[#3A4252] hover:bg-[#1D2129] disabled:opacity-45 transition-colors duration-150 cursor-pointer"
        >
          {isDiscoveringFolder ? (
            <>
              <Loader2 className="w-3.5 h-3.5 text-[#E5A93C] animate-spin" />
              Reading folder tree...
            </>
          ) : (
            <>
              <FolderOpen className="w-3.5 h-3.5 text-[#E5A93C]" />
              {stagedFolder ? 'Change Folder...' : 'Select Folder...'}
            </>
          )}
        </button>

        {/* Staged Folder Summary */}
        {stagedFolder && (
          <div className="rounded-md border border-[#222731] bg-[#16191F]/70 px-3 py-2 space-y-1">
            <p
              className="text-xs font-medium text-[#F3F4F6] truncate"
              title={stagedFolder.rootPath}
            >
              {stagedFolder.rootName}
            </p>
            <div className="flex items-center justify-between text-[11px] text-[#9AA2B1] tabular-nums">
              <span>{stagedFolder.files.length.toLocaleString()} photos queued</span>
              {stagedFolder.discoveryIssues.length > 0 && (
                <button
                  type="button"
                  onClick={onOpenIssuesTab}
                  className="inline-flex items-center gap-1 text-[#E5A93C] hover:underline cursor-pointer"
                >
                  <AlertTriangle className="w-3 h-3" />
                  {stagedFolder.discoveryIssues.length} skipped
                </button>
              )}
            </div>
            <p className="text-[10px] text-[#697282]">
              Read-only · JPG, PNG, WebP, BMP (HEIC skipped)
            </p>
          </div>
        )}

        {/* Batch size & Embedding Cache Controls */}
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-[#9AA2B1]">Batch</span>
            <div className="inline-flex rounded border border-[#272C36] bg-[#0B0C0E] p-0.5">
              {([1, 2, 4] as const).map((size) => (
                <button
                  key={size}
                  type="button"
                  disabled={isActiveRun}
                  onClick={() => onBatchSizeChange(size)}
                  className={`px-2 py-0.5 text-[11px] font-mono tabular-nums rounded-[3px] transition-colors cursor-pointer disabled:opacity-45 ${
                    batchSize === size
                      ? 'bg-[#272C36] text-[#F3F4F6] font-semibold'
                      : 'text-[#697282] hover:text-[#9AA2B1]'
                  }`}
                >
                  {size}
                </button>
              ))}
            </div>
          </div>

          <label className="inline-flex items-center gap-1.5 text-[11px] text-[#9AA2B1] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={useCache}
              disabled={isActiveRun}
              onChange={(e) => onUseCacheChange(e.target.checked)}
              className="accent-[#E5A93C] rounded cursor-pointer"
            />
            Cache hashes
          </label>
        </div>

        {/* Explicit Start / Pause / Resume / Cancel Actions */}
        {!isActiveRun ? (
          <button
            type="button"
            onClick={onStartSearch}
            disabled={!canStartSearch}
            className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-[#E5A93C] px-3 py-2 text-xs font-semibold text-[#0B0C0E] hover:bg-[#F0BA54] disabled:bg-[#1D2129] disabled:text-[#697282] disabled:border disabled:border-[#272C36] transition-colors duration-150 cursor-pointer disabled:cursor-not-allowed"
          >
            {hasCompletedRun ? (
              <>
                <RotateCcw className="w-3.5 h-3.5" />
                Start Search Again
              </>
            ) : (
              <>
                <Search className="w-3.5 h-3.5" />
                Start Search
              </>
            )}
          </button>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {isScanning ? (
              <button
                type="button"
                onClick={onPauseScan}
                className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#E5A93C]/50 bg-[#E5A93C]/12 px-3 py-2 text-xs font-medium text-[#E5A93C] hover:bg-[#E5A93C]/20 transition-colors cursor-pointer"
              >
                <Pause className="w-3.5 h-3.5" />
                Pause
              </button>
            ) : (
              <button
                type="button"
                onClick={onResumeScan}
                className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[#E5A93C] px-3 py-2 text-xs font-semibold text-[#0B0C0E] hover:bg-[#F0BA54] transition-colors cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                Resume
              </button>
            )}
            <button
              type="button"
              onClick={onCancelScan}
              className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#7F1D1D]/70 bg-[#7F1D1D]/15 px-3 py-2 text-xs font-medium text-[#FCA5A5] hover:bg-[#7F1D1D]/30 transition-colors cursor-pointer"
            >
              <Square className="w-3 h-3" />
              Cancel
            </button>
          </div>
        )}

        {!isActiveRun && !canStartSearch && (
          <p className="text-[11px] text-[#697282]">
            {!selectedFace
              ? 'Upload a reference photo and select one face first.'
              : !stagedFolder
                ? 'Choose a target folder to search.'
                : 'No supported photos found in the selected folder.'}
          </p>
        )}
      </section>

      {/* LIVE PROGRESS & INTEGRITY SUMMARY */}
      {(isActiveRun || hasCompletedRun) && (
        <section className="p-4 border-b border-[#222731] space-y-2.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-medium text-[#F3F4F6]">
              {isScanning
                ? 'Searching folder...'
                : isPaused
                  ? 'Search paused'
                  : scanProgress.status === 'cancelled'
                    ? 'Search cancelled'
                    : 'Search complete'}
            </span>
            <span
              className={`font-mono tabular-nums ${
                scanProgress.status === 'completed'
                  ? 'text-[#6EE7B7]'
                  : isPaused
                    ? 'text-[#9AA2B1]'
                    : 'text-[#E5A93C]'
              }`}
            >
              {progressPct}%
            </span>
          </div>

          <div
            role="progressbar"
            aria-label="Folder scan progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progressPct}
            className="relative h-2 w-full rounded-full bg-[#1D2129] border border-[#272C36]/80 overflow-hidden"
          >
            {/* Subtle warmup sweep while the first batch is still decoding */}
            {isScanning && progressRatio === 0 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 overflow-hidden"
              >
                <div className="scan-progress-sheen-warmup h-full w-1/2" />
              </div>
            )}

            {/* GPU-composited smooth fill */}
            <div
              className={`scan-progress-fill h-full w-full origin-left rounded-full ${
                isPaused
                  ? 'bg-[#9AA2B1]'
                  : scanProgress.status === 'completed'
                    ? 'bg-[#34D399]'
                    : 'bg-[#E5A93C]'
              }`}
              style={{transform: `scaleX(${progressRatio})`}}
            />

            {/* Subtle moving sheen clipped strictly to the filled bar width while scanning */}
            {isScanning && progressRatio > 0 && progressRatio < 1 && (
              <div
                aria-hidden="true"
                className="scan-progress-sheen-clip pointer-events-none absolute inset-0 overflow-hidden"
                style={{
                  clipPath: `inset(0 ${(100 - progressPctFloat).toFixed(2)}% 0 0 round 9999px)`,
                }}
              >
                <div className="scan-progress-sheen h-full w-1/2" />
              </div>
            )}
          </div>

          {/* Live speed & ETA telemetry line */}
          <div className="flex items-center justify-between gap-2 text-[10px] font-mono tabular-nums">
            <span className="text-[#F3F4F6] whitespace-nowrap truncate">
              {isScanning || isPaused
                ? scanProgress.photosPerSec !== null
                  ? formatScanSpeed(scanProgress.photosPerSec)
                  : 'Warming up...'
                : scanProgress.photosPerSec !== null
                  ? `Avg ${formatScanSpeed(scanProgress.photosPerSec)}`
                  : '0.0 photos/sec'}
            </span>
            <span className="text-[#9AA2B1] whitespace-nowrap shrink-0">
              {isScanning
                ? scanProgress.etaSeconds !== null
                  ? `~${formatCompactDuration(scanProgress.etaSeconds)} left`
                  : scanProgress.processed > 0
                    ? 'Finishing...'
                    : 'Estimating...'
                : isPaused
                  ? 'Paused'
                  : scanProgress.status === 'cancelled'
                    ? `Stopped · ${formatCompactDuration(scanProgress.elapsedMs / 1000)}`
                    : `Done in ${formatCompactDuration(scanProgress.elapsedMs / 1000)}`}
            </span>
          </div>

          {scanProgress.currentFile && isActiveRun && (
            <p
              className="text-[10px] font-mono text-[#697282] truncate"
              title={scanProgress.currentFile}
            >
              {scanProgress.currentFile}
            </p>
          )}

          {/* 4-stat live tabular strip */}
          <div className="grid grid-cols-2 gap-x-3 gap-y-2 pt-1 text-[11px] tabular-nums">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-[#697282]">
                Files Scanned
              </div>
              <div className="font-mono text-[#F3F4F6]">
                {scanProgress.processed.toLocaleString()} / {scanProgress.total.toLocaleString()}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-[#697282]">
                Faces Detected
              </div>
              <div className="font-mono text-[#F3F4F6]">
                {scanProgress.facesDetected.toLocaleString()}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-[#697282]">
                Potential Matches
              </div>
              <div className="font-mono text-[#E5A93C]">
                {totalMatches.toLocaleString()}
                {scanProgress.reviewMatches > 0 && (
                  <span className="text-[#9AA2B1]"> ({scanProgress.reviewMatches} rev)</span>
                )}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-[#697282]">
                Issues Logged
              </div>
              <button
                type="button"
                onClick={onOpenIssuesTab}
                className={`font-mono text-left cursor-pointer hover:underline ${
                  scanProgress.issuesCount > 0 ? 'text-[#FCA5A5]' : 'text-[#9AA2B1]'
                }`}
              >
                {scanProgress.issuesCount.toLocaleString()}
              </button>
            </div>
          </div>

          {scanProgress.cacheHits > 0 && (
            <p className="text-[10px] text-[#697282] tabular-nums">
              {scanProgress.cacheHits.toLocaleString()} reused from hash cache
            </p>
          )}
        </section>
      )}

      {/* FOOTER ENGINE LINE */}
      <div className="mt-auto px-4 py-3 flex items-center justify-between text-[10px] text-[#697282]">
        <span className="font-mono uppercase tracking-wider">
          Offline · {scanProgress.backend}
        </span>
        <button
          type="button"
          onClick={onClearCache}
          disabled={isActiveRun}
          className="inline-flex items-center gap-1 hover:text-[#F3F4F6] disabled:opacity-40 transition-colors cursor-pointer"
          title="Clear cached face embeddings in IndexedDB"
        >
          <Trash2 className="w-3 h-3" />
          Clear cache
        </button>
      </div>
    </aside>
  );
};
