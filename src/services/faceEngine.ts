import * as faceapi from '@vladmandic/face-api';
import type {
  DetectedFace,
  EvaluatedPhotoResult,
  FaceBox,
  FaceQualityLabel,
  FaceQualityMetrics,
  IndexedFace,
  MatchCategory,
  MatchedFaceHit,
  ReviewDecision,
  ScannedPhoto,
} from '../types/face';

let modelsLoaded = false;
let loadingPromise: Promise<void> | null = null;
let activeBackend = 'webgl';

const MIN_FACE_CONFIDENCE = 0.62;
const MIN_FACE_PIXELS = 24;

interface Point2D {
  x: number;
  y: number;
}

export function getActiveEngineBackend(): string {
  return activeBackend;
}

function resolveLocalModelsPath(): string {
  const baseHref = window.location.href.split('#')[0].split('?')[0];
  const url = new URL('./models', baseHref);
  return url.toString().replace(/\/$/, '');
}

type TfLike = {
  ready?: () => Promise<void>;
  setBackend?: (name: string) => Promise<boolean>;
  getBackend?: () => string;
};

async function switchToCpuBackend(): Promise<string> {
  const tf = faceapi.tf as unknown as TfLike;
  await tf.setBackend?.('cpu');
  await tf.ready?.();
  activeBackend = tf.getBackend?.() || 'cpu';
  return activeBackend;
}

export async function ensureFaceModelsLoaded(
  onStatus?: (message: string) => void
): Promise<string> {
  if (modelsLoaded) return activeBackend;
  if (loadingPromise) {
    await loadingPromise;
    return activeBackend;
  }

  loadingPromise = (async () => {
    const tf = faceapi.tf as unknown as TfLike;

    onStatus?.('Initializing GPU/CPU neural runtime...');
    try {
      const ok = await tf.setBackend?.('webgl');
      if (ok === false) {
        await switchToCpuBackend();
      } else {
        await tf.ready?.();
        activeBackend = tf.getBackend?.() || 'webgl';
      }
    } catch {
      await switchToCpuBackend();
    }

    const modelBase = resolveLocalModelsPath();

    onStatus?.('Loading face detector (SSD MobileNet V1)...');
    await faceapi.nets.ssdMobilenetv1.loadFromUri(modelBase);

    onStatus?.('Loading 68-point facial aligner...');
    await faceapi.nets.faceLandmark68Net.loadFromUri(modelBase);

    onStatus?.('Loading ResNet-34 face embeddings...');
    await faceapi.nets.faceRecognitionNet.loadFromUri(modelBase);

    modelsLoaded = true;
    onStatus?.(`Offline models ready (${activeBackend.toUpperCase()})`);
  })();

  try {
    await loadingPromise;
    return activeBackend;
  } catch (err) {
    loadingPromise = null;
    throw err;
  }
}

async function detectAllFacesWithCpuFallback(canvas: HTMLCanvasElement) {
  const options = new faceapi.SsdMobilenetv1Options({minConfidence: MIN_FACE_CONFIDENCE});
  try {
    return await faceapi
      .detectAllFaces(canvas, options)
      .withFaceLandmarks()
      .withFaceDescriptors();
  } catch (err) {
    if (activeBackend !== 'cpu') {
      await switchToCpuBackend();
      return await faceapi
        .detectAllFaces(canvas, options)
        .withFaceLandmarks()
        .withFaceDescriptors();
    }
    throw err;
  }
}

export function loadImageElement(blob: Blob, nameHint = 'image'): Promise<{
  img: HTMLImageElement;
  objectUrl: string;
}> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (img.naturalWidth === 0 || img.naturalHeight === 0) {
        URL.revokeObjectURL(objectUrl);
        reject(new Error(`Invalid image dimensions in "${nameHint}"`));
        return;
      }
      resolve({img, objectUrl});
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error(`Unreadable or corrupt image "${nameHint}"`));
    };
    img.src = objectUrl;
  });
}

function drawScaledCanvas(
  img: HTMLImageElement,
  maxDimension: number
): {canvas: HTMLCanvasElement; scale: number} {
  const naturalWidth = img.naturalWidth || img.width;
  const naturalHeight = img.naturalHeight || img.height;
  const longest = Math.max(naturalWidth, naturalHeight);
  const scale = longest > maxDimension ? maxDimension / longest : 1;

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(naturalHeight * scale));
  const ctx = canvas.getContext('2d', {willReadFrequently: true});
  if (ctx) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  }
  return {canvas, scale};
}

export function createThumbnailDataUrl(img: HTMLImageElement, maxWidth = 320): string {
  const {canvas} = drawScaledCanvas(img, maxWidth);
  return canvas.toDataURL('image/jpeg', 0.78);
}

export function cropFaceThumbnailFromImage(
  img: HTMLImageElement,
  box: FaceBox,
  size = 144
): string {
  const padX = box.width * 0.28;
  const padY = box.height * 0.28;
  const sx = Math.max(0, box.x - padX);
  const sy = Math.max(0, box.y - padY);
  const sw = Math.min(img.naturalWidth - sx, box.width + padX * 2);
  const sh = Math.min(img.naturalHeight - sy, box.height + padY * 2);

  const side = Math.max(sw, sh);
  const cx = sx + sw / 2;
  const cy = sy + sh / 2;
  const sqX = Math.max(0, Math.min(img.naturalWidth - side, cx - side / 2));
  const sqY = Math.max(0, Math.min(img.naturalHeight - side, cy - side / 2));
  const actualSide = Math.min(side, img.naturalWidth, img.naturalHeight);

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, sqX, sqY, actualSide, actualSide, 0, 0, size, size);
  }
  return canvas.toDataURL('image/jpeg', 0.86);
}

export async function cropFaceFromBlob(
  blob: Blob,
  box: FaceBox,
  size = 160
): Promise<string> {
  const {img, objectUrl} = await loadImageElement(blob);
  try {
    return cropFaceThumbnailFromImage(img, box, size);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function centroid(points: Point2D[]): Point2D {
  if (points.length === 0) return {x: 0, y: 0};
  let sx = 0;
  let sy = 0;
  for (const p of points) {
    sx += p.x;
    sy += p.y;
  }
  return {x: sx / points.length, y: sy / points.length};
}

interface RawFaceDetectionShape {
  detection: {score: number; box: {x: number; y: number; width: number; height: number}};
  landmarks: {
    getLeftEye: () => Point2D[];
    getRightEye: () => Point2D[];
    getNose: () => Point2D[];
    getMouth: () => Point2D[];
  };
}

/**
 * Filters out pareidolia false positives (e.g., moons, lamps, clocks, bokeh)
 * by validating detection confidence, box geometry, and 68-point facial anatomy.
 */
function isValidHumanFaceDetection(det: RawFaceDetectionShape, scale: number): boolean {
  if (det.detection.score < MIN_FACE_CONFIDENCE) return false;

  const rawBox = det.detection.box;
  const natW = rawBox.width / scale;
  const natH = rawBox.height / scale;
  if (natW < MIN_FACE_PIXELS || natH < MIN_FACE_PIXELS) return false;

  const aspect = rawBox.width / Math.max(1, rawBox.height);
  if (aspect < 0.55 || aspect > 1.75) return false;

  const leftEyePts = det.landmarks.getLeftEye();
  const rightEyePts = det.landmarks.getRightEye();
  const nosePts = det.landmarks.getNose();
  const mouthPts = det.landmarks.getMouth();
  if (
    leftEyePts.length === 0 ||
    rightEyePts.length === 0 ||
    nosePts.length === 0 ||
    mouthPts.length === 0
  ) {
    return false;
  }

  const leftEye = centroid(leftEyePts);
  const rightEye = centroid(rightEyePts);
  const nose = centroid(nosePts);
  const mouth = centroid(mouthPts);

  const padX = rawBox.width * 0.15;
  const padY = rawBox.height * 0.15;
  const inBox = (p: Point2D) =>
    p.x >= rawBox.x - padX &&
    p.x <= rawBox.x + rawBox.width + padX &&
    p.y >= rawBox.y - padY &&
    p.y <= rawBox.y + rawBox.height + padY;

  if (!inBox(leftEye) || !inBox(rightEye) || !inBox(nose) || !inBox(mouth)) {
    return false;
  }

  if (leftEye.x >= rightEye.x) return false;
  const eyeDist = Math.hypot(rightEye.x - leftEye.x, rightEye.y - leftEye.y);
  if (eyeDist < rawBox.width * 0.14 || eyeDist > rawBox.width * 0.85) {
    return false;
  }

  const avgEyeY = (leftEye.y + rightEye.y) / 2;
  if (mouth.y - avgEyeY < rawBox.height * 0.18) return false;
  if (nose.y < avgEyeY - rawBox.height * 0.04) return false;
  if (nose.y > mouth.y + rawBox.height * 0.04) return false;

  let minMouthX = Infinity;
  let maxMouthX = -Infinity;
  for (const p of mouthPts) {
    if (p.x < minMouthX) minMouthX = p.x;
    if (p.x > maxMouthX) maxMouthX = p.x;
  }
  if (maxMouthX - minMouthX < rawBox.width * 0.12) return false;

  return true;
}

/**
 * Assesses per-face image quality: resolution, Laplacian sharpness, exposure, and pose symmetry.
 */
function assessFaceQuality(
  canvas: HTMLCanvasElement,
  det: RawFaceDetectionShape,
  scale: number
): FaceQualityMetrics {
  const rawBox = det.detection.box;
  const faceWidthPx = Math.round(rawBox.width / scale);
  const faceHeightPx = Math.round(rawBox.height / scale);

  // Pose symmetry via eye-to-nose horizontal balance
  const leftEye = centroid(det.landmarks.getLeftEye());
  const rightEye = centroid(det.landmarks.getRightEye());
  const nose = centroid(det.landmarks.getNose());
  const dLeft = Math.abs(nose.x - leftEye.x);
  const dRight = Math.abs(rightEye.x - nose.x);
  const symmetryScore =
    Math.max(dLeft, dRight) > 0
      ? Number((Math.min(dLeft, dRight) / Math.max(dLeft, dRight)).toFixed(2))
      : 0.5;

  // Sample normalized 64x64 patch of the face for fast sharpness & luminance analysis
  let sharpnessScore = 50;
  let brightness = 128;

  try {
    const patchSize = 64;
    const patchCanvas = document.createElement('canvas');
    patchCanvas.width = patchSize;
    patchCanvas.height = patchSize;
    const pctx = patchCanvas.getContext('2d', {willReadFrequently: true});
    if (pctx) {
      const sx = Math.max(0, Math.floor(rawBox.x));
      const sy = Math.max(0, Math.floor(rawBox.y));
      const sw = Math.max(1, Math.min(canvas.width - sx, Math.ceil(rawBox.width)));
      const sh = Math.max(1, Math.min(canvas.height - sy, Math.ceil(rawBox.height)));
      pctx.drawImage(canvas, sx, sy, sw, sh, 0, 0, patchSize, patchSize);
      const {data} = pctx.getImageData(0, 0, patchSize, patchSize);

      const gray = new Float32Array(patchSize * patchSize);
      let lumSum = 0;
      for (let i = 0, p = 0; i < data.length; i += 4, p++) {
        const l = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        gray[p] = l;
        lumSum += l;
      }
      brightness = Math.round(lumSum / gray.length);

      // Discrete 4-neighbor Laplacian variance for focus sharpness
      let lapSum = 0;
      let lapSqSum = 0;
      let count = 0;
      for (let y = 1; y < patchSize - 1; y++) {
        for (let x = 1; x < patchSize - 1; x++) {
          const idx = y * patchSize + x;
          const lap =
            gray[idx - patchSize] +
            gray[idx + patchSize] +
            gray[idx - 1] +
            gray[idx + 1] -
            4 * gray[idx];
          lapSum += lap;
          lapSqSum += lap * lap;
          count++;
        }
      }
      const mean = lapSum / Math.max(1, count);
      const variance = Math.max(0, lapSqSum / Math.max(1, count) - mean * mean);
      // Map variance cleanly to a 0–100 sharpness indicator
      sharpnessScore = Math.min(100, Math.round((Math.sqrt(variance) / 28) * 100));
    }
  } catch {
    // Fallback to neutral metrics if canvas extraction fails
  }

  const notes: string[] = [];
  let penalties = 0;

  if (faceWidthPx < 55 || faceHeightPx < 55) {
    notes.push('Small face');
    penalties += 2;
  } else if (faceWidthPx < 90 || faceHeightPx < 90) {
    notes.push('Moderate size');
    penalties += 1;
  }

  if (sharpnessScore < 22) {
    notes.push('Soft focus');
    penalties += 2;
  } else if (sharpnessScore < 38) {
    notes.push('Slightly soft');
    penalties += 1;
  }

  if (brightness < 44) {
    notes.push('Low light');
    penalties += 1;
  } else if (brightness > 228) {
    notes.push('Overexposed');
    penalties += 1;
  }

  if (symmetryScore < 0.38) {
    notes.push('Side angle');
    penalties += 1;
  }

  let label: FaceQualityLabel = 'Good';
  if (penalties >= 3) {
    label = 'Low';
  } else if (penalties >= 1) {
    label = 'Fair';
  }

  if (notes.length === 0) {
    notes.push('Clear frontal');
  }

  return {
    label,
    faceWidthPx,
    faceHeightPx,
    sharpnessScore,
    brightness,
    symmetryScore,
    notes,
  };
}

export async function analyzeReferencePhoto(file: File): Promise<{
  previewUrl: string;
  naturalWidth: number;
  naturalHeight: number;
  faces: DetectedFace[];
}> {
  await ensureFaceModelsLoaded();
  const {img, objectUrl} = await loadImageElement(file, file.name);
  const {canvas, scale} = drawScaledCanvas(img, 1400);

  const rawDetections = await detectAllFacesWithCpuFallback(canvas);

  const validDetections = rawDetections.filter((det) =>
    isValidHumanFaceDetection(det, scale)
  );

  // Sort detected faces left-to-right so numbering matches visual layout
  const sorted = [...validDetections].sort(
    (a, b) => a.detection.box.x - b.detection.box.x
  );

  const faces: DetectedFace[] = sorted.map((det, idx) => {
    const rawBox = det.detection.box;
    const box: FaceBox = {
      x: rawBox.x / scale,
      y: rawBox.y / scale,
      width: rawBox.width / scale,
      height: rawBox.height / scale,
    };
    const quality = assessFaceQuality(canvas, det, scale);
    return {
      id: `ref-face-${idx + 1}`,
      index: idx + 1,
      box,
      descriptor: new Float32Array(det.descriptor),
      thumbnailUrl: cropFaceThumbnailFromImage(img, box),
      detectionScore: det.detection.score,
      quality,
    };
  });

  return {
    previewUrl: objectUrl,
    naturalWidth: img.naturalWidth,
    naturalHeight: img.naturalHeight,
    faces,
  };
}

export async function extractPhotoFacesFromBlob(
  blob: Blob,
  nameHint: string
): Promise<{
  width: number;
  height: number;
  thumbnailUrl: string;
  faces: IndexedFace[];
}> {
  await ensureFaceModelsLoaded();
  const {img, objectUrl} = await loadImageElement(blob, nameHint);
  try {
    const thumbnailUrl = createThumbnailDataUrl(img, 320);
    const {canvas, scale} = drawScaledCanvas(img, 1280);

    const rawDetections = await detectAllFacesWithCpuFallback(canvas);

    const validDetections = rawDetections.filter((det) =>
      isValidHumanFaceDetection(det, scale)
    );

    const faces: IndexedFace[] = validDetections.map((det) => {
      const rawBox = det.detection.box;
      const quality = assessFaceQuality(canvas, det, scale);
      return {
        box: {
          x: rawBox.x / scale,
          y: rawBox.y / scale,
          width: rawBox.width / scale,
          height: rawBox.height / scale,
        },
        descriptor: Array.from(det.descriptor),
        detectionScore: det.detection.score,
        quality,
      };
    });

    return {
      width: img.naturalWidth,
      height: img.naturalHeight,
      thumbnailUrl,
      faces,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function generateThumbnailFromBlob(
  blob: Blob,
  nameHint = 'image'
): Promise<string> {
  const {img, objectUrl} = await loadImageElement(blob, nameHint);
  try {
    return createThumbnailDataUrl(img, 320);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function euclideanDistance(
  a: Float32Array | number[],
  b: Float32Array | number[]
): number {
  let sum = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const diff = a[i] - b[i];
    sum += diff * diff;
  }
  return Math.sqrt(sum);
}

/**
 * Calibrated distance-derived Similarity Score (0–100; NOT a statistical probability).
 * Maps ResNet-34 128-d Euclidean distance cleanly for Strict Precision presets:
 * - d = 0.00 -> 100
 * - d = 0.43 -> 75 (High Confidence cutoff)
 * - d = 0.55 -> 60 (Review Required cutoff)
 * - d >= 0.90 -> 0
 */
export function distanceToSimilarityScore(distance: number): number {
  const clamped = Math.max(0, distance);
  const ratio = Math.min(1, clamped / 0.9);
  return Math.round(Math.max(0, Math.min(100, (1 - Math.pow(ratio, 1.85)) * 100)));
}

export function similarityScoreToMaxDistance(score: number): number {
  const normalized = Math.max(0, Math.min(100, score)) / 100;
  return 0.9 * Math.pow(Math.max(0, 1 - normalized), 1 / 1.85);
}

const QUALITY_RANK: Record<FaceQualityLabel, number> = {
  Good: 3,
  Fair: 2,
  Low: 1,
};

export function qualityRank(label: FaceQualityLabel): number {
  return QUALITY_RANK[label];
}

/**
 * Compares every detected face in each scanned photograph independently
 * against ONLY the single selected reference face, and assigns each photo
 * into HIGH CONFIDENCE, REVIEW REQUIRED, or NO MATCH.
 */
export function evaluatePhotosAgainstReferenceFace(
  scannedPhotos: ScannedPhoto[],
  selectedRefFace: DetectedFace | null,
  highThreshold: number,
  reviewThreshold: number,
  reviewDecisions: Record<string, ReviewDecision>
): EvaluatedPhotoResult[] {
  if (!selectedRefFace || scannedPhotos.length === 0) {
    return [];
  }

  const effectiveReview = Math.min(reviewThreshold, highThreshold);
  const results: EvaluatedPhotoResult[] = [];

  for (const photo of scannedPhotos) {
    if (photo.status !== 'indexed') continue;

    const hits: MatchedFaceHit[] = [];
    let bestHit: MatchedFaceHit | null = null;

    for (const face of photo.faces) {
      const distance = euclideanDistance(selectedRefFace.descriptor, face.descriptor);
      const similarityScore = distanceToSimilarityScore(distance);
      const hit: MatchedFaceHit = {
        box: face.box,
        distance,
        similarityScore,
        quality: face.quality,
        detectionScore: face.detectionScore,
      };
      if (!bestHit || distance < bestHit.distance) {
        bestHit = hit;
      }
      if (similarityScore >= effectiveReview) {
        hits.push(hit);
      }
    }

    const bestSimilarity = bestHit ? bestHit.similarityScore : 0;
    const bestDistance = bestHit ? bestHit.distance : 1;

    let category: MatchCategory = 'none';
    if (bestHit && bestSimilarity >= highThreshold) {
      category = 'high';
    } else if (bestHit && bestSimilarity >= effectiveReview) {
      category = 'review';
    }

    const reviewDecision: ReviewDecision = reviewDecisions[photo.id] ?? 'pending';
    let processingStatus = photo.fromCache ? 'Cached' : 'Processed';
    if (category === 'high') {
      processingStatus = photo.fromCache ? 'Matched (Cached)' : 'Matched';
    } else if (category === 'review') {
      if (reviewDecision === 'confirmed') processingStatus = 'Confirmed';
      else if (reviewDecision === 'dismissed') processingStatus = 'Dismissed';
      else processingStatus = 'Needs Review';
    } else if (photo.faces.length === 0) {
      processingStatus = 'No Faces';
    }

    results.push({
      photo,
      category,
      reviewDecision,
      bestHit,
      hits,
      bestSimilarity,
      bestDistance,
      qualityLabel: bestHit ? bestHit.quality.label : 'Low',
      processingStatus,
    });
  }

  return results;
}
