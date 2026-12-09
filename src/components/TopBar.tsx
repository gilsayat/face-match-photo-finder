import React, {useState} from 'react';
import {Download} from 'lucide-react';
import {usePWAInstall} from '../hooks/usePWAInstall';

export const TopBar: React.FC = () => {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  return (
    <>
      <header className="h-10 shrink-0 border-b border-[#222731] bg-[#0B0C0E] px-4 flex items-center justify-between gap-6">
        <a
          href="#workspace"
          onClick={(e) => e.preventDefault()}
          className="inline-flex items-center gap-2 font-display text-sm font-semibold tracking-tight text-[#F3F4F6] whitespace-nowrap shrink-0"
        >
          <img
            src="./app-icon.png"
            alt=""
            aria-hidden="true"
            draggable={false}
            className="w-5 h-5 object-contain shrink-0 select-none"
          />
          <span>PhotoLab Focal Match v1.0</span>
        </a>

        <div className="flex items-center shrink-0">
          {!isInstalled && isInstallable && (
            <button
              type="button"
              onClick={install}
              className="inline-flex items-center gap-1.5 rounded bg-[#E5A93C] px-2.5 py-1 text-xs font-semibold text-[#0B0C0E] hover:bg-[#F0BA54] transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3 h-3" aria-hidden="true" />
              Install App
            </button>
          )}

          {!isInstalled && !isInstallable && isIOS && (
            <button
              type="button"
              onClick={() => setShowIOSGuide(true)}
              className="inline-flex items-center gap-1.5 rounded bg-[#E5A93C] px-2.5 py-1 text-xs font-semibold text-[#0B0C0E] hover:bg-[#F0BA54] transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3 h-3" aria-hidden="true" />
              Install App
            </button>
          )}
        </div>
      </header>

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-title"
        >
          <div className="w-full max-w-sm rounded-lg border border-[#272C36] bg-[#16191F] p-6">
            <h3 id="ios-install-title" className="text-base font-semibold text-[#F3F4F6]">
              Install Offline App
            </h3>
            <p className="mt-2.5 text-sm leading-relaxed text-[#9AA2B1]">
              1. Tap the <strong className="text-[#F3F4F6]">Share</strong> button in Safari.
              <br />
              2. Choose <strong className="text-[#F3F4F6]">Add to Home Screen</strong> to
              run offline.
            </p>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-5 w-full rounded-md border border-[#272C36] bg-[#1D2129] py-2 text-xs font-medium text-[#F3F4F6] hover:bg-[#272C36] transition-colors cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </>
  );
};
