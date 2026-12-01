import {useEffect, useRef} from 'react';
import {Eye, EyeOff} from 'lucide-react';
import type {TrackedHand} from '../types/studio';

interface WebcamPreviewProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  handsRef: React.MutableRefObject<TrackedHand[]>;
  isVisible: boolean;
  isStreamReady: boolean;
  onToggleVisible: () => void;
}

const CONNECTIONS: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [0, 9], [9, 10], [10, 11], [11, 12],
  [0, 13], [13, 14], [14, 15], [15, 16],
  [0, 17], [17, 18], [18, 19], [19, 20],
  [5, 9], [9, 13], [13, 17],
];

export function WebcamPreview({
  videoRef,
  handsRef,
  isVisible,
  isStreamReady,
  onToggleVisible,
}: WebcamPreviewProps) {
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Share the active MediaStream with the visible corner preview element
  useEffect(() => {
    const srcVideo = videoRef.current;
    const dstVideo = previewVideoRef.current;
    if (!isVisible || !isStreamReady || !srcVideo || !dstVideo) return;

    if (srcVideo.srcObject && dstVideo.srcObject !== srcVideo.srcObject) {
      dstVideo.srcObject = srcVideo.srcObject;
      dstVideo.play().catch(() => {});
    }
  }, [isVisible, isStreamReady, videoRef]);

  // Draw crisp mirrored landmark overlay on top of the corner preview
  useEffect(() => {
    if (!isVisible || !isStreamReady) return;
    let rafId = 0;

    const renderOverlay = () => {
      const canvas = overlayCanvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          const hands = handsRef.current;
          for (const hand of hands) {
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.78)';
            ctx.lineWidth = 1.4;
            for (const [a, b] of CONNECTIONS) {
              const p1 = hand.landmarks[a];
              const p2 = hand.landmarks[b];
              ctx.beginPath();
              ctx.moveTo(p1.x * canvas.width, p1.y * canvas.height);
              ctx.lineTo(p2.x * canvas.width, p2.y * canvas.height);
              ctx.stroke();
            }
            for (let i = 0; i < hand.landmarks.length; i++) {
              const p = hand.landmarks[i];
              const isTip = i === 4 || i === 8 || i === 12 || i === 16 || i === 20;
              ctx.fillStyle = isTip ? '#f8fafc' : '#38bdf8';
              ctx.beginPath();
              ctx.arc(p.x * canvas.width, p.y * canvas.height, isTip ? 2.6 : 1.5, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
      }
      rafId = requestAnimationFrame(renderOverlay);
    };

    rafId = requestAnimationFrame(renderOverlay);
    return () => cancelAnimationFrame(rafId);
  }, [isVisible, isStreamReady, handsRef]);

  if (!isStreamReady) return null;

  if (!isVisible) {
    return (
      <button
        type="button"
        onClick={onToggleVisible}
        className="fixed bottom-20 sm:bottom-4 right-4 z-20 inline-flex items-center gap-2 rounded-xl border border-white/12 bg-[#070b14]/80 backdrop-blur-md px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/12 transition-colors cursor-pointer"
      >
        <Eye className="w-3.5 h-3.5 text-cyan-300" />
        <span>Show Camera</span>
      </button>
    );
  }

  return (
    <div className="fixed bottom-20 sm:bottom-4 right-4 z-20 w-44 sm:w-48 aspect-[4/3] rounded-xl border border-white/12 bg-[#050811] overflow-hidden shadow-2xl group">
      <video
        ref={previewVideoRef}
        playsInline
        muted
        className="w-full h-full object-cover -scale-x-100 opacity-85"
      />
      <canvas
        ref={overlayCanvasRef}
        width={192}
        height={144}
        className="absolute inset-0 w-full h-full pointer-events-none"
      />
      <div className="absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-black/80 to-transparent pointer-events-none" />
      <div className="absolute bottom-1.5 left-2.5 right-1.5 flex items-center justify-between">
        <span className="text-[11px] font-medium text-slate-200">Camera Feed</span>
        <button
          type="button"
          onClick={onToggleVisible}
          title="Hide camera preview"
          aria-label="Hide camera preview"
          className="rounded-md p-1 text-slate-300 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
        >
          <EyeOff className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
