import {Camera, Hand, Loader2, Sparkles, AlertTriangle} from 'lucide-react';

interface LaunchOverlayProps {
  status: 'idle' | 'initializing' | 'error';
  errorMessage: string | null;
  onStart: () => void;
}

const GESTURE_GUIDE = [
  {
    name: 'Open Palm',
    detail: 'Radial particle burst & shockwave ring',
  },
  {
    name: 'Closed Fist',
    detail: 'Gravitational vortex pulls particles inward',
  },
  {
    name: 'Thumb & Index Pinch',
    detail: 'Concentrated orbiting energy orb',
  },
  {
    name: 'Peace Sign',
    detail: 'Twin helical fingertip light ribbons',
  },
];

export function LaunchOverlay({status, errorMessage, onStart}: LaunchOverlayProps) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-6 bg-[#040710]/82">
      <div className="w-full max-w-2xl rounded-2xl border border-white/12 bg-[#080d1a]/95 p-8 sm:p-10 shadow-2xl">
        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-2.5 text-xs font-medium text-cyan-300/90 tracking-wide">
              <Hand className="w-4 h-4" />
              <span>Real-Time Webcam Hand Tracking</span>
              <span aria-hidden="true">·</span>
              <span>3D X-Ray & Particle Engine</span>
            </div>

            <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-white [text-wrap:balance]">
              X-Ray Vision & luminous particle fields driven by your hands
            </h1>

            <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl">
              Allow camera access and raise one or two hands in front of your webcam. Experience
              real-time 3D radiographic hand skeletons, long-lasting ghost pose trails, and eight
              fluid particle modes.
            </p>
          </div>

          {status === 'error' && errorMessage && (
            <div className="flex items-start gap-3 rounded-xl border border-rose-500/35 bg-rose-500/10 p-4 text-sm text-rose-200">
              <AlertTriangle className="w-5 h-5 shrink-0 text-rose-400 mt-0.5" />
              <div className="flex flex-col gap-1">
                <span className="font-medium text-rose-100">Camera access needed</span>
                <span className="text-rose-200/90 leading-relaxed">{errorMessage}</span>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            {GESTURE_GUIDE.map((item) => (
              <div
                key={item.name}
                className="rounded-xl border border-white/8 bg-white/[0.03] px-4 py-3 flex flex-col gap-1"
              >
                <span className="text-sm font-medium text-slate-100">{item.name}</span>
                <span className="text-xs text-slate-400 leading-relaxed">{item.detail}</span>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-white/10">
            <span className="text-xs text-slate-400">
              Video frames are processed locally on your device for tracking.
            </span>

            <button
              type="button"
              onClick={onStart}
              disabled={status === 'initializing'}
              className="inline-flex items-center gap-2.5 rounded-xl bg-cyan-400 px-6 py-3 text-sm font-semibold text-slate-950 transition-all hover:bg-cyan-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
            >
              {status === 'initializing' ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Initializing Camera & Tracker...</span>
                </>
              ) : status === 'error' ? (
                <>
                  <Camera className="w-4 h-4" />
                  <span>Retry Camera Access</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Start Experience</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
