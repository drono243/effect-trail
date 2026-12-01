import {RotateCcw, X} from 'lucide-react';
import {BACKGROUND_SWATCHES, DEFAULT_SETTINGS} from '../presets/presets';
import type {StudioSettings} from '../types/studio';

interface SettingsDrawerProps {
  isOpen: boolean;
  settings: StudioSettings;
  onUpdate: <K extends keyof StudioSettings>(key: K, value: StudioSettings[K]) => void;
  onResetAll: () => void;
  onClose: () => void;
}

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  format?: (val: number) => string;
  onChange: (val: number) => void;
}

function SliderRow({
  label,
  value,
  min,
  max,
  step,
  unit = '',
  format,
  onChange,
}: SliderRowProps) {
  const display = format ? format(value) : `${value.toFixed(2).replace(/\.00$/, '')}${unit}`;
  return (
    <label className="flex flex-col gap-2">
      <div className="flex items-center justify-between text-xs">
        <span className="text-slate-200 font-medium">{label}</span>
        <span className="font-mono-tabular text-slate-400">{display}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="studio-slider"
      />
    </label>
  );
}

export function SettingsDrawer({
  isOpen,
  settings,
  onUpdate,
  onResetAll,
  onClose,
}: SettingsDrawerProps) {
  if (!isOpen) return null;

  return (
    <aside
      aria-label="Studio Customization Settings"
      className="fixed top-20 right-4 bottom-20 z-20 w-[330px] max-w-[calc(100vw-2rem)] rounded-2xl border border-white/10 bg-[#070b14]/92 shadow-2xl flex flex-col overflow-hidden"
    >
      <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
        <h2 className="font-display text-base font-semibold text-white">Studio Settings</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close settings"
          className="rounded-lg p-1.5 text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto studio-scroll px-5 py-4 flex flex-col gap-6">
        {/* Particle Physics */}
        <section className="flex flex-col gap-4">
          <h3 className="text-xs font-semibold text-cyan-300/90 tracking-wide">
            Particle & Trail Physics
          </h3>
          <SliderRow
            label="Trail Duration"
            value={settings.trailDuration}
            min={2.0}
            max={10.0}
            step={0.2}
            format={(v) => `${v.toFixed(1)}s`}
            onChange={(v) => onUpdate('trailDuration', v)}
          />
          <SliderRow
            label="Particle Size"
            value={settings.particleSize}
            min={0.4}
            max={2.5}
            step={0.05}
            format={(v) => `${v.toFixed(2)}x`}
            onChange={(v) => onUpdate('particleSize', v)}
          />
          <SliderRow
            label="Particle Density"
            value={settings.particleDensity}
            min={0.3}
            max={2.0}
            step={0.05}
            format={(v) => `${v.toFixed(2)}x`}
            onChange={(v) => onUpdate('particleDensity', v)}
          />
          <SliderRow
            label="Emission Rate"
            value={settings.emissionRate}
            min={0.2}
            max={2.5}
            step={0.05}
            format={(v) => `${v.toFixed(2)}x`}
            onChange={(v) => onUpdate('emissionRate', v)}
          />
          <SliderRow
            label="Glow Intensity"
            value={settings.glowIntensity}
            min={0.2}
            max={2.0}
            step={0.05}
            format={(v) => `${v.toFixed(2)}x`}
            onChange={(v) => onUpdate('glowIntensity', v)}
          />
          <SliderRow
            label="Animation Speed"
            value={settings.animationSpeed}
            min={0.3}
            max={2.2}
            step={0.05}
            format={(v) => `${v.toFixed(2)}x`}
            onChange={(v) => onUpdate('animationSpeed', v)}
          />
        </section>

        <div className="h-px bg-white/8" />

        {/* Hand Tracking */}
        <section className="flex flex-col gap-4">
          <h3 className="text-xs font-semibold text-cyan-300/90 tracking-wide">
            Hand Tracking Calibration
          </h3>

          <div className="flex flex-col gap-2">
            <span className="text-xs font-medium text-slate-200">Tracking Mode</span>
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-white/[0.05] p-1 border border-white/8">
              <button
                type="button"
                onClick={() => onUpdate('maxHands', 1)}
                className={`rounded-lg py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  settings.maxHands === 1
                    ? 'bg-cyan-400 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                One Hand
              </button>
              <button
                type="button"
                onClick={() => onUpdate('maxHands', 2)}
                className={`rounded-lg py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  settings.maxHands === 2
                    ? 'bg-cyan-400 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Two Hands
              </button>
            </div>
          </div>

          <SliderRow
            label="Movement Sensitivity"
            value={settings.movementSensitivity}
            min={0.3}
            max={2.5}
            step={0.05}
            format={(v) => `${v.toFixed(2)}x`}
            onChange={(v) => onUpdate('movementSensitivity', v)}
          />
          <SliderRow
            label="Tracking Smoothing"
            value={settings.trackingSmoothing}
            min={0.0}
            max={0.95}
            step={0.05}
            format={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => onUpdate('trackingSmoothing', v)}
          />
          <SliderRow
            label="Detection Confidence"
            value={settings.trackingConfidence}
            min={0.3}
            max={0.9}
            step={0.05}
            format={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => onUpdate('trackingConfidence', v)}
          />

          <div className="flex flex-col gap-2.5 pt-1">
            <label className="flex items-center justify-between text-xs text-slate-200 cursor-pointer">
              <span>Show Hand Skeleton</span>
              <input
                type="checkbox"
                checked={settings.showSkeleton}
                onChange={(e) => onUpdate('showSkeleton', e.target.checked)}
                className="h-4 w-4 accent-cyan-400 rounded cursor-pointer"
              />
            </label>
            <label className="flex items-center justify-between text-xs text-slate-200 cursor-pointer">
              <span>Show Webcam Preview</span>
              <input
                type="checkbox"
                checked={settings.showWebcam}
                onChange={(e) => onUpdate('showWebcam', e.target.checked)}
                className="h-4 w-4 accent-cyan-400 rounded cursor-pointer"
              />
            </label>
          </div>
        </section>

        <div className="h-px bg-white/8" />

        {/* Canvas Atmosphere */}
        <section className="flex flex-col gap-3">
          <h3 className="text-xs font-semibold text-cyan-300/90 tracking-wide">
            Canvas Background
          </h3>
          <div className="flex items-center gap-2 flex-wrap">
            {BACKGROUND_SWATCHES.map((swatch) => {
              const selected = settings.bgColor.toLowerCase() === swatch.color.toLowerCase();
              return (
                <button
                  key={swatch.color}
                  type="button"
                  title={swatch.label}
                  onClick={() => onUpdate('bgColor', swatch.color)}
                  className={`w-7 h-7 rounded-lg border transition-transform cursor-pointer ${
                    selected
                      ? 'border-cyan-400 scale-110'
                      : 'border-white/20 hover:border-white/50'
                  }`}
                  style={{backgroundColor: swatch.color}}
                />
              );
            })}
            <label
              title="Custom background color"
              className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-1 text-xs text-slate-300 cursor-pointer hover:border-white/30"
            >
              <input
                type="color"
                value={settings.bgColor}
                onChange={(e) => onUpdate('bgColor', e.target.value)}
                className="w-4 h-4 bg-transparent border-0 p-0 cursor-pointer"
              />
              <span className="font-mono-tabular uppercase">{settings.bgColor}</span>
            </label>
          </div>
        </section>
      </div>

      <div className="px-5 py-3.5 border-t border-white/10 flex items-center justify-between">
        <button
          type="button"
          onClick={onResetAll}
          disabled={
            JSON.stringify({...settings, presetId: DEFAULT_SETTINGS.presetId}) ===
            JSON.stringify(DEFAULT_SETTINGS)
          }
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-white disabled:opacity-40 cursor-pointer transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Restore Defaults</span>
        </button>
        <span className="text-[11px] text-slate-500">Live Engine</span>
      </div>
    </aside>
  );
}
