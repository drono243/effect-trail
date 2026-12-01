import {
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Video,
  Square,
} from 'lucide-react';
import type {GestureType, TwoHandInteraction} from '../types/studio';
import {GESTURE_LABELS} from '../tracking/gestureRecognizer';

interface TopBarProps {
  handsCount: number;
  maxHands: 1 | 2;
  primaryGesture: GestureType;
  twoHandInteraction: TwoHandInteraction;
  fps: number;
  isPaused: boolean;
  isFullscreen: boolean;
  isRecording: boolean;
  recordingSeconds: number;
  showSettings: boolean;
  showAiPanel: boolean;
  onTogglePause: () => void;
  onClear: () => void;
  onToggleFullscreen: () => void;
  onToggleSettings: () => void;
  onToggleAiPanel: () => void;
  onToggleRecord: () => void;
}

export function TopBar({
  handsCount,
  maxHands,
  primaryGesture,
  twoHandInteraction,
  fps,
  isPaused,
  isFullscreen,
  isRecording,
  recordingSeconds,
  showSettings,
  showAiPanel,
  onTogglePause,
  onClear,
  onToggleFullscreen,
  onToggleSettings,
  onToggleAiPanel,
  onToggleRecord,
}: TopBarProps) {
  const twoHandLabel =
    twoHandInteraction === 'hands_apart'
      ? 'Wave Expansion'
      : twoHandInteraction === 'hands_together'
        ? 'Dual Convergence'
        : null;

  const activeBehavior = twoHandLabel ?? GESTURE_LABELS[primaryGesture];

  return (
    <header className="fixed top-4 left-4 right-4 z-20 flex items-center justify-between gap-4 pointer-events-none">
      {/* Zone 1: Single-element Brand Wordmark */}
      <div className="pointer-events-auto flex items-center rounded-xl border border-white/10 bg-[#070b14]/88 px-4 py-2.5">
        <span className="font-display text-base font-semibold tracking-tight text-white whitespace-nowrap shrink-0">
          Aetheris
        </span>
      </div>

      {/* Zone 2: Clean unboxed tracking & gesture readout */}
      <div className="hidden md:flex pointer-events-auto items-center gap-3 rounded-xl border border-white/10 bg-[#070b14]/88 px-4 py-2.5 text-xs text-slate-300">
        <span className={handsCount > 0 ? 'text-cyan-300 font-medium' : 'text-slate-400'}>
          {handsCount > 0 ? `Hands ${handsCount}/${maxHands} Detected` : 'No Hand Detected'}
        </span>
        <span aria-hidden="true" className="text-slate-600">
          ·
        </span>
        <span className="text-slate-200 whitespace-nowrap">
          {handsCount > 0 ? activeBehavior : 'Raise hands to emit particles'}
        </span>
        <span aria-hidden="true" className="text-slate-600">
          ·
        </span>
        <span className="font-mono-tabular text-slate-400 whitespace-nowrap">{fps} FPS</span>
      </div>

      {/* Zone 3: Studio Action Controls */}
      <div className="pointer-events-auto flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#070b14]/88 p-1.5">
        <button
          type="button"
          onClick={onToggleRecord}
          title={isRecording ? 'Stop recording clip' : 'Record 6s clip for AI analysis'}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            isRecording
              ? 'bg-rose-500/20 text-rose-200 border border-rose-500/40'
              : 'text-slate-200 hover:bg-white/10'
          }`}
        >
          {isRecording ? (
            <>
              <Square className="w-3.5 h-3.5 fill-current text-rose-400" />
              <span className="font-mono-tabular">{recordingSeconds}s</span>
            </>
          ) : (
            <>
              <Video className="w-3.5 h-3.5 text-slate-300" />
              <span className="hidden sm:inline">Record</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onToggleAiPanel}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            showAiPanel
              ? 'bg-cyan-400/20 text-cyan-200 border border-cyan-400/35'
              : 'text-slate-200 hover:bg-white/10'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">AI Studio</span>
        </button>

        <button
          type="button"
          onClick={onToggleSettings}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            showSettings
              ? 'bg-white/15 text-white'
              : 'text-slate-200 hover:bg-white/10'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Settings</span>
        </button>

        <div className="w-px h-5 bg-white/10 mx-0.5" />

        <button
          type="button"
          onClick={onTogglePause}
          title={isPaused ? 'Resume animation' : 'Pause animation'}
          aria-label={isPaused ? 'Resume animation' : 'Pause animation'}
          className="inline-flex items-center justify-center rounded-lg p-2 text-slate-200 hover:bg-white/10 transition-colors cursor-pointer"
        >
          {isPaused ? <Play className="w-4 h-4 text-cyan-300" /> : <Pause className="w-4 h-4" />}
        </button>

        <button
          type="button"
          onClick={onClear}
          title="Clear particles and trails"
          aria-label="Clear particles and trails"
          className="inline-flex items-center justify-center rounded-lg p-2 text-slate-200 hover:bg-white/10 transition-colors cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onToggleFullscreen}
          title={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
          aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
          className="inline-flex items-center justify-center rounded-lg p-2 text-slate-200 hover:bg-white/10 transition-colors cursor-pointer"
        >
          {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </button>
      </div>
    </header>
  );
}
