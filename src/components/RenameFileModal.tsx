import React, {useEffect, useMemo, useRef, useState} from 'react';
import {AlertCircle, Loader2, Pencil, X} from 'lucide-react';
import type {EvaluatedPhotoResult} from '../types/face';

interface RenameFileModalProps {
  result: EvaluatedPhotoResult | null;
  onClose: () => void;
  onConfirm: (photoId: string, newStem: string) => Promise<{ok: boolean; error?: string}>;
}

const RESERVED_WINDOWS_NAMES = new Set([
  'CON',
  'PRN',
  'AUX',
  'NUL',
  'COM1',
  'COM2',
  'COM3',
  'COM4',
  'COM5',
  'COM6',
  'COM7',
  'COM8',
  'COM9',
  'LPT1',
  'LPT2',
  'LPT3',
  'LPT4',
  'LPT5',
  'LPT6',
  'LPT7',
  'LPT8',
  'LPT9',
]);

function splitFilename(filename: string): {stem: string; ext: string} {
  const lastDot = filename.lastIndexOf('.');
  if (lastDot <= 0 || lastDot === filename.length - 1) {
    return {stem: filename, ext: ''};
  }
  return {
    stem: filename.slice(0, lastDot),
    ext: filename.slice(lastDot),
  };
}

function validateStem(stem: string, currentStem: string): string | null {
  const trimmed = stem.trim();
  if (!trimmed) return 'Filename cannot be empty.';
  if (trimmed === currentStem) return null;
  if (trimmed.length > 180) return 'Filename is too long (max 180 characters).';
  if (trimmed.endsWith('.') || trimmed.endsWith(' ')) {
    return 'Filename cannot end with a period or space.';
  }
  if (trimmed.includes('..')) return "Filename cannot contain '..'.";
  if (/[<>:"/\\|?*\x00-\x1f]/.test(trimmed)) {
    return 'Cannot use Windows reserved characters (\\ / : * ? " < > |).';
  }
  if (RESERVED_WINDOWS_NAMES.has(trimmed.toUpperCase())) {
    return `"${trimmed}" is a reserved Windows filename.`;
  }
  return null;
}

export const RenameFileModal: React.FC<RenameFileModalProps> = ({
  result,
  onClose,
  onConfirm,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const {stem: currentStem, ext} = useMemo(
    () => (result ? splitFilename(result.photo.name) : {stem: '', ext: ''}),
    [result]
  );

  const [draftStem, setDraftStem] = useState(currentStem);
  const [isSaving, setIsSaving] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    if (!result) return;
    setDraftStem(currentStem);
    setServerError(null);
    setIsSaving(false);
    const id = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
    return () => window.cancelAnimationFrame(id);
  }, [result, currentStem]);

  useEffect(() => {
    if (!result) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [result, isSaving, onClose]);

  if (!result) return null;

  const trimmedDraft = draftStem.trim();
  const validationError = validateStem(draftStem, currentStem);
  const isUnchanged = trimmedDraft === currentStem;
  const canSubmit = !isSaving && !validationError && !isUnchanged && trimmedDraft.length > 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setIsSaving(true);
    setServerError(null);
    const res = await onConfirm(result.photo.id, trimmedDraft);
    setIsSaving(false);
    if (res.ok) {
      onClose();
    } else {
      setServerError(res.error || 'Could not rename file.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rename-file-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSaving) {
          onClose();
        }
      }}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full max-w-md rounded-lg border border-[#272C36] bg-[#16191F] p-5 shadow-2xl space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <Pencil className="w-4 h-4 text-[#E5A93C] shrink-0" />
            <h3 id="rename-file-title" className="text-sm font-semibold text-[#F3F4F6]">
              Rename Photo File
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Close rename dialog"
            className="rounded p-1 text-[#9AA2B1] hover:bg-[#1D2129] hover:text-[#F3F4F6] disabled:opacity-40 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Selected photo context */}
        <div className="flex items-center gap-3 rounded-md border border-[#222731] bg-[#111317] p-2.5">
          <img
            src={result.photo.thumbnailUrl}
            alt={result.photo.name}
            className="w-12 h-12 rounded object-cover border border-[#272C36] shrink-0 bg-[#0B0C0E]"
          />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-[#F3F4F6] truncate" title={result.photo.name}>
              {result.photo.name}
            </p>
            <p
              className="mt-0.5 text-[10px] font-mono text-[#697282] truncate"
              title={result.photo.folderPath}
            >
              {result.photo.folderPath}
            </p>
          </div>
        </div>

        {/* New filename input with locked extension */}
        <div className="space-y-1.5">
          <label htmlFor="rename-stem-input" className="block text-[11px] text-[#9AA2B1]">
            New filename (extension preserved)
          </label>
          <div className="flex items-center rounded-md border border-[#272C36] bg-[#0B0C0E] focus-within:border-[#E5A93C] overflow-hidden">
            <input
              ref={inputRef}
              id="rename-stem-input"
              type="text"
              value={draftStem}
              disabled={isSaving}
              onChange={(e) => {
                setDraftStem(e.target.value);
                if (serverError) setServerError(null);
              }}
              placeholder="Enter new file name"
              className="min-w-0 flex-1 bg-transparent px-3 py-2 text-xs font-mono text-[#F3F4F6] placeholder:text-[#697282] focus:outline-none"
            />
            {ext && (
              <span className="shrink-0 border-l border-[#222731] bg-[#111317] px-2.5 py-2 text-xs font-mono text-[#9AA2B1] select-none">
                {ext}
              </span>
            )}
          </div>

          {(validationError || serverError) && (
            <p className="flex items-start gap-1.5 text-[11px] text-[#FCA5A5] pt-0.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{serverError || validationError}</span>
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="rounded-md border border-[#272C36] bg-[#1D2129] px-3 py-1.5 text-xs font-medium text-[#F3F4F6] hover:bg-[#272C36] disabled:opacity-40 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!canSubmit}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#E5A93C] px-3.5 py-1.5 text-xs font-semibold text-[#0B0C0E] hover:bg-[#F0BA54] disabled:bg-[#1D2129] disabled:text-[#697282] disabled:border disabled:border-[#272C36] transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            {isSaving ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Renaming...
              </>
            ) : (
              'Rename File'
            )}
          </button>
        </div>
      </form>
    </div>
  );
};
