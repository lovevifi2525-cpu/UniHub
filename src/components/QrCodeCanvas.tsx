import React, { useEffect, useRef } from 'react';
import QRCode from 'qrcode';
import { Download } from 'lucide-react';

interface QrCodeCanvasProps {
  value: string;
  size?: number;
  label?: string;
  downloadFilename?: string;
  compact?: boolean;
}

export const QrCodeCanvas: React.FC<QrCodeCanvasProps> = ({
  value,
  size = 200,
  label,
  downloadFilename,
  compact = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!canvasRef.current || !value) return;
    QRCode.toCanvas(
      canvasRef.current,
      value,
      {
        width: size,
        margin: compact ? 2 : 3,
        errorCorrectionLevel: 'M',
        color: {
          dark: '#0f172a',
          light: '#ffffff',
        },
      },
      (err) => {
        if (err) console.error('QR render error:', err);
      }
    );
  }, [value, size, compact]);

  const handleDownload = () => {
    if (!canvasRef.current) return;
    const url = canvasRef.current.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = downloadFilename || `${value}.png`;
    a.click();
  };

  return (
    <div className={`flex flex-col items-center ${compact ? 'gap-1.5' : 'gap-3'}`}>
      <div
        className={`${compact ? 'p-1.5 rounded-xl' : 'p-3.5 rounded-2xl'} bg-[#FFFFFF] border border-[#00B5E2]/35 shadow-sm`}
      >
        <canvas ref={canvasRef} width={size} height={size} className="block" />
      </div>
      {!compact && (
        <div className="text-center">
          <p className="font-mono text-xs font-medium text-[#1F2937] dark:text-[#FFFFFF] tabular-nums select-all break-all max-w-xs">
            {value}
          </p>
          {label && (
            <p className="text-xs text-[#1F2937]/70 dark:text-white/75 mt-0.5">
              {label}
            </p>
          )}
        </div>
      )}
      {downloadFilename && (
        <button
          type="button"
          onClick={handleDownload}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#2E3192] dark:text-[#FFFFFF] bg-[#FFFFFF] dark:bg-white/[0.10] border border-[#00B5E2]/40 dark:border-[#00B5E2]/45 rounded-full hover:bg-[#E6F8FD] dark:hover:bg-[#2E3192] transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 text-[#00B5E2]" />
          ดาวน์โหลด QR Code (.PNG)
        </button>
      )}
    </div>
  );
};
