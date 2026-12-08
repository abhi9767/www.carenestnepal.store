import 'dotenv/config';
import express, { Request, Response } from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { LiveServerMessage, Modality } from '@google/genai';
import {
  buildSystemInstruction,
  createApiApp,
  getAiClient,
  parseGeminiError,
  PortalContext,
} from './src/server/createApiApp.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = await createApiApp();

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/live' });

  wss.on('connection', async (clientWs: WebSocket, req) => {
    let liveSession: Awaited<ReturnType<ReturnType<typeof getAiClient>['live']['connect']>> | null =
      null;
    let isClosed = false;

    const sendSafe = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    try {
      const reqUrl = new URL(req.url ?? '/live', 'http://localhost:3000');
      const portalParam = reqUrl.searchParams.get('portal');
      const portalContext: PortalContext =
        portalParam === 'shopper' ||
        portalParam === 'creator' ||
        portalParam === 'admin'
          ? portalParam
          : 'store';

      const ai = getAiClient();
      liveSession = await ai.live.connect({
        model: 'gemini-3.8-live',
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Zephyr' },
            },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          systemInstruction: buildSystemInstruction(portalContext, 'live'),
        },
        callbacks: {
          onopen: () => {
            sendSafe({ ready: true, model: 'gemini-3.8-live', portalContext });
          },
          onmessage: (message: LiveServerMessage) => {
            const content = message.serverContent;
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                sendSafe({ audio: part.inlineData.data });
              }
            }
            if (content?.inputTranscription?.text) {
              sendSafe({ inputTranscript: content.inputTranscription.text });
            }
            if (content?.outputTranscription?.text) {
              sendSafe({ outputTranscript: content.outputTranscription.text });
            }
            if (content?.interrupted) {
              sendSafe({ interrupted: true });
            }
            if (content?.turnComplete) {
              sendSafe({ turnComplete: true });
            }
          },
          onerror: (err) => {
            const parsed = parseGeminiError(err);
            sendSafe({ error: parsed.message });
          },
          onclose: () => {
            if (!isClosed) {
              sendSafe({ closed: true });
            }
          },
        },
      });
    } catch (error) {
      const parsed = parseGeminiError(error);
      sendSafe({ error: parsed.message });
      clientWs.close();
      return;
    }

    clientWs.on('message', (rawData) => {
      if (!liveSession || isClosed) return;
      try {
        const payload = JSON.parse(rawData.toString()) as {
          audio?: string;
          text?: string;
        };
        if (payload.audio) {
          liveSession.sendRealtimeInput({
            audio: { data: payload.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (payload.text && payload.text.trim()) {
          liveSession.sendRealtimeInput({
            text: payload.text.trim(),
          });
        }
      } catch (err) {
        const parsed = parseGeminiError(err);
        sendSafe({ error: parsed.message });
      }
    });

    clientWs.on('close', () => {
      isClosed = true;
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // Ignore double-close
        }
        liveSession = null;
      }
    });
  });

  const PORT = Number(process.env.PORT) || 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`CareNest full-stack server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start CareNest server:', err);
  process.exit(1);
});
