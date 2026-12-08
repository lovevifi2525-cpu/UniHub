import React from 'react';

interface AuroraWaveformOrbProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  active?: boolean;
  className?: string;
}

export const AuroraWaveformOrb: React.FC<AuroraWaveformOrbProps> = ({
  size = 'sm',
  active = false,
  className = '',
}) => {
  const sizeMap = {
    xs: {
      wrapper: 'w-8 h-8',
      barsGap: 'gap-[2px]',
      barWidth: 'w-[2px]',
      heights: ['h-2', 'h-3.5', 'h-4.5', 'h-3', 'h-2'],
    },
    sm: {
      wrapper: 'w-9 h-9',
      barsGap: 'gap-[2.5px]',
      barWidth: 'w-[2.5px]',
      heights: ['h-2', 'h-3.5', 'h-5', 'h-3', 'h-2'],
    },
    md: {
      wrapper: 'w-12 h-12',
      barsGap: 'gap-[3px]',
      barWidth: 'w-[3px]',
      heights: ['h-2.5', 'h-4.5', 'h-6', 'h-4', 'h-2.5'],
    },
    lg: {
      wrapper: 'w-24 h-24',
      barsGap: 'gap-[5px]',
      barWidth: 'w-[5px]',
      heights: ['h-5', 'h-9', 'h-13', 'h-8', 'h-5'],
    },
  };

  const cfg = sizeMap[size];

  return (
    <div
      aria-hidden="true"
      className={`relative rounded-full flex items-center justify-center shrink-0 overflow-hidden bg-[#25277A] border border-[#00B5E2]/60 shadow-[0_0_24px_rgba(0,181,226,0.4)] ${cfg.wrapper} ${className}`}
    >
      {/* Multi-stop UTCC Navy & Cyan sphere aura */}
      <div
        className="absolute inset-0 opacity-95"
        style={{
          background:
            'radial-gradient(circle at 28% 25%, rgba(0, 181, 226, 0.78), transparent 58%), radial-gradient(circle at 75% 75%, rgba(46, 49, 146, 0.85), transparent 60%), linear-gradient(135deg, #2E3192 0%, #25277A 100%)',
        }}
      />
      {/* Subtle top glass specular highlight */}
      <div className="absolute inset-[1px] rounded-full bg-gradient-to-b from-white/25 via-transparent to-transparent pointer-events-none" />

      {/* 5 Glowing Vertical Waveform Bars */}
      <div className={`relative z-10 flex items-center ${cfg.barsGap}`}>
        {cfg.heights.map((hCls, idx) => (
          <span
            key={idx}
            style={
              active ? { animationDelay: `${idx * 120}ms` } : undefined
            }
            className={`${cfg.barWidth} ${hCls} rounded-full bg-gradient-to-b from-[#FFFFFF] via-[#FFFFFF] to-[#00B5E2] shadow-[0_0_8px_rgba(0,181,226,0.85)] ${
              active ? 'wave-bar-active' : ''
            }`}
          />
        ))}
      </div>
    </div>
  );
};
