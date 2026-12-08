import React, {useEffect, useState} from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FolderOpen,
  Loader2,
  X,
} from 'lucide-react';
import type {
  DetectedFace,
  EvaluatedPhotoResult,
  FaceQualityLabel,
  ReviewDecision,
} from '../types/face';
import {cropFaceFromBlob} from '../services/faceEngine';
import {resolvePhotoBlob} from '../services/folderScanner';

interface LightboxModalProps {
  result: EvaluatedPhotoResult | null;
  referenceFace: DetectedFace | null;
  currentIndex: number;
  totalCount: number;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  onCopyPath: (path: string) => void;
  onOpenOriginal: (result: EvaluatedPhotoResult) => void;
  onOpenFolder: (result: EvaluatedPhotoResult) => void;
  onSetReviewDecision: (photoId: string, decision: ReviewDecision) => void;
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

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const LightboxModal: React.FC<LightboxModalProps> = ({
  result,
  referenceFace,
  currentIndex,
  totalCount,
  onClose,
  onPrev,
  onNext,
  onCopyPath,
  onOpenOriginal,
  onOpenFolder,
  onSetReviewDecision,
}) => {
  const [fullUrl, setFullUrl] = useState<string | null>(null);
  const [matchedCropUrl, setMatchedCropUrl] = useState<string | null>(null);
  const [isLoadingFull, setIsLoadingFull] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showOverlay, setShowOverlay] = useState(true);

  useEffect(() => {
    if (!result) return;

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft') onPrev();
      else if (e.key === 'ArrowRight') onNext();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [result, onClose, onPrev, onNext]);

  useEffect(() => {
    if (!result) {
      setFullUrl(null);
      setMatchedCropUrl(null);
      setLoadError(null);
      return;
    }

    let cancelled = false;
    let createdUrl: string | null = null;

    setIsLoadingFull(true);
    setLoadError(null);
    setMatchedCropUrl(null);

    (async () => {
      try {
        const blob = await resolvePhotoBlob(result.photo);
        if (cancelled) return;

        createdUrl = URL.createObjectURL(blob);
        setFullUrl(createdUrl);

        if (result.bestHit) {
          const crop = await cropFaceFromBlob(blob, result.bestHit.box, 144);
          if (!cancelled) {
            setMatchedCropUrl(crop);
          }
        }
      } catch (err) {
        if (!cancelled) {
          setFullUrl(result.photo.thumbnailUrl);
          setLoadError(
            err instanceof Error ? err.message : 'Unable to load original resolution'
          );
        }
      } finally {
        if (!cancelled) setIsLoadingFull(false);
      }
    })();

    return () => {
      cancelled = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [result]);

  if (!result) return null;

  const {photo, bestHit, category, reviewDecision, processingStatus} = result;

  const handleDownloadCopy = async () => {
    try {
      const blob = await resolvePhotoBlob(photo);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = photo.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 3000);
    } catch {
      // Ignore if file disappeared on disk
    }
  };

  const categoryLabel =
    category === 'high'
      ? 'High Confidence'
      : category === 'review'
        ? 'Review Required'
        : 'No Match';

  const categoryClass =
    category === 'high'
      ? 'text-[#E5A93C]'
      : category === 'review'
        ? 'text-[#93C5FD]'
        : 'text-[#697282]';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Inspect ${photo.name}`}
      className="fixed inset-0 z-50 bg-[#0B0C0E]/95 flex flex-col"
    >
      {/* Top Action Bar */}
      <header className="h-12 shrink-0 border-b border-[#222731] bg-[#111317] px-4 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-medium text-[#F3F4F6] truncate">{photo.name}</span>
            <span className="font-mono text-[11px] text-[#697282] tabular-nums shrink-0">
              {currentIndex + 1} / {totalCount}
            </span>
          </div>
          <p className="text-[10px] font-mono text-[#697282] truncate" title={photo.fullPath}>
            {photo.folderPath}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowOverlay((v) => !v)}
            className="inline-flex items-center gap-1 rounded border border-[#272C36] bg-[#16191F] px-2.5 py-1 text-xs text-[#F3F4F6] hover:bg-[#1D2129] cursor-pointer"
          >
            {showOverlay ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{showOverlay ? 'Hide Box' : 'Show Box'}</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenOriginal(result)}
            className="inline-flex items-center gap-1 rounded border border-[#272C36] bg-[#16191F] px-2.5 py-1 text-xs text-[#F3F4F6] hover:bg-[#1D2129] cursor-pointer"
            title="Open original photograph"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Open Original</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenFolder(result)}
            className="inline-flex items-center gap-1 rounded border border-[#272C36] bg-[#16191F] px-2.5 py-1 text-xs text-[#F3F4F6] hover:bg-[#1D2129] cursor-pointer"
            title="Open containing folder"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Open Folder</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadCopy}
            className="inline-flex items-center gap-1 rounded border border-[#272C36] bg-[#16191F] px-2.5 py-1 text-xs text-[#F3F4F6] hover:bg-[#1D2129] cursor-pointer"
            title="Save a copy"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            className="p-1.5 rounded border border-[#272C36] bg-[#16191F] text-[#9AA2B1] hover:text-[#F3F4F6] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Split: Photo Stage + Verification Inspector */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
        {/* Full-resolution Photo Viewer */}
        <div className="relative flex-1 min-h-0 flex items-center justify-center p-4 sm:p-6 overflow-hidden">
          {totalCount > 1 && (
            <>
              <button
                type="button"
                onClick={onPrev}
                aria-label="Previous photo"
                className="absolute left-3 top-1/2 -translate-y-1/2 z-20 p-2 rounded-full bg-[#111317]/90 border border-[#272C36] text-[#F3F4F6] hover:border-[#E5A93C] cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={onNext}
                aria-label="Next photo"
                className="absolute right-3 top-1/2 -translate-y-1/2 z-20 p-2 rounded-full bg-[#111317]/90 border border-[#272C36] text-[#F3F4F6] hover:border-[#E5A93C] cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </>
          )}

          {isLoadingFull && !fullUrl ? (
            <Loader2 className="w-6 h-6 text-[#E5A93C] animate-spin" />
          ) : (
            <div
              className="relative max-w-full max-h-full"
              style={{
                aspectRatio: `${Math.max(1, photo.width)} / ${Math.max(1, photo.height)}`,
                maxHeight: '100%',
              }}
            >
              <img
                src={fullUrl || photo.thumbnailUrl}
                alt={photo.name}
                className="max-w-full max-h-[calc(100vh-140px)] w-auto h-auto object-contain block rounded border border-[#222731]"
              />
              {showOverlay && bestHit && photo.width > 0 && photo.height > 0 && (
                <div
                  style={{
                    left: `${(bestHit.box.x / photo.width) * 100}%`,
                    top: `${(bestHit.box.y / photo.height) * 100}%`,
                    width: `${(bestHit.box.width / photo.width) * 100}%`,
                    height: `${(bestHit.box.height / photo.height) * 100}%`,
                  }}
                  className={`absolute rounded-[2px] border-2 pointer-events-none ${
                    category === 'high'
                      ? 'border-[#E5A93C] shadow-[0_0_0_1px_rgba(11,12,14,0.9)]'
                      : category === 'review'
                        ? 'border-[#60A5FA] shadow-[0_0_0_1px_rgba(11,12,14,0.9)]'
                        : 'border-[#697282]'
                  }`}
                >
                  <span
                    className={`absolute -top-5 left-0 px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded-t-[2px] whitespace-nowrap tabular-nums ${
                      category === 'high'
                        ? 'bg-[#E5A93C] text-[#0B0C0E]'
                        : category === 'review'
                          ? 'bg-[#60A5FA] text-[#0B0C0E]'
                          : 'bg-[#272C36] text-[#F3F4F6]'
                    }`}
                  >
                    Score {bestHit.similarityScore}
                  </span>
                </div>
              )}
            </div>
          )}

          {loadError && (
            <p className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded bg-[#111317] border border-[#7F1D1D] px-3 py-1 text-[11px] text-[#FCA5A5]">
              Showing cached preview ({loadError})
            </p>
          )}
        </div>

        {/* Right Side Inspection Panel */}
        <aside className="w-full lg:w-[300px] shrink-0 border-t lg:border-t-0 lg:border-l border-[#222731] bg-[#111317] p-4 overflow-y-auto space-y-4">
          {/* Side-by-side Face Comparison */}
          <div>
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#9AA2B1] mb-2">
              Face Comparison
            </h3>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded border border-[#272C36] bg-[#16191F] p-1.5 text-center">
                {referenceFace ? (
                  <img
                    src={referenceFace.thumbnailUrl}
                    alt={`Reference Face #${referenceFace.index}`}
                    className="w-full aspect-square object-cover rounded-[2px] bg-[#0B0C0E]"
                  />
                ) : (
                  <div className="w-full aspect-square bg-[#0B0C0E] rounded-[2px]" />
                )}
                <p className="mt-1.5 text-[10px] text-[#9AA2B1] font-mono">
                  Reference #{referenceFace?.index ?? 1}
                </p>
              </div>

              <div className="rounded border border-[#272C36] bg-[#16191F] p-1.5 text-center">
                {matchedCropUrl ? (
                  <img
                    src={matchedCropUrl}
                    alt="Matched face crop"
                    className="w-full aspect-square object-cover rounded-[2px] bg-[#0B0C0E]"
                  />
                ) : (
                  <div className="w-full aspect-square bg-[#0B0C0E] rounded-[2px] flex items-center justify-center text-[10px] text-[#697282]">
                    {bestHit ? 'Cropping...' : 'No face'}
                  </div>
                )}
                <p className="mt-1.5 text-[10px] text-[#9AA2B1] font-mono">Matched Face</p>
              </div>
            </div>
          </div>

          {/* Match Classification & Distance Score */}
          <div className="space-y-2 border-t border-[#222731] pt-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[#9AA2B1]">Category</span>
              <span className={`font-semibold ${categoryClass}`}>{categoryLabel}</span>
            </div>
            <div className="flex items-center justify-between tabular-nums">
              <span className="text-[#9AA2B1]">Similarity Score</span>
              <span className="font-mono font-semibold text-[#F3F4F6]">
                {result.bestSimilarity} / 100
              </span>
            </div>
            <div className="flex items-center justify-between tabular-nums">
              <span className="text-[#9AA2B1]">Embedding Distance</span>
              <span className="font-mono text-[#9AA2B1]">
                d = {result.bestDistance.toFixed(3)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#9AA2B1]">Status</span>
              <span className="text-[#F3F4F6]">{processingStatus}</span>
            </div>
            <p className="text-[10px] leading-relaxed text-[#697282] pt-0.5">
              Similarity Score is derived from 128-d face embedding distance and is not a
              statistical probability.
            </p>
          </div>

          {/* Review Required Decision Controls */}
          {category === 'review' && (
            <div className="border-t border-[#222731] pt-3 space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#9AA2B1]">
                Human Review
              </h3>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onSetReviewDecision(
                      photo.id,
                      reviewDecision === 'confirmed' ? 'pending' : 'confirmed'
                    )
                  }
                  className={`inline-flex items-center justify-center gap-1.5 rounded border py-1.5 text-xs transition-colors cursor-pointer ${
                    reviewDecision === 'confirmed'
                      ? 'border-[#34D399]/60 bg-[#34D399]/15 text-[#6EE7B7] font-semibold'
                      : 'border-[#272C36] bg-[#16191F] text-[#F3F4F6] hover:border-[#34D399]/60'
                  }`}
                >
                  <Check className="w-3.5 h-3.5" />
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onSetReviewDecision(
                      photo.id,
                      reviewDecision === 'dismissed' ? 'pending' : 'dismissed'
                    )
                  }
                  className={`inline-flex items-center justify-center gap-1.5 rounded border py-1.5 text-xs transition-colors cursor-pointer ${
                    reviewDecision === 'dismissed'
                      ? 'border-[#FCA5A5]/60 bg-[#7F1D1D]/25 text-[#FCA5A5] font-semibold'
                      : 'border-[#272C36] bg-[#16191F] text-[#F3F4F6] hover:border-[#FCA5A5]/60'
                  }`}
                >
                  <X className="w-3.5 h-3.5" />
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {/* Face Quality Breakdown */}
          {bestHit && (
            <div className="border-t border-[#222731] pt-3 space-y-1.5 text-xs tabular-nums">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#9AA2B1] mb-1">
                Face Quality
              </h3>
              <div className="flex justify-between">
                <span className="text-[#9AA2B1]">Assessment</span>
                <span className={`font-medium ${qualityColor(bestHit.quality.label)}`}>
                  {bestHit.quality.label}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#9AA2B1]">Face Resolution</span>
                <span className="font-mono text-[#F3F4F6]">
                  {bestHit.quality.faceWidthPx}×{bestHit.quality.faceHeightPx} px
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#9AA2B1]">Sharpness / Light</span>
                <span className="font-mono text-[#9AA2B1]">
                  {bestHit.quality.sharpnessScore} · {bestHit.quality.brightness}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#9AA2B1]">Notes</span>
                <span className="text-[#F3F4F6] text-right">
                  {bestHit.quality.notes.join(', ')}
                </span>
              </div>
            </div>
          )}

          {/* Traceable File Details */}
          <div className="border-t border-[#222731] pt-3 space-y-1.5 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#9AA2B1]">
                Original File
              </h3>
              <button
                type="button"
                onClick={() => onCopyPath(photo.fullPath)}
                className="inline-flex items-center gap-1 text-[11px] text-[#E5A93C] hover:underline cursor-pointer"
              >
                <Copy className="w-3 h-3" />
                Copy Path
              </button>
            </div>
            <p className="font-mono text-[10px] text-[#9AA2B1] break-all leading-relaxed">
              {photo.fullPath}
            </p>
            <div className="text-[11px] text-[#697282] tabular-nums">
              {photo.width}×{photo.height} px · {formatBytes(photo.size)} ·{' '}
              {photo.faces.length} {photo.faces.length === 1 ? 'face' : 'faces'} in photo
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
