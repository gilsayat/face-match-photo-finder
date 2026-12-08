import React from 'react';

export const PixelsPhotolabLogo: React.FC = () => {
  return (
    <div className="flex flex-col items-center justify-center select-none pointer-events-none">
      <img
        src="./assets/aistudio/pholab_2fc9610f.jpg"
        alt="Pixels Photolab"
        draggable={false}
        className="w-56 sm:w-64 max-w-[70%] h-auto object-contain mix-blend-screen opacity-90"
      />
    </div>
  );
};
