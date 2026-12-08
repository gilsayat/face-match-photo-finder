import React from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  Eye,
  FolderOpen,
  X,
} from 'lucide-react';
import type {
  CategoryFilter,
  EvaluatedPhotoResult,
  FaceQualityLabel,
  IntegrityIssueKind,
  MatchCategory,
  ReviewDecision,
  ScanIntegrityIssue,
  ViewMode,
} from '../types/face';
import {PixelsPhotolabLogo} from './PixelsPhotolabLogo';

interface ResultsLightTableProps {
  hasSessionData: boolean;
  isScanning: boolean;
  categoryFilter: CategoryFilter;
  results: EvaluatedPhotoResult[];
  issues: ScanIntegrityIssue[];
  scannedCount: number;
  noMatchCount: number;
  issuesCount: number;
  viewMode: ViewMode;
  selectedIds: Set<string>;
  onToggleSelect: (photoId: string) => void;
  onOpenLightbox: (result: EvaluatedPhotoResult) => void;
  onOpenOriginal: (result: EvaluatedPhotoResult) => void;
  onOpenFolder: (result: EvaluatedPhotoResult) => void;
  onCopyPath: (path: string) => void;
  onSetReviewDecision: (photoId: string, decision: ReviewDecision) => void;
  onCategoryChange: (cat: CategoryFilter) => void;
}

function categoryMeta(category: MatchCategory): {
  label: string;
  textClass: string;
  boxClass: string;
} {
  switch (category) {
    case 'high':
      return {
        label: 'High Confidence',
        textClass: 'text-[#E5A93C]',
        boxClass: 'border-[#E5A93C] shadow-[0_0_0_1px_rgba(11,12,14,0.85)]',
      };
    case 'review':
      return {
        label: 'Review Required',
        textClass: 'text-[#93C5FD]',
        boxClass: 'border-[#60A5FA] shadow-[0_0_0_1px_rgba(11,12,14,0.85)]',
      };
    case 'none':
      return {
        label: 'No Match',
        textClass: 'text-[#9AA2B1]',
        boxClass: 'border-[#697282]/80',
      };
  }
}

function qualityColor(label: FaceQualityLabel): string {
  switch (label) {
    case 'Good':
      return 'text-[#6EE7B7]';
    case 'Fair':
      return 'text-[#E5A93C]';
    case 'Low':
      return 'text-[#FCA5A5]';
  }
}

function issueKindLabel(kind: IntegrityIssueKind): {label: string; color: string} {
  switch (kind) {
    case 'permission':
      return {label: 'Permission Error', color: 'text-[#FCA5A5]'};
    case 'unreadable':
      return {label: 'Unreadable File', color: 'text-[#FCA5A5]'};
    case 'unsupported':
      return {label: 'Unsupported / HEIC', color: 'text-[#E5A93C]'};
    case 'duplicate':
      return {label: 'Duplicate Skipped', color: 'text-[#93C5FD]'};
    case 'error':
      return {label: 'Processing Error', color: 'text-[#FCA5A5]'};
  }
}

interface ThumbnailWithFaceBoxProps {
  result: EvaluatedPhotoResult;
  className?: string;
}

const ThumbnailWithFaceBox: React.FC<ThumbnailWithFaceBoxProps> = ({result, className = ''}) => {
  const {photo, bestHit, category} = result;
  const meta = categoryMeta(category);

  const showBox = Boolean(bestHit && photo.width > 0 && photo.height > 0);
  const leftPct = showBox && bestHit ? (bestHit.box.x / photo.width) * 100 : 0;
  const topPct = showBox && bestHit ? (bestHit.box.y / photo.height) * 100 : 0;
  const widthPct = showBox && bestHit ? (bestHit.box.width / photo.width) * 100 : 0;
  const heightPct = showBox && bestHit ? (bestHit.box.height / photo.height) * 100 : 0;
  const isWide = photo.width >= photo.height;

  return (
    <div
      className={`relative bg-[#0B0C0E] flex items-center justify-center overflow-hidden ${className}`}
    >
      <div
        className="relative max-w-full max-h-full"
        style={{
          aspectRatio: `${Math.max(1, photo.width)} / ${Math.max(1, photo.height)}`,
          width: isWide ? '100%' : 'auto',
          height: isWide ? 'auto' : '100%',
        }}
      >
        <img
          src={photo.thumbnailUrl}
          alt={photo.name}
          loading="lazy"
          className="w-full h-full object-contain block"
        />
        {showBox && (
          <div
            aria-hidden="true"
            style={{
              left: `${Math.max(0, leftPct)}%`,
              top: `${Math.max(0, topPct)}%`,
              width: `${Math.min(100 - Math.max(0, leftPct), widthPct)}%`,
              height: `${Math.min(100 - Math.max(0, topPct), heightPct)}%`,
            }}
            className={`absolute rounded-[2px] border-[1.5px] pointer-events-none ${meta.boxClass}`}
          />
        )}
      </div>
    </div>
  );
};

export const ResultsLightTable: React.FC<ResultsLightTableProps> = ({
  hasSessionData,
  isScanning,
  categoryFilter,
  results,
  issues,
  scannedCount,
  noMatchCount,
  issuesCount,
  viewMode,
  selectedIds,
  onToggleSelect,
  onOpenLightbox,
  onOpenOriginal,
  onOpenFolder,
  onCopyPath,
  onSetReviewDecision,
  onCategoryChange,
}) => {
  // Clean idle light table — ONLY the blended Pixels Photolab logo
  if (!hasSessionData) {
    return (
      <div className="flex-1 flex items-center justify-center p-8">
        <PixelsPhotolabLogo />
      </div>
    );
  }

  // Dedicated Scan Integrity Log view
  if (categoryFilter === 'issues') {
    if (issues.length === 0) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
          <p className="text-sm font-medium text-[#F3F4F6]">No scan integrity issues logged</p>
          <p className="mt-1 text-xs text-[#9AA2B1]">
            All discovered folders and supported image files were read cleanly.
          </p>
        </div>
      );
    }

    const summary = issues.reduce(
      (acc, item) => {
        acc[item.kind] = (acc[item.kind] ?? 0) + 1;
        return acc;
      },
      {} as Record<IntegrityIssueKind, number>
    );

    return (
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#9AA2B1] tabular-nums pb-2 border-b border-[#222731]">
          <span className="inline-flex items-center gap-1.5 text-[#F3F4F6] font-medium">
            <AlertTriangle className="w-3.5 h-3.5 text-[#E5A93C]" />
            Integrity Log ({issues.length})
          </span>
          {summary.permission ? <span>Permission: {summary.permission}</span> : null}
          {summary.unreadable ? <span>Unreadable: {summary.unreadable}</span> : null}
          {summary.unsupported ? <span>Unsupported/HEIC: {summary.unsupported}</span> : null}
          {summary.duplicate ? <span>Duplicates: {summary.duplicate}</span> : null}
          {summary.error ? <span>Errors: {summary.error}</span> : null}
        </div>

        <div className="rounded-md border border-[#222731] bg-[#111317] divide-y divide-[#1D2129]">
          {issues.map((issue) => {
            const info = issueKindLabel(issue.kind);
            return (
              <div
                key={issue.id}
                className="px-3 py-2.5 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-4 text-xs"
              >
                <span className={`w-36 shrink-0 font-medium ${info.color}`}>
                  {info.label}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-mono text-[11px] text-[#F3F4F6] break-all">
                    {issue.path}
                  </p>
                  <p className="text-[11px] text-[#9AA2B1] mt-0.5">
                    {issue.reason}
                    {issue.duplicateOf ? (
                      <span className="text-[#B4BCCB] font-mono break-all">
                        {' '}
                        · Original: {issue.duplicateOf}
                      </span>
                    ) : null}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // Empty filter state with quick category recovery
  if (results.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
        <p className="text-sm font-medium text-[#F3F4F6]">
          {isScanning
            ? 'Scanning photos and comparing against the selected face...'
            : 'No matching photographs in this category'}
        </p>
        {!isScanning && (
          <>
            <p className="mt-1.5 text-xs text-[#9AA2B1] max-w-md tabular-nums">
              {scannedCount > 0
                ? `${scannedCount.toLocaleString()} scanned photos evaluated. Lower the High or Review score sliders above, or inspect all scanned files below.`
                : 'Select a reference face and target folder, then click Start Search.'}
            </p>
            {(noMatchCount > 0 || issuesCount > 0) && (
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                {noMatchCount > 0 && categoryFilter !== 'none' && (
                  <button
                    type="button"
                    onClick={() => onCategoryChange('none')}
                    className="rounded border border-[#272C36] bg-[#16191F] px-3 py-1.5 text-xs text-[#F3F4F6] hover:bg-[#1D2129] transition-colors cursor-pointer tabular-nums"
                  >
                    View No Match ({noMatchCount.toLocaleString()})
                  </button>
                )}
                {issuesCount > 0 && (
                  <button
                    type="button"
                    onClick={() => onCategoryChange('issues')}
                    className="rounded border border-[#272C36] bg-[#16191F] px-3 py-1.5 text-xs text-[#E5A93C] hover:bg-[#1D2129] transition-colors cursor-pointer tabular-nums"
                  >
                    View Issues ({issuesCount.toLocaleString()})
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </div>
    );
  }

  // LIST / TABLE VIEW (DEFAULT — emphasizes clear Filename + Full Folder Path)
  if (viewMode === 'list') {
    return (
      <div className="flex-1 overflow-y-auto p-3 sm:p-4">
        <div className="rounded-md border border-[#222731] bg-[#111317] overflow-hidden">
          {/* Structured Table Column Header */}
          <div className="grid grid-cols-[auto_68px_minmax(0,1fr)_auto] sm:grid-cols-[auto_72px_minmax(0,1fr)_128px_auto] items-center gap-3 px-3 py-2 border-b border-[#222731] bg-[#16191F] text-[11px] font-medium text-[#9AA2B1]">
            <span className="w-4" aria-hidden="true" />
            <span>Photo</span>
            <span>File &amp; Full Path</span>
            <span className="hidden sm:block text-right">Score &amp; Quality</span>
            <span className="text-right">Actions</span>
          </div>

          <div className="divide-y divide-[#1D2129]">
            {results.map((result) => {
              const {photo, bestHit, category, reviewDecision, processingStatus} = result;
              const meta = categoryMeta(category);
              const isSelected = selectedIds.has(photo.id);

              return (
                <div
                  key={photo.id}
                  className={`grid grid-cols-[auto_68px_minmax(0,1fr)_auto] sm:grid-cols-[auto_72px_minmax(0,1fr)_128px_auto] items-center gap-3 px-3 py-2.5 hover:bg-[#16191F] transition-colors ${
                    isSelected ? 'bg-[#E5A93C]/8' : ''
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => onToggleSelect(photo.id)}
                    aria-label={`Select ${photo.name}`}
                    className="accent-[#E5A93C] shrink-0 cursor-pointer"
                  />

                  <button
                    type="button"
                    onClick={() => onOpenLightbox(result)}
                    className="w-[68px] sm:w-[72px] h-14 rounded border border-[#272C36] overflow-hidden shrink-0 cursor-pointer hover:border-[#E5A93C] transition-colors"
                    title="Preview matching face"
                  >
                    <ThumbnailWithFaceBox result={result} className="w-full h-full" />
                  </button>

                  {/* File Name + Full Readable Path + Copy Path */}
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <button
                        type="button"
                        onClick={() => onOpenLightbox(result)}
                        className="text-xs font-semibold text-[#F3F4F6] hover:text-[#E5A93C] cursor-pointer text-left break-all"
                      >
                        {photo.name}
                      </button>
                      <span className={`text-[11px] font-medium shrink-0 ${meta.textClass}`}>
                        {meta.label}
                      </span>
                      <span className="text-[11px] text-[#9AA2B1] shrink-0">
                        · {processingStatus}
                      </span>
                    </div>

                    <div className="flex items-start gap-1.5 min-w-0">
                      <p className="text-[11px] font-mono text-[#B4BCCB] break-all leading-snug">
                        {photo.fullPath}
                      </p>
                      <button
                        type="button"
                        onClick={() => onCopyPath(photo.fullPath)}
                        title="Copy full file path"
                        aria-label={`Copy path for ${photo.name}`}
                        className="p-0.5 text-[#9AA2B1] hover:text-[#E5A93C] shrink-0 cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                      </button>
                    </div>

                    {/* Compact score readout on narrow screens where right score column hides */}
                    <div className="flex sm:hidden items-center gap-2 text-[11px] tabular-nums">
                      <span className={`font-mono font-semibold ${meta.textClass}`}>
                        Score {result.bestSimilarity}
                      </span>
                      <span className="text-[#9AA2B1]">
                        {bestHit ? (
                          <>
                            <span className={qualityColor(bestHit.quality.label)}>
                              {bestHit.quality.label}
                            </span>
                            {' · '}
                            {bestHit.quality.faceWidthPx}px
                          </>
                        ) : (
                          'No face'
                        )}
                      </span>
                    </div>
                  </div>

                  {/* Score & Quality Column (sm+) */}
                  <div className="hidden sm:flex flex-col items-end shrink-0 tabular-nums text-right">
                    <span
                      className={`font-mono text-xs font-semibold ${meta.textClass}`}
                      title="Distance-derived similarity score (not a probability)"
                    >
                      Score {result.bestSimilarity}
                    </span>
                    <span className="text-[11px] text-[#B4BCCB] mt-0.5">
                      {bestHit ? (
                        <>
                          <span className={qualityColor(bestHit.quality.label)}>
                            {bestHit.quality.label}
                          </span>
                          {' · '}
                          {bestHit.quality.faceWidthPx}px
                        </>
                      ) : (
                        'No face'
                      )}
                    </span>
                    {bestHit && (
                      <span className="text-[10px] text-[#697282]">
                        {bestHit.quality.notes[0]}
                      </span>
                    )}
                  </div>

                  {/* Actions Column */}
                  <div className="flex items-center justify-end gap-1 shrink-0">
                    {category === 'review' && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            onSetReviewDecision(
                              photo.id,
                              reviewDecision === 'confirmed' ? 'pending' : 'confirmed'
                            )
                          }
                          title="Confirm match"
                          className={`p-1.5 rounded border transition-colors cursor-pointer ${
                            reviewDecision === 'confirmed'
                              ? 'border-[#34D399]/60 bg-[#34D399]/15 text-[#6EE7B7]'
                              : 'border-[#272C36] text-[#9AA2B1] hover:text-[#6EE7B7]'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onSetReviewDecision(
                              photo.id,
                              reviewDecision === 'dismissed' ? 'pending' : 'dismissed'
                            )
                          }
                          title="Dismiss match"
                          className={`p-1.5 rounded border transition-colors cursor-pointer ${
                            reviewDecision === 'dismissed'
                              ? 'border-[#FCA5A5]/60 bg-[#7F1D1D]/25 text-[#FCA5A5]'
                              : 'border-[#272C36] text-[#9AA2B1] hover:text-[#FCA5A5]'
                          }`}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenLightbox(result)}
                      title="Preview matching face"
                      className="p-1.5 rounded border border-[#272C36] text-[#B4BCCB] hover:text-[#F3F4F6] hover:bg-[#1D2129] transition-colors cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenOriginal(result)}
                      title="Open original photograph"
                      className="p-1.5 rounded border border-[#272C36] text-[#B4BCCB] hover:text-[#E5A93C] hover:bg-[#1D2129] transition-colors cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenFolder(result)}
                      title="Open containing folder"
                      className="p-1.5 rounded border border-[#272C36] text-[#B4BCCB] hover:text-[#E5A93C] hover:bg-[#1D2129] transition-colors cursor-pointer"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // GRID VIEW
  return (
    <div className="flex-1 overflow-y-auto p-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3">
        {results.map((result) => {
          const {photo, bestHit, category, reviewDecision, processingStatus} = result;
          const meta = categoryMeta(category);
          const isSelected = selectedIds.has(photo.id);

          return (
            <article
              key={photo.id}
              className={`group rounded-md border bg-[#111317] overflow-hidden flex flex-col transition-colors ${
                isSelected
                  ? 'border-[#E5A93C]'
                  : 'border-[#222731] hover:border-[#343B48]'
              }`}
            >
              {/* Thumbnail stage with outlined matching face */}
              <div className="relative h-44 bg-[#0B0C0E] border-b border-[#1D2129]">
                <button
                  type="button"
                  onClick={() => onOpenLightbox(result)}
                  className="w-full h-full block cursor-pointer"
                  title="Click to inspect matching face"
                >
                  <ThumbnailWithFaceBox result={result} className="w-full h-full" />
                </button>

                <label className="absolute top-2 left-2 p-1 rounded bg-[#0B0C0E]/80 border border-[#272C36] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => onToggleSelect(photo.id)}
                    aria-label={`Select ${photo.name}`}
                    className="accent-[#E5A93C] block cursor-pointer"
                  />
                </label>

                <span
                  title="Distance-derived similarity score (not a probability)"
                  className={`absolute top-2 right-2 px-1.5 py-0.5 rounded bg-[#0B0C0E]/85 border border-[#272C36] font-mono text-[11px] font-semibold tabular-nums ${meta.textClass}`}
                >
                  Score {result.bestSimilarity}
                </span>
              </div>

              {/* Structured metadata with legible full path */}
              <div className="p-2.5 flex flex-col gap-1.5 flex-1">
                <div className="min-w-0 space-y-0.5">
                  <p
                    className="text-xs font-semibold text-[#F3F4F6] truncate"
                    title={photo.name}
                  >
                    {photo.name}
                  </p>
                  <div className="flex items-start gap-1">
                    <p
                      className="text-[11px] font-mono text-[#B4BCCB] line-clamp-2 break-all leading-snug flex-1"
                      title={photo.fullPath}
                    >
                      {photo.fullPath}
                    </p>
                    <button
                      type="button"
                      onClick={() => onCopyPath(photo.fullPath)}
                      title="Copy full file path"
                      className="p-0.5 text-[#9AA2B1] hover:text-[#E5A93C] shrink-0 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                <div className="text-[11px] text-[#9AA2B1] flex items-center justify-between gap-2 tabular-nums">
                  <span className={`font-medium ${meta.textClass}`}>{meta.label}</span>
                  <span className="text-[10px] text-[#9AA2B1] truncate">{processingStatus}</span>
                </div>

                <div className="text-[10px] text-[#9AA2B1] truncate tabular-nums">
                  {bestHit ? (
                    <>
                      Quality:{' '}
                      <span className={qualityColor(bestHit.quality.label)}>
                        {bestHit.quality.label}
                      </span>
                      {' · '}
                      {bestHit.quality.faceWidthPx}px · {bestHit.quality.notes[0]}
                    </>
                  ) : (
                    <span className="text-[#697282]">No face detected</span>
                  )}
                </div>

                {/* Review Required inline confirm/dismiss */}
                {category === 'review' && (
                  <div className="grid grid-cols-2 gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        onSetReviewDecision(
                          photo.id,
                          reviewDecision === 'confirmed' ? 'pending' : 'confirmed'
                        )
                      }
                      className={`inline-flex items-center justify-center gap-1 rounded border py-1 text-[11px] transition-colors cursor-pointer ${
                        reviewDecision === 'confirmed'
                          ? 'border-[#34D399]/60 bg-[#34D399]/15 text-[#6EE7B7] font-medium'
                          : 'border-[#272C36] bg-[#16191F] text-[#9AA2B1] hover:text-[#6EE7B7]'
                      }`}
                    >
                      <Check className="w-3 h-3" />
                      {reviewDecision === 'confirmed' ? 'Confirmed' : 'Confirm'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onSetReviewDecision(
                          photo.id,
                          reviewDecision === 'dismissed' ? 'pending' : 'dismissed'
                        )
                      }
                      className={`inline-flex items-center justify-center gap-1 rounded border py-1 text-[11px] transition-colors cursor-pointer ${
                        reviewDecision === 'dismissed'
                          ? 'border-[#FCA5A5]/60 bg-[#7F1D1D]/25 text-[#FCA5A5] font-medium'
                          : 'border-[#272C36] bg-[#16191F] text-[#9AA2B1] hover:text-[#FCA5A5]'
                      }`}
                    >
                      <X className="w-3 h-3" />
                      {reviewDecision === 'dismissed' ? 'Dismissed' : 'Dismiss'}
                    </button>
                  </div>
                )}

                {/* Per-photo traceable actions */}
                <div className="mt-auto pt-1.5 border-t border-[#1D2129] flex items-center justify-between gap-1 text-[11px]">
                  <button
                    type="button"
                    onClick={() => onOpenLightbox(result)}
                    className="inline-flex items-center gap-1 text-[#B4BCCB] hover:text-[#F3F4F6] cursor-pointer"
                  >
                    <Eye className="w-3 h-3" />
                    Preview
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenOriginal(result)}
                      className="inline-flex items-center gap-1 text-[#B4BCCB] hover:text-[#E5A93C] cursor-pointer"
                      title="Open original photograph"
                    >
                      <ExternalLink className="w-3 h-3" />
                      Open
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenFolder(result)}
                      className="inline-flex items-center gap-1 text-[#B4BCCB] hover:text-[#E5A93C] cursor-pointer"
                      title="Open containing folder"
                    >
                      <FolderOpen className="w-3 h-3" />
                      Folder
                    </button>
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
};
