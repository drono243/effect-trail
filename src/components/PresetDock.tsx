import {VISUAL_PRESETS} from '../presets/presets';
import type {PresetId} from '../types/studio';

interface PresetDockProps {
  activePresetId: PresetId;
  onSelectPreset: (id: PresetId) => void;
}

export function PresetDock({activePresetId, onSelectPreset}: PresetDockProps) {
  return (
    <nav
      aria-label="Visual Effect Presets"
      className="fixed bottom-4 left-4 right-4 sm:right-auto sm:left-1/2 sm:-translate-x-1/2 z-20 flex items-center gap-1 rounded-2xl border border-white/10 bg-[#070b14]/88 p-1.5 overflow-x-auto max-w-full shadow-2xl"
    >
      {VISUAL_PRESETS.map((preset) => {
        const isActive = preset.id === activePresetId;
        return (
          <button
            key={preset.id}
            type="button"
            onClick={() => onSelectPreset(preset.id)}
            title={preset.subtitle}
            className={`group relative flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium transition-all whitespace-nowrap shrink-0 cursor-pointer ${
              isActive
                ? 'bg-white/14 text-white shadow-sm'
                : 'text-slate-300 hover:text-white hover:bg-white/[0.06]'
            }`}
          >
            <span
              className="w-2 h-2 rounded-full shrink-0 transition-transform group-hover:scale-110"
              style={{
                backgroundColor: preset.accentHex,
                boxShadow: isActive ? `0 0 10px ${preset.accentHex}` : 'none',
              }}
            />
            <span>{preset.name}</span>
          </button>
        );
      })}
    </nav>
  );
}
