import {useCallback, useEffect, useRef, useState} from 'react';
import {AiStudioPanel} from './components/AiStudioPanel';
import {LaunchOverlay} from './components/LaunchOverlay';
import {PresetDock} from './components/PresetDock';
import {SettingsDrawer} from './components/SettingsDrawer';
import {TopBar} from './components/TopBar';
import {WebcamPreview} from './components/WebcamPreview';
import {ParticleEngine} from './engine/ParticleEngine';
import {XRayEngine} from './engine/XRayEngine';
import {DEFAULT_SETTINGS, PRESET_MAP} from './presets/presets';
import {HandTrackerService} from './tracking/handTracker';
import type {
  AiChoreographyResult,
  GestureType,
  PresetId,
  StudioSettings,
  TrackedHand,
  TrackingFrameState,
  TwoHandInteraction,
} from './types/studio';

type LaunchStatus = 'idle' | 'initializing' | 'ready' | 'error';

const EMPTY_TRACKING: TrackingFrameState = {
  hands: [],
  twoHandInteraction: 'none',
  interHandDistance: null,
  interHandMidpoint: null,
  fps: 60,
  timestamp: 0,
};

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const dataUrl = reader.result as string;
      const idx = dataUrl.indexOf(',');
      resolve(idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl);
    };
    reader.onerror = () => reject(new Error('Failed to encode recorded clip.'));
    reader.readAsDataURL(blob);
  });
}

export default function App() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const xrayMountRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const engineRef = useRef<ParticleEngine | null>(null);
  const xrayEngineRef = useRef<XRayEngine | null>(null);
  const trackerRef = useRef<HandTrackerService | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const handsRef = useRef<TrackedHand[]>([]);
  const compositeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const isRecordingRef = useRef(false);

  const [settings, setSettings] = useState<StudioSettings>(DEFAULT_SETTINGS);
  const settingsRef = useRef<StudioSettings>(DEFAULT_SETTINGS);

  const [isPaused, setIsPaused] = useState(false);
  const isPausedRef = useRef(false);

  const [launchStatus, setLaunchStatus] = useState<LaunchStatus>('idle');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [showSettings, setShowSettings] = useState(false);
  const [showAiPanel, setShowAiPanel] = useState(false);

  // Throttled HUD telemetry state (updated at ~8Hz so React never bottlenecks 60 FPS)
  const [hudState, setHudState] = useState<{
    handsCount: number;
    primaryGesture: GestureType;
    twoHandInteraction: TwoHandInteraction;
    fps: number;
  }>({
    handsCount: 0,
    primaryGesture: 'none',
    twoHandInteraction: 'none',
    fps: 60,
  });

  // Canvas clip recording state for AI Video Insights
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [recordedClipUrl, setRecordedClipUrl] = useState<string | null>(null);
  const [recordedClipBase64, setRecordedClipBase64] = useState<string | null>(null);
  const [recordedClipMime, setRecordedClipMime] = useState<string>('video/webm');

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordTimerRef = useRef<number | null>(null);
  const recordStopTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    isPausedRef.current = isPaused;
  }, [isPaused]);

  // Sync MediaPipe confidence & maxHands dynamically
  useEffect(() => {
    trackerRef.current?.updateOptions(settings.maxHands, settings.trackingConfidence);
  }, [settings.maxHands, settings.trackingConfidence]);

  // Initialize ParticleEngine, XRayEngine, & main 60 FPS loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const xrayMount = xrayMountRef.current;
    if (!canvas || !xrayMount) return;

    const engine = new ParticleEngine(canvas);
    engineRef.current = engine;

    const xrayEngine = new XRayEngine(xrayMount);
    xrayEngineRef.current = xrayEngine;

    const handleResize = () => {
      engine.resize(window.innerWidth, window.innerHeight);
      xrayEngine.resize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', handleResize);

    let rafId = 0;
    let lastFrameMs = performance.now();
    let lastVideoTime = -1;
    let lastTracking: TrackingFrameState = EMPTY_TRACKING;
    let fpsAccumulator = 0;
    let fpsFrames = 0;
    let currentFps = 60;
    let lastHudSyncMs = 0;

    const tick = (nowMs: number) => {
      const dtSec = Math.max(0.001, (nowMs - lastFrameMs) / 1000);
      lastFrameMs = nowMs;

      fpsAccumulator += dtSec;
      fpsFrames += 1;
      if (fpsAccumulator >= 0.45) {
        currentFps = Math.round(fpsFrames / fpsAccumulator);
        fpsAccumulator = 0;
        fpsFrames = 0;
      }

      const video = videoRef.current;
      const tracker = trackerRef.current;
      const curSettings = settingsRef.current;

      if (
        tracker &&
        video &&
        video.readyState >= 2 &&
        video.videoWidth > 0 &&
        !isPausedRef.current
      ) {
        if (video.currentTime !== lastVideoTime) {
          lastVideoTime = video.currentTime;
          lastTracking = tracker.detectFrame(
            video,
            nowMs,
            curSettings.trackingSmoothing,
            curSettings.movementSensitivity,
            currentFps,
          );
          handsRef.current = lastTracking.hands;
        }
      }

      engine.stepAndRender(dtSec, nowMs, lastTracking, curSettings, isPausedRef.current);

      if (curSettings.presetId === 'xray_vision') {
        xrayEngine.stepAndRender(dtSec, nowMs, lastTracking, curSettings, isPausedRef.current);
      }

      if (isRecordingRef.current && compositeCanvasRef.current) {
        const comp = compositeCanvasRef.current;
        const cctx = comp.getContext('2d');
        if (cctx) {
          cctx.globalCompositeOperation = 'source-over';
          cctx.drawImage(canvas, 0, 0, comp.width, comp.height);
          if (curSettings.presetId === 'xray_vision') {
            cctx.globalCompositeOperation = 'screen';
            cctx.drawImage(xrayEngine.getCanvas(), 0, 0, comp.width, comp.height);
            cctx.globalCompositeOperation = 'source-over';
          }
        }
      }

      if (nowMs - lastHudSyncMs > 125) {
        lastHudSyncMs = nowMs;
        const nextHandsCount = lastTracking.hands.length;
        const nextGesture: GestureType = lastTracking.hands[0]?.gesture ?? 'none';
        const nextTwoHand = lastTracking.twoHandInteraction;

        setHudState((prev) => {
          if (
            prev.handsCount === nextHandsCount &&
            prev.primaryGesture === nextGesture &&
            prev.twoHandInteraction === nextTwoHand &&
            prev.fps === currentFps
          ) {
            return prev;
          }
          return {
            handsCount: nextHandsCount,
            primaryGesture: nextGesture,
            twoHandInteraction: nextTwoHand,
            fps: currentFps,
          };
        });
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      engine.clear();
      xrayEngine.dispose();
      xrayEngineRef.current = null;
    };
  }, []);

  // Fullscreen listener
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Cleanup camera & MediaPipe on unmount
  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      trackerRef.current?.dispose();
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      if (recordStopTimeoutRef.current) window.clearTimeout(recordStopTimeoutRef.current);
    };
  }, []);

  const handleStartExperience = useCallback(async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setLaunchStatus('error');
      setCameraError(
        'Webcam capture is not supported in this browser or context. Try a modern Chromium, Firefox, or Safari browser over HTTPS.',
      );
      return;
    }

    setLaunchStatus('initializing');
    setCameraError(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: {ideal: 1280},
          height: {ideal: 720},
          facingMode: 'user',
          frameRate: {ideal: 60, min: 24},
        },
        audio: false,
      });

      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) {
        throw new Error('Video element failed to mount.');
      }
      video.srcObject = stream;
      await video.play();

      if (!trackerRef.current) {
        trackerRef.current = new HandTrackerService();
      }
      await trackerRef.current.initialize(
        settingsRef.current.maxHands,
        settingsRef.current.trackingConfidence,
      );

      setLaunchStatus('ready');
    } catch (err) {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }

      let message = 'Unable to access your webcam.';
      if (err instanceof DOMException) {
        if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
          message =
            'Camera permission was denied. Please enable webcam access in your browser address bar and try again.';
        } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
          message = 'No camera device was detected. Connect a webcam and try again.';
        } else if (err.name === 'NotReadableError' || err.name === 'TrackStartError') {
          message =
            'Your camera is currently in use by another application. Close the other app and retry.';
        } else {
          message = err.message || message;
        }
      } else if (err instanceof Error) {
        message = err.message;
      }

      setLaunchStatus('error');
      setCameraError(message);
    }
  }, []);

  const updateSetting = useCallback(
    <K extends keyof StudioSettings>(key: K, value: StudioSettings[K]) => {
      setSettings((prev) => ({...prev, [key]: value}));
    },
    [],
  );

  const handleSelectPreset = useCallback((id: PresetId) => {
    setSettings((prev) => ({...prev, presetId: id}));
  }, []);

  const handleClear = useCallback(() => {
    engineRef.current?.clear();
    xrayEngineRef.current?.clear();
  }, []);

  const handleTogglePause = useCallback(() => {
    setIsPaused((prev) => !prev);
  }, []);

  const handleToggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await (containerRef.current ?? document.documentElement).requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen denial in restricted iframes
    }
  }, []);

  const stopRecording = useCallback(() => {
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (recordStopTimeoutRef.current) {
      window.clearTimeout(recordStopTimeoutRef.current);
      recordStopTimeoutRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    isRecordingRef.current = false;
    setIsRecording(false);
  }, []);

  const startRecording = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || isRecording) return;

    try {
      const comp = document.createElement('canvas');
      comp.width = Math.min(1280, window.innerWidth);
      comp.height = Math.min(720, window.innerHeight);
      compositeCanvasRef.current = comp;
      isRecordingRef.current = true;

      const stream = comp.captureStream(30);
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : MediaRecorder.isTypeSupported('video/webm')
          ? 'video/webm'
          : '';

      const recorder = mimeType
        ? new MediaRecorder(stream, {mimeType, videoBitsPerSecond: 2_500_000})
        : new MediaRecorder(stream);

      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      recorder.onstop = async () => {
        compositeCanvasRef.current = null;
        isRecordingRef.current = false;
        const finalMime = recorder.mimeType || 'video/webm';
        const blob = new Blob(chunks, {type: finalMime});
        const url = URL.createObjectURL(blob);
        try {
          const base64 = await blobToBase64(blob);
          setRecordedClipUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return url;
          });
          setRecordedClipBase64(base64);
          setRecordedClipMime(finalMime.split(';')[0] || 'video/webm');
          setShowAiPanel(true);
        } catch {
          URL.revokeObjectURL(url);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setIsRecording(true);
      setRecordingSeconds(0);

      recordTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);

      recordStopTimeoutRef.current = window.setTimeout(() => {
        stopRecording();
      }, 6000);
    } catch {
      compositeCanvasRef.current = null;
      isRecordingRef.current = false;
      setIsRecording(false);
    }
  }, [isRecording, stopRecording]);

  const handleToggleRecord = useCallback(() => {
    if (isRecording) {
      stopRecording();
    } else {
      startRecording();
    }
  }, [isRecording, startRecording, stopRecording]);

  const handleApplyChoreography = useCallback((result: AiChoreographyResult) => {
    setSettings((prev) => ({
      ...prev,
      presetId: PRESET_MAP[result.presetId] ? result.presetId : prev.presetId,
      particleSize: Math.max(0.4, Math.min(2.5, result.particleSize ?? prev.particleSize)),
      particleDensity: Math.max(0.3, Math.min(2.0, result.particleDensity ?? prev.particleDensity)),
      trailDuration: Math.max(2.0, Math.min(10.0, result.trailDuration ?? prev.trailDuration)),
      glowIntensity: Math.max(0.2, Math.min(2.0, result.glowIntensity ?? prev.glowIntensity)),
      animationSpeed: Math.max(0.3, Math.min(2.2, result.animationSpeed ?? prev.animationSpeed)),
      bgColor: /^#[0-9a-fA-F]{6}$/.test(result.bgColor) ? result.bgColor : prev.bgColor,
    }));
  }, []);

  const activePreset = PRESET_MAP[settings.presetId] ?? PRESET_MAP.galaxy;

  return (
    <div
      ref={containerRef}
      className="relative w-screen h-screen overflow-hidden select-none"
      style={{backgroundColor: settings.bgColor}}
    >
      {/* Hidden source video element driving MediaPipe HandLandmarker */}
      <video ref={videoRef} playsInline muted className="hidden" />

      {/* Full-viewport 60 FPS Particle & Ribbon Canvas */}
      <canvas ref={canvasRef} className="block w-full h-full" />

      {/* Three.js WebGL 3D X-Ray Vision Layer */}
      <div
        ref={xrayMountRef}
        className={`pointer-events-none fixed inset-0 z-[5] mix-blend-screen transition-opacity duration-200 ${
          settings.presetId === 'xray_vision' ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Initial Camera Permission & Launch Screen */}
      {launchStatus !== 'ready' && (
        <LaunchOverlay
          status={launchStatus}
          errorMessage={cameraError}
          onStart={handleStartExperience}
        />
      )}

      {/* Minimal Floating Studio HUD */}
      {launchStatus === 'ready' && (
        <>
          <TopBar
            handsCount={hudState.handsCount}
            maxHands={settings.maxHands}
            primaryGesture={hudState.primaryGesture}
            twoHandInteraction={hudState.twoHandInteraction}
            fps={hudState.fps}
            isPaused={isPaused}
            isFullscreen={isFullscreen}
            isRecording={isRecording}
            recordingSeconds={recordingSeconds}
            showSettings={showSettings}
            showAiPanel={showAiPanel}
            onTogglePause={handleTogglePause}
            onClear={handleClear}
            onToggleFullscreen={handleToggleFullscreen}
            onToggleSettings={() => setShowSettings((v) => !v)}
            onToggleAiPanel={() => setShowAiPanel((v) => !v)}
            onToggleRecord={handleToggleRecord}
          />

          <PresetDock
            activePresetId={settings.presetId}
            onSelectPreset={handleSelectPreset}
          />

          <SettingsDrawer
            isOpen={showSettings}
            settings={settings}
            onUpdate={updateSetting}
            onResetAll={() => setSettings(DEFAULT_SETTINGS)}
            onClose={() => setShowSettings(false)}
          />

          <AiStudioPanel
            isOpen={showAiPanel}
            activePresetName={activePreset.name}
            recordedClipUrl={recordedClipUrl}
            recordedClipBase64={recordedClipBase64}
            recordedClipMime={recordedClipMime}
            isRecording={isRecording}
            onStartRecordClip={startRecording}
            onApplyChoreography={handleApplyChoreography}
            onClose={() => setShowAiPanel(false)}
          />

          <WebcamPreview
            videoRef={videoRef}
            handsRef={handsRef}
            isVisible={settings.showWebcam}
            isStreamReady={launchStatus === 'ready'}
            onToggleVisible={() => updateSetting('showWebcam', !settings.showWebcam)}
          />
        </>
      )}
    </div>
  );
}
