import React from 'react';
import {
  CheckSquare,
  Copy,
  Download,
  FileJson,
  FileSpreadsheet,
  LayoutGrid,
  List,
  Loader2,
  Search,
  Square,
} from 'lucide-react';
import type {CategoryFilter, SortOption, ViewMode} from '../types/face';

interface CategoryCounts {
  matches: number;
  high: number;
  review: number;
  none: number;
  issues: number;
}

interface ResultsToolbarProps {
  categoryFilter: CategoryFilter;
  counts: CategoryCounts;
  highThreshold: number;
  reviewThreshold: number;
  searchQuery: string;
  sortBy: SortOption;
  viewMode: ViewMode;
  visibleCount: number;
  selectedCount: number;
  preserveFolders: boolean;
  isExportingZip: boolean;
  zipProgress: number;
  onCategoryChange: (cat: CategoryFilter) => void;
  onHighThresholdChange: (val: number) => void;
  onReviewThresholdChange: (val: number) => void;
  onSearchQueryChange: (q: string) => void;
  onSortChange: (sort: SortOption) => void;
  onViewModeChange: (mode: ViewMode) => void;
  onToggleSelectAll: () => void;
  onPreserveFoldersChange: (val: boolean) => void;
  onCopyPaths: () => void;
  onExportCsv: () => void;
  onExportJson: () => void;
  onDownloadZip: () => void;
}

export const ResultsToolbar: React.FC<ResultsToolbarProps> = ({
  categoryFilter,
  counts,
  highThreshold,
  reviewThreshold,
  searchQuery,
  sortBy,
  viewMode,
  visibleCount,
  selectedCount,
  preserveFolders,
  isExportingZip,
  zipProgress,
  onCategoryChange,
  onHighThresholdChange,
  onReviewThresholdChange,
  onSearchQueryChange,
  onSortChange,
  onViewModeChange,
  onToggleSelectAll,
  onPreserveFoldersChange,
  onCopyPaths,
  onExportCsv,
  onExportJson,
  onDownloadZip,
}) => {
  const tabs: Array<{id: CategoryFilter; label: string; count: number; accent?: boolean}> = [
    {id: 'matches', label: 'All Matches', count: counts.matches, accent: true},
    {id: 'high', label: 'High Confidence', count: counts.high},
    {id: 'review', label: 'Review Required', count: counts.review},
    {id: 'none', label: 'No Match', count: counts.none},
    {id: 'issues', label: 'Issues', count: counts.issues},
  ];

  const isIssuesTab = categoryFilter === 'issues';
  const allVisibleSelected = visibleCount > 0 && selectedCount === visibleCount;

  return (
    <div className="shrink-0 border-b border-[#222731] bg-[#111317] px-4 py-2.5 space-y-2.5">
      {/* Row 1: Category Filter Tabs + View Switch */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Match categories"
          className="flex items-center gap-1 overflow-x-auto"
        >
          {tabs.map((tab) => {
            const active = categoryFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onCategoryChange(tab.id)}
                className={`px-2.5 py-1 text-xs rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                  active
                    ? 'bg-[#1D2129] text-[#F3F4F6] font-medium border border-[#343B48]'
                    : 'text-[#9AA2B1] hover:text-[#F3F4F6] border border-transparent'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`ml-1.5 font-mono text-[11px] ${
                    tab.id === 'issues' && tab.count > 0
                      ? 'text-[#FCA5A5]'
                      : active && tab.accent
                        ? 'text-[#E5A93C]'
                        : 'text-[#697282]'
                  }`}
                >
                  {tab.count.toLocaleString()}
                </span>
              </button>
            );
          })}
        </div>

        {!isIssuesTab && (
          <div className="inline-flex items-center rounded border border-[#272C36] bg-[#0B0C0E] p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => onViewModeChange('list')}
              aria-label="List and path table view"
              title="List / File & Path table"
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-[3px] text-[11px] transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'list'
                  ? 'bg-[#272C36] text-[#F3F4F6] font-medium'
                  : 'text-[#697282] hover:text-[#9AA2B1]'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              List
            </button>
            <button
              type="button"
              onClick={() => onViewModeChange('grid')}
              aria-label="Photo grid view"
              title="Photo grid"
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-[3px] text-[11px] transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'grid'
                  ? 'bg-[#272C36] text-[#F3F4F6] font-medium'
                  : 'text-[#697282] hover:text-[#9AA2B1]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Grid
            </button>
          </div>
        )}
      </div>

      {/* Row 2: Threshold Controls + Search + Sort */}
      {!isIssuesTab && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <label
              className="flex items-center gap-2 whitespace-nowrap"
              title="Distance-derived similarity score (0–100), not a statistical probability"
            >
              <span className="text-[11px] text-[#9AA2B1]">High ≥</span>
              <input
                type="range"
                min={50}
                max={100}
                step={1}
                value={highThreshold}
                onChange={(e) => onHighThresholdChange(Number(e.target.value))}
                className="darkroom-slider w-24"
              />
              <span className="w-7 font-mono text-[11px] text-[#E5A93C] tabular-nums text-right">
                {highThreshold}
              </span>
            </label>

            <label
              className="flex items-center gap-2 whitespace-nowrap"
              title="Distance-derived similarity score (0–100) for Review Required band"
            >
              <span className="text-[11px] text-[#9AA2B1]">Review ≥</span>
              <input
                type="range"
                min={35}
                max={highThreshold}
                step={1}
                value={Math.min(reviewThreshold, highThreshold)}
                onChange={(e) => onReviewThresholdChange(Number(e.target.value))}
                className="darkroom-slider w-20"
              />
              <span className="w-7 font-mono text-[11px] text-[#F3F4F6] tabular-nums text-right">
                {Math.min(reviewThreshold, highThreshold)}
              </span>
            </label>

            <span className="hidden xl:inline text-[10px] text-[#697282]">
              Score 0–100 (distance metric, not probability)
            </span>
          </div>

          <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end">
            <div className="relative min-w-[160px] max-w-[220px] flex-1">
              <Search className="w-3.5 h-3.5 text-[#697282] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchQueryChange(e.target.value)}
                placeholder="Filter file or folder..."
                className="w-full rounded border border-[#272C36] bg-[#0B0C0E] pl-8 pr-2.5 py-1 text-xs text-[#F3F4F6] placeholder:text-[#697282] focus:outline-none focus:border-[#E5A93C]"
              />
            </div>

            <select
              aria-label="Sort results"
              value={sortBy}
              onChange={(e) => onSortChange(e.target.value as SortOption)}
              className="rounded border border-[#272C36] bg-[#0B0C0E] px-2.5 py-1 text-xs text-[#F3F4F6] focus:outline-none focus:border-[#E5A93C] cursor-pointer"
            >
              <option value="similarity">Sort: Similarity Score</option>
              <option value="quality">Sort: Face Quality</option>
              <option value="path">Sort: Folder Path</option>
              <option value="name">Sort: File Name</option>
            </select>
          </div>
        </div>
      )}

      {/* Row 3: Selection & Report / ZIP Export Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#1D2129] text-[11px]">
        <div className="flex items-center gap-3">
          {!isIssuesTab ? (
            <>
              <button
                type="button"
                onClick={onToggleSelectAll}
                disabled={visibleCount === 0}
                className="inline-flex items-center gap-1.5 text-[#9AA2B1] hover:text-[#F3F4F6] disabled:opacity-40 cursor-pointer"
              >
                {allVisibleSelected ? (
                  <CheckSquare className="w-3.5 h-3.5 text-[#E5A93C]" />
                ) : (
                  <Square className="w-3.5 h-3.5" />
                )}
                {allVisibleSelected ? 'Deselect All' : 'Select All'}
              </button>
              <span className="text-[#697282] tabular-nums">
                {selectedCount > 0
                  ? `${selectedCount.toLocaleString()} selected`
                  : `${visibleCount.toLocaleString()} shown`}
              </span>
            </>
          ) : (
            <span className="text-[#9AA2B1] tabular-nums">
              {counts.issues.toLocaleString()} integrity{' '}
              {counts.issues === 1 ? 'record' : 'records'} logged
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {!isIssuesTab && (
            <>
              <label className="hidden sm:inline-flex items-center gap-1.5 text-[#9AA2B1] mr-1 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={preserveFolders}
                  onChange={(e) => onPreserveFoldersChange(e.target.checked)}
                  className="accent-[#E5A93C] cursor-pointer"
                />
                Keep folders
              </label>

              <button
                type="button"
                onClick={onCopyPaths}
                disabled={visibleCount === 0}
                className="inline-flex items-center gap-1 rounded border border-[#272C36] bg-[#16191F] px-2 py-1 text-[11px] text-[#F3F4F6] hover:bg-[#1D2129] disabled:opacity-40 transition-colors cursor-pointer"
                title="Copy full file paths to clipboard"
              >
                <Copy className="w-3 h-3 text-[#9AA2B1]" />
                Copy Paths
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onExportCsv}
            disabled={counts.matches + counts.none === 0 && counts.issues === 0}
            className="inline-flex items-center gap-1 rounded border border-[#272C36] bg-[#16191F] px-2 py-1 text-[11px] text-[#F3F4F6] hover:bg-[#1D2129] disabled:opacity-40 transition-colors cursor-pointer"
            title="Export categorized results report as CSV"
          >
            <FileSpreadsheet className="w-3 h-3 text-[#9AA2B1]" />
            CSV
          </button>

          <button
            type="button"
            onClick={onExportJson}
            disabled={counts.matches + counts.none === 0 && counts.issues === 0}
            className="inline-flex items-center gap-1 rounded border border-[#272C36] bg-[#16191F] px-2 py-1 text-[11px] text-[#F3F4F6] hover:bg-[#1D2129] disabled:opacity-40 transition-colors cursor-pointer"
            title="Export results and integrity log as JSON"
          >
            <FileJson className="w-3 h-3 text-[#9AA2B1]" />
            JSON
          </button>

          {!isIssuesTab && (
            <button
              type="button"
              onClick={onDownloadZip}
              disabled={visibleCount === 0 || isExportingZip}
              className="inline-flex items-center gap-1 rounded bg-[#E5A93C] px-2.5 py-1 text-[11px] font-semibold text-[#0B0C0E] hover:bg-[#F0BA54] disabled:opacity-40 transition-colors cursor-pointer"
            >
              {isExportingZip ? (
                <>
                  <Loader2 className="w-3 h-3 animate-spin" />
                  ZIP {zipProgress}%
                </>
              ) : (
                <>
                  <Download className="w-3 h-3" />
                  Export ZIP
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
