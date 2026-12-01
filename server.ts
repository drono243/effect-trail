import 'dotenv/config';
import express from 'express';
import path from 'path';
import {fileURLToPath} from 'url';
import {GoogleGenAI, ThinkingLevel, Type} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({limit: '35mb'}));

  app.get('/api/health', (_req, res) => {
    res.json({ok: true});
  });

  // Low-latency creative preset & physics director powered by gemini-3.1-flash-lite
  app.post('/api/ai/choreograph', async (req, res) => {
    try {
      const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
      if (!prompt || prompt.length > 500) {
        res.status(400).json({error: 'Please enter a short mood or visual effect description (1-500 characters).'});
        return;
      }

      const ai = getGeminiClient();
      const startedAt = Date.now();

      const response = await ai.models.generateContent({
        model: 'gemini-3.1-flash-lite',
        contents: `Translate this visual art request into studio parameters for an interactive hand-tracking particle engine: "${prompt}"`,
        config: {
          systemInstruction:
            'You are a visual effects director for an interactive hand-tracking particle studio. Choose the closest matching presetId from: xray_vision, galaxy, neon_flow, fire_energy, magic_dust, aurora, liquid_light, plasma, rainbow. Keep parameter values within their exact numeric ranges and write a concise, practical 1-sentence hand-movement suggestion in choreographyNote.',
          thinkingConfig: {thinkingLevel: ThinkingLevel.MINIMAL},
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              presetId: {
                type: Type.STRING,
                description:
                  'One of: xray_vision, galaxy, neon_flow, fire_energy, magic_dust, aurora, liquid_light, plasma, rainbow',
              },
              particleSize: {type: Type.NUMBER, description: '0.5 to 2.2'},
              particleDensity: {type: Type.NUMBER, description: '0.4 to 1.8'},
              trailDuration: {type: Type.NUMBER, description: '2.0 to 10.0 seconds'},
              glowIntensity: {type: Type.NUMBER, description: '0.4 to 2.0'},
              animationSpeed: {type: Type.NUMBER, description: '0.4 to 2.0'},
              bgColor: {type: Type.STRING, description: 'Deep dark hex color like #040710 or #090414'},
              choreographyNote: {type: Type.STRING, description: 'One practical sentence describing how to move hands for this effect.'},
            },
            required: [
              'presetId',
              'particleSize',
              'particleDensity',
              'trailDuration',
              'glowIntensity',
              'animationSpeed',
              'bgColor',
              'choreographyNote',
            ],
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText);
      const latencyMs = Date.now() - startedAt;

      res.json({
        ...parsed,
        latencyMs,
        model: 'gemini-3.1-flash-lite',
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to generate visual direction.';
      res.status(500).json({error: message});
    }
  });

  // Multimodal video analysis powered by gemini-4-hydrogen
  app.post('/api/ai/analyze-video', async (req, res) => {
    try {
      const videoBase64 = typeof req.body?.videoBase64 === 'string' ? req.body.videoBase64 : '';
      const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType : 'video/webm';
      const contextPreset = typeof req.body?.presetName === 'string' ? req.body.presetName : 'Visual Studio';

      if (!videoBase64) {
        res.status(400).json({error: 'No video data provided for analysis.'});
        return;
      }

      if (videoBase64.length > 32 * 1024 * 1024) {
        res.status(413).json({error: 'Video clip is too large. Please keep clips under 20 MB.'});
        return;
      }

      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: videoBase64,
              },
            },
            {
              text: `Analyze this video clip from an interactive visual effects session (active preset: ${contextPreset}). Identify the key visual events, hand or motion dynamics, color/energy composition, peak moments with approximate timestamps, and actionable suggestions for the creator.`,
            },
          ],
        },
        config: {
          systemInstruction:
            'You analyze video clips for key visual information, motion choreography, energy dynamics, and composition. Be concrete and grounded strictly in what is visible in the video frames.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: {type: Type.STRING, description: '2-3 sentence overview of what happens visually in the video.'},
              dominantMotion: {type: Type.STRING, description: 'Description of primary movement trajectories, gestures, or pacing.'},
              visualMood: {type: Type.STRING, description: 'Short phrase describing lighting, color palette, and energy.'},
              keyMoments: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    timestamp: {type: Type.STRING, description: 'e.g. 0:02'},
                    observation: {type: Type.STRING, description: 'What happens at this moment'},
                  },
                  required: ['timestamp', 'observation'],
                },
              },
              recommendations: {
                type: Type.ARRAY,
                items: {type: Type.STRING},
                description: '2-3 practical suggestions to enhance the visual performance or framing.',
              },
            },
            required: ['summary', 'dominantMotion', 'visualMood', 'keyMoments', 'recommendations'],
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText);

      res.json({
        ...parsed,
        model: 'gemini-4-hydrogen',
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Video analysis failed.';
      res.status(500).json({error: message});
    }
  });

  if (!isProd) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Aetheris Studio server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
