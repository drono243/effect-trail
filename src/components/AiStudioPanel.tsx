import {useState} from 'react';
import {Film, Loader2, Sparkles, Upload, Video, X, Zap} from 'lucide-react';
import type {AiChoreographyResult, VideoAnalysisResult} from '../types/studio';

interface AiStudioPanelProps {
  isOpen: boolean;
  activePresetName: string;
  recordedClipUrl: string | null;
  recordedClipBase64: string | null;
  recordedClipMime: string;
  isRecording: boolean;
  onStartRecordClip: () => void;
  onApplyChoreography: (result: AiChoreographyResult) => void;
  onClose: () => void;
}

const QUICK_MOODS = [
  'Slow bioluminescent deep-sea ribbons',
  'Explosive solar flare energy storm',
  'Weightless champagne stardust trails',
  'High-voltage electric lightning vortex',
];

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const dataUrl = reader.result as string;
      const commaIdx = dataUrl.indexOf(',');
      resolve(commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl);
    };
    reader.onerror = () => reject(new Error('Failed to read video file.'));
    reader.readAsDataURL(blob);
  });
}

export function AiStudioPanel({
  isOpen,
  activePresetName,
  recordedClipUrl,
  recordedClipBase64,
  recordedClipMime,
  isRecording,
  onStartRecordClip,
  onApplyChoreography,
  onClose,
}: AiStudioPanelProps) {
  const [tab, setTab] = useState<'director' | 'video'>('director');

  // Low-latency Mood Director state
  const [moodPrompt, setMoodPrompt] = useState('');
  const [isDirecting, setIsDirecting] = useState(false);
  const [directorError, setDirectorError] = useState<string | null>(null);
  const [directorResult, setDirectorResult] = useState<AiChoreographyResult | null>(null);

  // Video Understanding state
  const [uploadedUrl, setUploadedUrl] = useState<string | null>(null);
  const [uploadedBase64, setUploadedBase64] = useState<string | null>(null);
  const [uploadedMime, setUploadedMime] = useState<string>('video/mp4');
  const [uploadedName, setUploadedName] = useState<string>('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<VideoAnalysisResult | null>(null);

  if (!isOpen) return null;

  const activeVideoUrl = uploadedUrl ?? recordedClipUrl;
  const activeVideoBase64 = uploadedBase64 ?? recordedClipBase64;
  const activeVideoMime = uploadedUrl ? uploadedMime : recordedClipMime;

  const handleDirect = async (promptText: string) => {
    const clean = promptText.trim();
    if (!clean || isDirecting) return;

    setIsDirecting(true);
    setDirectorError(null);
    try {
      const res = await fetch('/api/ai/choreograph', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({prompt: clean}),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not generate studio parameters.');
      }
      setDirectorResult(data);
      onApplyChoreography(data);
    } catch (err) {
      setDirectorError(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setIsDirecting(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setVideoError(null);
    setAnalysis(null);

    if (file.size > 20 * 1024 * 1024) {
      setVideoError('Please choose a video file under 20 MB.');
      return;
    }

    try {
      const base64 = await blobToBase64(file);
      const url = URL.createObjectURL(file);
      setUploadedUrl(url);
      setUploadedBase64(base64);
      setUploadedMime(file.type || 'video/mp4');
      setUploadedName(file.name);
    } catch (err) {
      setVideoError(err instanceof Error ? err.message : 'Unable to load video.');
    }
  };

  const handleAnalyzeVideo = async () => {
    if (!activeVideoBase64 || isAnalyzing) return;
    setIsAnalyzing(true);
    setVideoError(null);

    try {
      const res = await fetch('/api/ai/analyze-video', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          videoBase64: activeVideoBase64,
          mimeType: activeVideoMime,
          presetName: activePresetName,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Video analysis failed.');
      }
      setAnalysis(data);
    } catch (err) {
      setVideoError(err instanceof Error ? err.message : 'Video analysis failed.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  return (
    <aside
      aria-label="AI Studio Tools"
      className="fixed top-20 left-4 bottom-20 z-20 w-[370px] max-w-[calc(100vw-2rem)] rounded-2xl border border-white/10 bg-[#070b14]/92 shadow-2xl flex flex-col overflow-hidden"
    >
      <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-cyan-300" />
          <h2 className="font-display text-base font-semibold text-white">AI Studio</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close AI Studio"
          className="rounded-lg p-1.5 text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Mode Switcher */}
      <div className="px-5 pt-3">
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-white/[0.05] p-1 border border-white/8">
          <button
            type="button"
            onClick={() => setTab('director')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition-colors cursor-pointer ${
              tab === 'director'
                ? 'bg-cyan-400 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            <span>Mood Director</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('video')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition-colors cursor-pointer ${
              tab === 'video'
                ? 'bg-cyan-400 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Film className="w-3.5 h-3.5" />
            <span>Video Insights</span>
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto studio-scroll px-5 py-4 flex flex-col gap-4">
        {tab === 'director' ? (
          <>
            <p className="text-xs text-slate-300 leading-relaxed">
              Describe any atmosphere, energy, or motion style to immediately calibrate the preset
              and particle physics.
            </p>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleDirect(moodPrompt);
              }}
              className="flex flex-col gap-2.5"
            >
              <textarea
                rows={3}
                value={moodPrompt}
                onChange={(e) => setMoodPrompt(e.target.value)}
                placeholder="e.g. Slow cosmic nebula with long golden trails..."
                className="w-full rounded-xl border border-white/12 bg-white/[0.04] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/60 resize-none"
              />
              <button
                type="submit"
                disabled={isDirecting || !moodPrompt.trim()}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-400 px-4 py-2.5 text-xs font-semibold text-slate-950 hover:bg-cyan-300 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                {isDirecting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Tuning Particle Physics...</span>
                  </>
                ) : (
                  <>
                    <Zap className="w-3.5 h-3.5" />
                    <span>Apply Visual Direction</span>
                  </>
                )}
              </button>
            </form>

            <div className="flex flex-col gap-2">
              <span className="text-xs font-medium text-slate-400">Quick Directions</span>
              <div className="flex flex-col gap-1.5">
                {QUICK_MOODS.map((mood) => (
                  <button
                    key={mood}
                    type="button"
                    onClick={() => {
                      setMoodPrompt(mood);
                      handleDirect(mood);
                    }}
                    className="text-left rounded-lg border border-white/8 bg-white/[0.03] px-3 py-2 text-xs text-slate-200 hover:bg-white/[0.08] hover:border-white/20 transition-colors cursor-pointer"
                  >
                    {mood}
                  </button>
                ))}
              </div>
            </div>

            {directorError && (
              <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-200">
                {directorError}
              </div>
            )}

            {directorResult && (
              <div className="rounded-xl border border-cyan-400/25 bg-cyan-400/[0.06] p-3.5 flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-cyan-200">Parameters Applied</span>
                  {directorResult.latencyMs !== undefined && (
                    <span className="font-mono-tabular text-cyan-300/80">
                      {directorResult.latencyMs}ms
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-200 leading-relaxed">
                  {directorResult.choreographyNote}
                </p>
              </div>
            )}
          </>
        ) : (
          <>
            <p className="text-xs text-slate-300 leading-relaxed">
              Record a live 6-second canvas performance or upload a video clip to extract key
              motion dynamics, timestamps, and visual insights.
            </p>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setUploadedUrl(null);
                  setUploadedBase64(null);
                  setAnalysis(null);
                  onStartRecordClip();
                }}
                disabled={isRecording}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.05] px-3 py-2.5 text-xs font-medium text-white hover:bg-white/10 disabled:opacity-50 transition-colors cursor-pointer"
              >
                <Video className="w-3.5 h-3.5 text-rose-400" />
                <span>{isRecording ? 'Recording...' : 'Record 6s Clip'}</span>
              </button>

              <label className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.05] px-3 py-2.5 text-xs font-medium text-white hover:bg-white/10 transition-colors cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-cyan-300" />
                <span>Upload Video</span>
                <input
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
            </div>

            {activeVideoUrl && (
              <div className="flex flex-col gap-2.5">
                <div className="rounded-xl overflow-hidden border border-white/10 bg-black">
                  <video
                    src={activeVideoUrl}
                    controls
                    playsInline
                    className="w-full aspect-video object-contain"
                  />
                </div>
                {uploadedName && (
                  <span className="text-[11px] text-slate-400 truncate">{uploadedName}</span>
                )}
                <button
                  type="button"
                  onClick={handleAnalyzeVideo}
                  disabled={isAnalyzing}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-400 px-4 py-2.5 text-xs font-semibold text-slate-950 hover:bg-cyan-300 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {isAnalyzing ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Analyzing Video Content...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Analyze Key Information</span>
                    </>
                  )}
                </button>
              </div>
            )}

            {videoError && (
              <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-200">
                {videoError}
              </div>
            )}

            {analysis && (
              <div className="flex flex-col gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4">
                <div className="flex flex-col gap-1">
                  <span className="text-xs font-semibold text-cyan-300">Summary</span>
                  <p className="text-xs text-slate-200 leading-relaxed">{analysis.summary}</p>
                </div>

                <div className="flex flex-col gap-1">
                  <span className="text-xs font-semibold text-slate-300">Motion & Mood</span>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {analysis.dominantMotion} · {analysis.visualMood}
                  </p>
                </div>

                {analysis.keyMoments?.length > 0 && (
                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs font-semibold text-slate-300">Key Moments</span>
                    <ul className="flex flex-col gap-1.5">
                      {analysis.keyMoments.map((m, idx) => (
                        <li key={idx} className="text-xs text-slate-300 flex gap-2">
                          <span className="font-mono-tabular text-cyan-300 shrink-0">
                            {m.timestamp}
                          </span>
                          <span>{m.observation}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {analysis.recommendations?.length > 0 && (
                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs font-semibold text-slate-300">Suggestions</span>
                    <ul className="flex flex-col gap-1 text-xs text-slate-300 list-disc list-inside">
                      {analysis.recommendations.map((rec, idx) => (
                        <li key={idx}>{rec}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
