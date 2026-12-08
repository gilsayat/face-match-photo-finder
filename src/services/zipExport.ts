import JSZip from 'jszip';
import type {EvaluatedPhotoResult, ScanIntegrityIssue} from '../types/face';
import {RECOGNITION_MODEL_VERSION} from './descriptorCache';
import {resolvePhotoBlob} from './folderScanner';

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function categoryDisplayName(cat: EvaluatedPhotoResult['category']): string {
  switch (cat) {
    case 'high':
      return 'HIGH CONFIDENCE';
    case 'review':
      return 'REVIEW REQUIRED';
    case 'none':
      return 'NO MATCH';
  }
}

function csvEscape(value: string | number): string {
  const s = String(value);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export async function exportMatchesAsZip(
  results: EvaluatedPhotoResult[],
  options: {
    preserveFolders?: boolean;
    archiveName?: string;
    onProgress?: (percent: number) => void;
  } = {}
): Promise<void> {
  const {
    preserveFolders = true,
    archiveName = `photolab-focal-match-${new Date().toISOString().slice(0, 10)}.zip`,
    onProgress,
  } = options;

  const zip = new JSZip();
  const usedFlatNames = new Map<string, number>();

  for (let i = 0; i < results.length; i++) {
    const item = results[i];
    const {photo} = item;
    let entryPath = photo.relativePath.replace(/^\/+/, '');

    if (!preserveFolders) {
      const count = usedFlatNames.get(photo.name) ?? 0;
      usedFlatNames.set(photo.name, count + 1);
      if (count === 0) {
        entryPath = photo.name;
      } else {
        const dotIdx = photo.name.lastIndexOf('.');
        entryPath =
          dotIdx === -1
            ? `${photo.name}_${count}`
            : `${photo.name.slice(0, dotIdx)}_${count}${photo.name.slice(dotIdx)}`;
      }
    }

    const blob = await resolvePhotoBlob(photo);
    zip.file(entryPath, blob);
    onProgress?.(Math.round(((i + 1) / Math.max(1, results.length)) * 50));
  }

  const manifestLines = [
    `PhotoLab Focal Match v1.0 — Export Report (${results.length} photos)`,
    `Generated: ${new Date().toISOString()}`,
    `Model: ${RECOGNITION_MODEL_VERSION}`,
    'Note: Similarity scores are distance-derived metrics (0-100), not statistical probabilities.',
    '',
    'Category        | Score | Dist | Quality | Status     | Path',
    '----------------|-------|------|---------|------------|----------------------------------------------',
    ...results.map(
      (r) =>
        `${categoryDisplayName(r.category).padEnd(15)} | ${String(r.bestSimilarity).padStart(
          5
        )} | ${r.bestDistance.toFixed(2)} | ${r.qualityLabel.padEnd(7)} | ${r.processingStatus.padEnd(
          10
        )} | ${r.photo.fullPath}`
    ),
  ];
  zip.file('_photolab_focal_match_report.txt', manifestLines.join('\n'));

  const blob = await zip.generateAsync(
    {type: 'blob', compression: 'STORE'},
    (meta) => onProgress?.(50 + Math.round(meta.percent * 0.5))
  );

  triggerDownload(blob, archiveName);
}

export function exportResultsAsCsv(
  results: EvaluatedPhotoResult[],
  issues: ScanIntegrityIssue[],
  meta: {
    referenceName: string;
    selectedFaceIndex: number;
    rootPath: string;
    highThreshold: number;
    reviewThreshold: number;
  }
): void {
  const headers = [
    'Match Category',
    'Review Decision',
    'Similarity Score (Not Probability)',
    'Euclidean Distance',
    'Face Quality',
    'Quality Notes',
    'Processing Status',
    'Filename',
    'Folder Location',
    'Full Path',
    'Resolution',
    'Size Bytes',
    'SHA256',
  ];

  const rows = results.map((r) => [
    categoryDisplayName(r.category),
    r.reviewDecision,
    r.bestSimilarity,
    r.bestDistance.toFixed(4),
    r.qualityLabel,
    r.bestHit ? r.bestHit.quality.notes.join('; ') : 'No face',
    r.processingStatus,
    r.photo.name,
    r.photo.folderPath,
    r.photo.fullPath,
    `${r.photo.width}x${r.photo.height}`,
    r.photo.size,
    r.photo.contentHash,
  ]);

  const lines = [
    `# PhotoLab Focal Match v1.0 Report`,
    `# Reference: ${meta.referenceName} (Face #${meta.selectedFaceIndex})`,
    `# Target Folder: ${meta.rootPath}`,
    `# Thresholds: High >= ${meta.highThreshold}, Review >= ${meta.reviewThreshold}`,
    `# Model: ${RECOGNITION_MODEL_VERSION}`,
    `# Integrity Issues Logged: ${issues.length}`,
    headers.map(csvEscape).join(','),
    ...rows.map((row) => row.map(csvEscape).join(',')),
  ];

  const blob = new Blob([lines.join('\n')], {type: 'text/csv;charset=utf-8'});
  triggerDownload(
    blob,
    `photolab-focal-match-report-${new Date().toISOString().slice(0, 10)}.csv`
  );
}

export function exportResultsAsJson(
  results: EvaluatedPhotoResult[],
  issues: ScanIntegrityIssue[],
  meta: {
    referenceName: string;
    selectedFaceIndex: number;
    rootPath: string;
    highThreshold: number;
    reviewThreshold: number;
  }
): void {
  const payload = {
    application: 'PhotoLab Focal Match v1.0',
    generatedAt: new Date().toISOString(),
    modelVersion: RECOGNITION_MODEL_VERSION,
    scoreDisclaimer:
      'Similarity scores are distance-derived metrics (0-100) from 128-d face embeddings and are not statistical probabilities.',
    searchParameters: meta,
    summary: {
      totalEvaluated: results.length,
      highConfidence: results.filter((r) => r.category === 'high').length,
      reviewRequired: results.filter((r) => r.category === 'review').length,
      noMatch: results.filter((r) => r.category === 'none').length,
      integrityIssues: issues.length,
    },
    results: results.map((r) => ({
      category: categoryDisplayName(r.category),
      reviewDecision: r.reviewDecision,
      similarityScore: r.bestSimilarity,
      euclideanDistance: Number(r.bestDistance.toFixed(4)),
      faceQuality: r.bestHit?.quality ?? null,
      processingStatus: r.processingStatus,
      file: {
        name: r.photo.name,
        folderPath: r.photo.folderPath,
        fullPath: r.photo.fullPath,
        relativePath: r.photo.relativePath,
        width: r.photo.width,
        height: r.photo.height,
        size: r.photo.size,
        sha256: r.photo.contentHash,
      },
    })),
    integrityIssues: issues,
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  triggerDownload(
    blob,
    `photolab-focal-match-report-${new Date().toISOString().slice(0, 10)}.json`
  );
}
