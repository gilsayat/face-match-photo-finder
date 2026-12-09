import React from 'react';

export const PixelsPhotolabLogo: React.FC = () => {
  return (
    <div className="relative flex items-center justify-center select-none pointer-events-none">
      <div
        aria-hidden="true"
        className="workspace-logo-glow absolute -inset-7 rounded-full blur-2xl"
      />
      <img
        src="./app-icon.png"
        alt="PhotoLab Focal Match"
        draggable={false}
        className="workspace-logo-float relative w-28 h-28 sm:w-36 sm:h-36 object-contain opacity-95 drop-shadow-[0_12px_28px_rgba(0,0,0,0.45)]"
      />
    </div>
  );
};
