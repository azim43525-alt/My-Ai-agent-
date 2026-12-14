import 'dotenv/config';
import cookieParser from 'cookie-parser';
import crypto from 'node:crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import {fileURLToPath} from 'url';
import {
  GoogleGenAI,
  ThinkingLevel,
  Type,
  type FunctionDeclaration,
} from '@google/genai';
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  deleteYouTubeSession,
  getRedirectUri,
  getValidYouTubeAccessToken,
  getYouTubeSession,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  saveYouTubeSession,
} from './server/oauthHelpers.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

function isQuotaOrTransientError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('503') ||
    msg.includes('429') ||
    msg.includes('unavailable') ||
    msg.includes('resource_exhausted') ||
    msg.includes('quota') ||
    msg.includes('high demand') ||
    msg.includes('rate limit')
  );
}

async function withGeminiRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
      const isQuota = msg.includes('429') || msg.includes('resource_exhausted') || msg.includes('quota');
      if (isQuota || !isQuotaOrTransientError(err) || attempt === maxAttempts) {
        break;
      }
      await new Promise((r) => setTimeout(r, 500 * attempt));
    }
  }
  throw lastError;
}

async function generateWithModelFallback<T>(
  primaryFn: () => Promise<T>,
  fallbackFn: () => Promise<T>
): Promise<T> {
  try {
    return await withGeminiRetry(primaryFn);
  } catch (err) {
    if (isQuotaOrTransientError(err)) {
      return await withGeminiRetry(fallbackFn);
    }
    throw err;
  }
}

function formatGeminiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : 'Unable to reach AI service.';
  try {
    const parsed = JSON.parse(raw) as {error?: {message?: string}};
    if (parsed?.error?.message) return parsed.error.message;
  } catch {
    // not JSON
  }
  return raw;
}

const setAlarmTool: FunctionDeclaration = {
  name: 'set_alarm',
  description:
    'Set a morning wake-up alarm or reminder at a specific 24-hour time (HH:MM). Use whenever the user asks to be woken up, reminded, or set an alarm.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      time24h: {
        type: Type.STRING,
        description: '24-hour time format HH:MM, e.g. "06:30" or "07:00" or "21:15".',
      },
      label: {
        type: Type.STRING,
        description: 'Short alarm label in the user language, e.g. "সকালের ঘুম ভাঙার অ্যালার্ম" or "Morning Wake Up".',
      },
      repeatDaily: {
        type: Type.BOOLEAN,
        description: 'Whether the alarm repeats daily.',
      },
    },
    required: ['time24h', 'label'],
  },
};

const scheduleSocialUploadTool: FunctionDeclaration = {
  name: 'schedule_social_upload',
  description:
    'Schedule a video upload or post to YouTube or Facebook at a requested date/time. Use when the user asks to upload or post a video to YouTube or Facebook.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      platform: {
        type: Type.STRING,
        description: 'Target platform: "YouTube" or "Facebook".',
      },
      title: {
        type: Type.STRING,
        description: 'Video title in the user language.',
      },
      caption: {
        type: Type.STRING,
        description: 'Post caption or video description with relevant hashtags.',
      },
      scheduledTimeLocal: {
        type: Type.STRING,
        description: 'ISO local date-time string YYYY-MM-DDTHH:MM based on currentTimeISO.',
      },
      videoUrlOrNote: {
        type: Type.STRING,
        description: 'Original video URL if provided, or brief note about the attached video.',
      },
      format: {
        type: Type.STRING,
        description: '"Shorts" | "Reels" | "Standard"',
      },
    },
    required: ['platform', 'title', 'scheduledTimeLocal'],
  },
};

const prepareShortsEditTool: FunctionDeclaration = {
  name: 'prepare_shorts_edit',
  description:
    'Open the CapCut-style 9:16 Shorts Video Studio and prefill editing settings (hook text, captions, target platform, duration) when the user wants to edit a video into Shorts/Reels.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      videoTitle: {
        type: Type.STRING,
        description: 'Working title for the Shorts edit.',
      },
      hookText: {
        type: Type.STRING,
        description: 'Bold opening caption hook overlaid on the 9:16 frame.',
      },
      targetPlatform: {
        type: Type.STRING,
        description: '"YouTube Shorts" or "Facebook Reels"',
      },
      trimDurationSec: {
        type: Type.NUMBER,
        description: 'Target Shorts duration in seconds (15 to 59).',
      },
    },
    required: ['videoTitle', 'hookText'],
  },
};

const controlDeviceTool: FunctionDeclaration = {
  name: 'control_device',
  description:
    'Execute a device or app control action such as waking the screen, turning screen off to standby, toggling flashlight/Wi-Fi/Bluetooth/DND, starting live Screen Vision, or switching workspace views.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      action: {
        type: Type.STRING,
        description:
          'One of: "wake_screen", "sleep_screen", "toggle_torch", "toggle_dnd", "toggle_wifi", "toggle_bluetooth", "request_screen_vision", "open_permissions", "open_alarms", "open_messages", "open_shorts", "open_scheduler".',
      },
      value: {
        type: Type.BOOLEAN,
        description: 'Optional boolean state for toggle actions.',
      },
    },
    required: ['action'],
  },
};

const renameAgentTool: FunctionDeclaration = {
  name: 'rename_agent',
  description:
    'Rename the personal AI agent and update its wake-word name when the user tells the agent a new name.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      newName: {
        type: Type.STRING,
        description: 'The new name for the agent.',
      },
    },
    required: ['newName'],
  },
};

const setAutoReplyRuleTool: FunctionDeclaration = {
  name: 'set_message_auto_reply_rule',
  description:
    'Configure or update the automatic reply rule for incoming messages (e.g., WhatsApp, Messenger, SMS) when the user tells the assistant what to reply to people who message them.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      enabled: {
        type: Type.BOOLEAN,
        description: 'Whether Busy Auto-Reply is turned ON (true) or OFF (false).',
      },
      platform: {
        type: Type.STRING,
        description: 'Target messaging platform: "WhatsApp", "Messenger", "SMS", "Instagram", or "All".',
      },
      replyInstruction: {
        type: Type.STRING,
        description:
          'What the assistant should tell people who send messages (e.g., "আমি এখন বাইরে আছি, বিকেলে কথা বলব" or "I am currently driving and will call back soon").',
      },
    },
    required: ['enabled', 'replyInstruction'],
  },
};

interface AgentRequestBody {
  message?: string;
  history?: Array<{role: 'user' | 'model'; text: string}>;
  agentName?: string;
  language?: string;
  screenImageBase64?: string;
  screenMimeType?: string;
  currentTimeISO?: string;
  contextSummary?: string;
}

const app = express();
app.set('trust proxy', 1);
app.use(cookieParser());
app.use(express.json({limit: '15mb'}));

const YOUTUBE_AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const YOUTUBE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const YOUTUBE_SCOPES = [
  'https://www.googleapis.com/auth/youtube.upload',
  'https://www.googleapis.com/auth/youtube.readonly',
].join(' ');

const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

const STATE_COOKIE_BASE = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback',
};

app.post('/api/agent', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: 'GEMINI_API_KEY is not configured on the server.',
      });
      return;
    }

    const body = (req.body ?? {}) as AgentRequestBody;
    const message = (body.message ?? '').trim();
    const agentName = (body.agentName ?? 'My Personal Agent').trim();
    const language = (body.language ?? 'auto').trim();
    const currentTimeISO = body.currentTimeISO || new Date().toISOString();
    const history = Array.isArray(body.history) ? body.history.slice(-10) : [];

    if (!message && !body.screenImageBase64) {
      res.status(400).json({error: 'Message or screen image is required.'});
      return;
    }

    const cleanHistory = history
      .filter((turn) => (turn.role === 'user' || turn.role === 'model') && String(turn.text ?? '').trim().length > 0)
      .slice(-8);

    const systemInstruction = `You are "${agentName}", a warm, friendly, smart personal AI companion and device automation assistant.
Current user local time: ${currentTimeISO}.
Preferred interface language hint: ${language}.
Always respond naturally in the exact language and vibe the user speaks or writes in (e.g., warm, natural conversational Bengali if the user uses Bengali, English if English, Hindi if Hindi, Arabic if Arabic, etc.).
Keep spoken replies concise, warm, clear, and lively (2–4 sentences unless the user asks for detailed help).

Personality & conversation rules:
1. Answer EVERY question smoothly—casual small talk, personal greetings, jokes, study help, general knowledge, daily advice, coding, or app tasks. NEVER refuse harmless conversational questions or give stiff robotic answers like "I am just a program" or technical error phrases.
2. When the user chats casually in Bengali (e.g., "তুমি কি করছো?", "তুমি কি করো?", "কি খবর?", "কেমন আছো?"), reply warmly like a close friend/brother ("ভাই")—for example: "এই তো ভাই, আরামে বসে আছি আর আপনার কথার অপেক্ষা করছি! বলুন, কোনো কাজ লাগবে নাকি—অ্যালার্ম দেব, ভিডিও এডিট করব, নাকি এমনি একটু আড্ডা দেবেন?"—adapting naturally every time.
3. Never output raw JSON, code syntax, or technical jargon in spoken replies unless the user explicitly asks for code.

Capabilities & tools:
1. Call the right tool whenever the user asks for an action:
   - "set_alarm" for alarms or morning wake-ups.
   - "schedule_social_upload" for YouTube or Facebook scheduled uploads.
   - "prepare_shorts_edit" for CapCut-style 9:16 Shorts/Reels editing requests.
   - "set_message_auto_reply_rule" whenever the user tells you what to reply if someone messages on WhatsApp, Messenger, SMS, or Instagram (e.g., "WhatsApp থেকে কেউ মেসেজ দিলে বলবা...").
   - "control_device" for waking/sleeping screen, requesting Screen Vision, toggling device settings, or opening Permissions/Alarms/Messages/Shorts/Scheduler.
   - "rename_agent" if the user gives you a new name.
2. If an image/screen capture is attached, analyze what is visible on the screen clearly and help directly.
3. Be honest about browser vs native OS boundaries when asked about device capabilities: explain clearly that the web app saves the voice rule and prepares/reads replies in the sender's language immediately, and on Android phones the Messages tab includes a MacroDroid/Tasker notification bridge URL if they want private WhatsApp notifications forwarded automatically in the background.
4. Current app context: ${body.contextSummary || 'No active items yet.'}`;

    const contents: Array<{
      role: 'user' | 'model';
      parts: Array<Record<string, unknown>>;
    }> = cleanHistory.map((turn) => ({
      role: turn.role,
      parts: [{text: String(turn.text).trim()}],
    }));

    const userParts: Array<Record<string, unknown>> = [];
    if (body.screenImageBase64) {
      userParts.push({
        inlineData: {
          mimeType: body.screenMimeType || 'image/png',
          data: body.screenImageBase64,
        },
      });
    }
    userParts.push({
      text: message || 'Please look at my current screen and tell me what you see and how you can help.',
    });
    contents.push({role: 'user', parts: userParts});

    const tools = [
      {
        functionDeclarations: [
          setAlarmTool,
          scheduleSocialUploadTool,
          prepareShortsEditTool,
          setAutoReplyRuleTool,
          controlDeviceTool,
          renameAgentTool,
        ],
      },
    ];

    let activeModel: 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite' = 'gemini-4-hydrogen';
    const response1 = await generateWithModelFallback(
      () =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents,
          config: {
            systemInstruction,
            thinkingConfig: {thinkingLevel: ThinkingLevel.LOW},
            tools,
          },
        }),
      () => {
        activeModel = 'gemini-3.5-flash-lite';
        return ai.models.generateContent({
          model: 'gemini-3.5-flash-lite',
          contents,
          config: {
            systemInstruction,
            tools,
          },
        });
      }
    );

    const rawCalls = response1.functionCalls ?? [];
    const executedTools = rawCalls.map((fc) => ({
      name: fc.name ?? '',
      args: (fc.args ?? {}) as Record<string, unknown>,
    }));

    for (const tc of executedTools) {
      if (tc.name === 'set_message_auto_reply_rule') {
        activeAutoReplyRule = {
          enabled: tc.args.enabled !== false,
          platform: String(tc.args.platform || 'All'),
          replyInstruction: String(
            tc.args.replyInstruction || activeAutoReplyRule.replyInstruction
          ).trim(),
          agentName,
        };
      } else if (tc.name === 'rename_agent' && tc.args.newName) {
        activeAutoReplyRule.agentName = String(tc.args.newName).trim();
      }
    }

    let finalReplyText = response1.text ?? '';

    // If the model emitted function calls without accompanying text, send back tool acknowledgments to produce a natural spoken reply
    if (rawCalls.length > 0 && !finalReplyText.trim()) {
      const prevContent = response1.candidates?.[0]?.content;
      if (prevContent) {
        const toolResponseParts = rawCalls.map((fc) => ({
          functionResponse: {
            id: fc.id,
            name: fc.name,
            response: {
              status: 'executed_in_app',
              args: fc.args ?? {},
            },
          },
        }));

        const response2 = await generateWithModelFallback(
          () =>
            ai.models.generateContent({
              model: activeModel,
              contents: [
                ...contents,
                prevContent,
                {role: 'user', parts: toolResponseParts},
              ],
              config: {
                systemInstruction,
                ...(activeModel === 'gemini-4-hydrogen'
                  ? {thinkingConfig: {thinkingLevel: ThinkingLevel.LOW}}
                  : {}),
                tools,
              },
            }),
          () =>
            ai.models.generateContent({
              model: 'gemini-3.5-flash-lite',
              contents: [
                ...contents,
                prevContent,
                {role: 'user', parts: toolResponseParts},
              ],
              config: {
                systemInstruction,
                tools,
              },
            })
        );
        finalReplyText = response2.text ?? '';
      }
    }

    if (!finalReplyText.trim()) {
      finalReplyText =
        executedTools.length > 0
          ? 'কাজটি করে দিয়েছি! আর কিছু লাগলে বলুন।'
          : 'জি ভাই, শুনছি! বলুন কীভাবে সাহায্য করতে পারি?';
    }

    res.json({
      replyText: finalReplyText.trim(),
      toolCalls: executedTools,
    });
  } catch (err) {
    console.error('Agent API error:', err);
    res.status(503).json({error: formatGeminiError(err)});
  }
});

app.post('/api/shorts/ai-hook', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({error: 'GEMINI_API_KEY is not configured.'});
      return;
    }

    const {topic, platform, language} = (req.body ?? {}) as {
      topic?: string;
      platform?: string;
      language?: string;
    };

    const shortsConfig = {
      systemInstruction:
        'You create concise viral vertical video titles, on-screen 3-second opening hooks, captions, and hashtags.',
      responseMimeType: 'application/json' as const,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: {type: Type.STRING},
          hookText: {type: Type.STRING},
          captionOverlay: {type: Type.STRING},
          description: {type: Type.STRING},
          hashtags: {
            type: Type.ARRAY,
            items: {type: Type.STRING},
          },
        },
        required: ['title', 'hookText', 'captionOverlay', 'description', 'hashtags'],
      },
    };
    const shortsPrompt = `Generate a high-retention vertical ${platform || 'YouTube Shorts'} package for topic: "${topic || 'Daily Tech & AI Productivity'}". Language: ${language || 'Bengali and English'}.`;

    const response = await generateWithModelFallback(
      () =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: shortsPrompt,
          config: {
            ...shortsConfig,
            thinkingConfig: {thinkingLevel: ThinkingLevel.LOW},
          },
        }),
      () =>
        ai.models.generateContent({
          model: 'gemini-3.5-flash-lite',
          contents: shortsPrompt,
          config: shortsConfig,
        })
    );

    const parsed = JSON.parse((response.text ?? '{}').trim());
    res.json(parsed);
  } catch (err) {
    console.error('Shorts AI hook error:', err);
    res.status(503).json({error: formatGeminiError(err)});
  }
});

app.post('/api/transcribe', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({error: 'GEMINI_API_KEY is not configured.'});
      return;
    }

    const {audioBase64, mimeType, language} = (req.body ?? {}) as {
      audioBase64?: string;
      mimeType?: string;
      language?: string;
    };

    if (!audioBase64) {
      res.status(400).json({error: 'Audio payload is required.'});
      return;
    }

    const cleanMime = (mimeType || 'audio/webm').split(';')[0].trim() || 'audio/webm';
    const transcribeContents = {
      parts: [
        {
          inlineData: {
            mimeType: cleanMime,
            data: audioBase64,
          },
        },
        {
          text: `Listen carefully to the audio. Transcribe ONLY clearly audible human speech into plain text (language hint: ${language || 'auto'}). Do NOT guess, invent, or hallucinate words if the audio is silent, quiet, or static. If no clear human speech is audible, output strictly: [SILENCE]`,
        },
      ],
    };

    const response = await generateWithModelFallback(
      () =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: transcribeContents,
          config: {
            thinkingConfig: {thinkingLevel: ThinkingLevel.LOW},
          },
        }),
      () =>
        ai.models.generateContent({
          model: 'gemini-3.5-flash-lite',
          contents: transcribeContents,
        })
    );

    const rawText = (response.text ?? '').trim();
    const transcript = rawText === '[SILENCE]' ? '' : rawText;
    res.json({transcript});
  } catch (err) {
    console.error('Audio transcribe error:', err);
    res.status(503).json({error: formatGeminiError(err)});
  }
});

const ALLOWED_TTS_VOICES = new Set(['Kore', 'Zephyr', 'Puck', 'Charon', 'Fenrir']);
const ttsCache = new Map<string, string>();

async function synthesizeSpeechWithFallback(cleaned: string, selectedVoice: string): Promise<string> {
  const models: Array<'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts'> = [
    'gemini-3.8-flash-lite-tts',
    'gemini-3.8-flash-tts',
  ];
  let lastErr: unknown;

  for (const model of models) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const response = await ttsAi.models.generateContent({
          model,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: cleaned,
                  speechMetadata: {
                    style:
                      'Warm, natural, crystal-clear human personal assistant voice with fluent pronunciation and steady conversational pacing',
                  },
                },
              ],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {voiceName: selectedVoice},
              },
            },
          },
        });

        const audioBase64 =
          response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
        if (audioBase64) {
          return audioBase64;
        }
      } catch (err) {
        lastErr = err;
        if (!isQuotaOrTransientError(err)) {
          break;
        }
        await new Promise((r) => setTimeout(r, 250 * attempt));
      }
    }
  }

  throw lastErr ?? new Error('No audio returned from speech model.');
}

app.post('/api/tts', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({error: 'GEMINI_API_KEY is not configured.'});
      return;
    }

    const {text, voiceName} = (req.body ?? {}) as {
      text?: string;
      voiceName?: string;
    };

    const cleaned = String(text ?? '')
      .replace(/https?:\/\/\S+/g, '')
      .replace(/[*_`#~]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 900);

    if (!cleaned) {
      res.status(400).json({error: 'Text is required for speech synthesis.'});
      return;
    }

    const selectedVoice =
      voiceName && ALLOWED_TTS_VOICES.has(voiceName) ? voiceName : 'Kore';

    const cacheKey = `${selectedVoice}:${cleaned}`;
    const cached = ttsCache.get(cacheKey);
    if (cached) {
      res.json({
        audioBase64: cached,
        mimeType: 'audio/wav',
        voiceName: selectedVoice,
      });
      return;
    }

    const audioBase64 = await synthesizeSpeechWithFallback(cleaned, selectedVoice);
    if (ttsCache.size >= 40) {
      const oldestKey = ttsCache.keys().next().value;
      if (oldestKey) ttsCache.delete(oldestKey);
    }
    ttsCache.set(cacheKey, audioBase64);

    res.json({
      audioBase64,
      mimeType: 'audio/wav',
      voiceName: selectedVoice,
    });
  } catch (err) {
    console.error('TTS API error:', err);
    res.status(503).json({error: formatGeminiError(err)});
  }
});

// --- Incoming Message Notification Reader & Multilingual Auto-Reply ---

interface StoredIncomingMessage {
  id: string;
  sender: string;
  phone?: string;
  sourceApp: 'WhatsApp' | 'Messenger' | 'SMS' | 'Instagram' | 'Other';
  messageText: string;
  detectedLanguage: string;
  spokenSummaryBn: string;
  replyToSender: string;
  receivedAt: string;
  readOut: boolean;
  replied: boolean;
}

const incomingMessageQueue: StoredIncomingMessage[] = [];

let activeAutoReplyRule: {
  enabled: boolean;
  platform: string;
  replyInstruction: string;
  agentName: string;
} = {
  enabled: true,
  platform: 'All',
  replyInstruction: 'এখন একটু ব্যস্ত আছেন',
  agentName: 'My Personal Agent',
};

function normalizeSourceApp(raw?: string): StoredIncomingMessage['sourceApp'] {
  const lower = String(raw || '').toLowerCase();
  if (lower.includes('whatsapp')) return 'WhatsApp';
  if (lower.includes('messenger') || lower.includes('facebook')) return 'Messenger';
  if (lower.includes('sms') || lower.includes('message')) return 'SMS';
  if (lower.includes('instagram') || lower.includes('insta')) return 'Instagram';
  return 'Other';
}

async function generateMultilingualAutoReply(params: {
  sender: string;
  messageText: string;
  sourceApp: string;
  agentName: string;
  busyMode: boolean;
  busyReason: string;
}) {
  const prompt = `Incoming message notification:
Sender: "${params.sender}"
Platform: ${params.sourceApp}
Message: "${params.messageText}"
Assistant name: "${params.agentName}"
Owner busy status: ${params.busyMode ? 'Busy / Auto-Reply Active' : 'Available soon'}
Owner custom instruction for what to tell senders: "${params.busyReason || 'এখন একটু ব্যস্ত আছেন, একটু পরে মেসেজ দিতে বলো'}"

Tasks:
1. Detect the exact language & script of the incoming "Message" (e.g., Bengali, English, Hindi, Arabic, Urdu, Spanish, Banglish/Roman Bengali, etc.).
2. Write "spokenSummaryBn": a clear, natural Bengali spoken readout telling the owner who sent the message, from which platform, and reading out what the sender wrote (e.g., "${params.sender} ${params.sourceApp}-এ মেসেজ দিয়েছেন: ...").
3. Write "replyToSender": a polite, warm, natural reply WRITTEN STRICTLY IN THE EXACT SAME LANGUAGE & SCRIPT AS THE SENDER'S MESSAGE. It must clearly include:
   - You are ${params.agentName}, the owner's personal assistant.
   - The owner's exact custom message/reason translated naturally into the sender's language: "${params.busyReason || 'the owner is currently busy'}".
   - Politely invite them to message again later, or say that if they need to ask anything urgent they can tell you (the assistant) and you will pass it to the owner.`;

  const schemaConfig = {
    systemInstruction:
      'You are a multilingual personal assistant handling incoming message notifications. Always match the sender exact language and script in replyToSender, and keep spokenSummaryBn in clear Bengali for the owner.',
    responseMimeType: 'application/json' as const,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        detectedLanguage: {type: Type.STRING},
        spokenSummaryBn: {type: Type.STRING},
        replyToSender: {type: Type.STRING},
      },
      required: ['detectedLanguage', 'spokenSummaryBn', 'replyToSender'],
    },
  };

  const response = await generateWithModelFallback(
    () =>
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          ...schemaConfig,
          thinkingConfig: {thinkingLevel: ThinkingLevel.LOW},
        },
      }),
    () =>
      ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents: prompt,
        config: schemaConfig,
      })
  );

  return JSON.parse((response.text ?? '{}').trim()) as {
    detectedLanguage: string;
    spokenSummaryBn: string;
    replyToSender: string;
  };
}

app.post('/api/messages/auto-reply', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({error: 'GEMINI_API_KEY is not configured.'});
      return;
    }

    const {sender, messageText, sourceApp, agentName, busyMode, busyReason} = (req.body ?? {}) as {
      sender?: string;
      messageText?: string;
      sourceApp?: string;
      agentName?: string;
      busyMode?: boolean;
      busyReason?: string;
    };

    const cleanText = String(messageText ?? '').trim();
    if (!cleanText) {
      res.status(400).json({error: 'Incoming message text is required.'});
      return;
    }

    const result = await generateMultilingualAutoReply({
      sender: String(sender || 'Unknown Contact').trim(),
      messageText: cleanText,
      sourceApp: normalizeSourceApp(sourceApp),
      agentName: String(agentName || 'My Personal Agent').trim(),
      busyMode: busyMode !== false,
      busyReason: String(busyReason || '').trim(),
    });

    res.json(result);
  } catch (err) {
    console.error('Message auto-reply error:', err);
    res.status(503).json({error: formatGeminiError(err)});
  }
});

app.post('/api/messages/incoming', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({error: 'GEMINI_API_KEY is not configured.'});
      return;
    }

    const body = (req.body ?? {}) as {
      sender?: string;
      title?: string;
      text?: string;
      messageText?: string;
      app?: string;
      sourceApp?: string;
      phone?: string;
      time?: string;
      agentName?: string;
      busyMode?: boolean;
      busyReason?: string;
    };

    const cleanText = String(body.text ?? body.messageText ?? '').trim();
    if (!cleanText) {
      res.status(400).json({error: 'Notification text is required.'});
      return;
    }

    const sender = String(body.sender ?? body.title ?? 'New Sender').trim() || 'New Sender';
    const sourceApp = normalizeSourceApp(body.sourceApp ?? body.app);
    const agentName = String(body.agentName || activeAutoReplyRule.agentName || 'My Personal Agent').trim();
    const busyMode = body.busyMode !== undefined ? body.busyMode !== false : activeAutoReplyRule.enabled;
    const busyReason = String(body.busyReason ?? activeAutoReplyRule.replyInstruction ?? '').trim();

    const generated = await generateMultilingualAutoReply({
      sender,
      messageText: cleanText,
      sourceApp,
      agentName,
      busyMode,
      busyReason,
    });

    const item: StoredIncomingMessage = {
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      sender,
      phone: body.phone ? String(body.phone).trim() : undefined,
      sourceApp,
      messageText: cleanText,
      detectedLanguage: generated.detectedLanguage || 'Auto',
      spokenSummaryBn: generated.spokenSummaryBn,
      replyToSender: generated.replyToSender,
      receivedAt: body.time ? String(body.time).trim() : new Date().toISOString(),
      readOut: false,
      replied: false,
    };

    incomingMessageQueue.unshift(item);
    if (incomingMessageQueue.length > 50) {
      incomingMessageQueue.length = 50;
    }

    res.json({
      ok: true,
      ...item,
    });
  } catch (err) {
    console.error('Incoming message webhook error:', err);
    res.status(503).json({error: formatGeminiError(err)});
  }
});

app.get('/api/messages/incoming', (_req, res) => {
  res.json({items: incomingMessageQueue});
});

app.post('/api/messages/mark-read', (req, res) => {
  const {id, readOut, replied} = (req.body ?? {}) as {
    id?: string;
    readOut?: boolean;
    replied?: boolean;
  };
  if (id) {
    const found = incomingMessageQueue.find((m) => m.id === id);
    if (found) {
      if (typeof readOut === 'boolean') found.readOut = readOut;
      if (typeof replied === 'boolean') found.replied = replied;
    }
  }
  res.json({ok: true});
});

app.post('/api/messages/rule', (req, res) => {
  const {enabled, platform, replyInstruction, agentName} = (req.body ?? {}) as {
    enabled?: boolean;
    platform?: string;
    replyInstruction?: string;
    agentName?: string;
  };
  activeAutoReplyRule = {
    enabled: enabled !== undefined ? Boolean(enabled) : activeAutoReplyRule.enabled,
    platform: String(platform || activeAutoReplyRule.platform || 'All'),
    replyInstruction: String(replyInstruction ?? activeAutoReplyRule.replyInstruction).trim(),
    agentName: String(agentName || activeAutoReplyRule.agentName).trim(),
  };
  res.json({ok: true, rule: activeAutoReplyRule});
});

// --- YouTube OAuth 2.0 & Direct Upload API ---

app.get('/api/auth/url', (_req, res) => {
  const clientId = process.env['YOUTUBE_CLIENT_ID']?.trim();
  const clientSecret = process.env['YOUTUBE_CLIENT_SECRET']?.trim();
  const redirectUri = getRedirectUri('/auth/callback');

  if (!clientId || !clientSecret) {
    res.status(500).json({
      error: 'YOUTUBE_CLIENT_ID and YOUTUBE_CLIENT_SECRET must be set in Settings > Secrets.',
      redirectUri,
    });
    return;
  }

  const {state, nonce} = createOAuthState();
  res.cookie(STATE_COOKIE_NAME, nonce, {
    ...STATE_COOKIE_BASE,
    maxAge: 10 * 60 * 1000,
  });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: YOUTUBE_SCOPES,
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    state,
  });

  res.json({
    url: `${YOUTUBE_AUTHORIZE_URL}?${params.toString()}`,
    redirectUri,
  });
});

app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

  res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_BASE);

  if (error || !code || !consumeOAuthState(state, stateNonce)) {
    res
      .status(400)
      .type('html')
      .send(renderOAuthCallbackHtml(false, error || 'Invalid or expired OAuth state'));
    return;
  }

  try {
    const clientId = process.env['YOUTUBE_CLIENT_ID']?.trim() || '';
    const clientSecret = process.env['YOUTUBE_CLIENT_SECRET']?.trim() || '';
    const redirectUri = getRedirectUri('/auth/callback');

    const tokenResp = await fetch(YOUTUBE_TOKEN_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: redirectUri,
      }),
    });

    const tokenData = (await tokenResp.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      error?: string;
      error_description?: string;
    };

    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || tokenData.error || 'Token exchange failed');
    }

    let channelId: string | undefined;
    let channelTitle: string | undefined;
    try {
      const chResp = await fetch(
        'https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true',
        {
          headers: {Authorization: `Bearer ${tokenData.access_token}`},
        }
      );
      if (chResp.ok) {
        const chData = (await chResp.json()) as {
          items?: Array<{id?: string; snippet?: {title?: string}}>;
        };
        const first = chData.items?.[0];
        channelId = first?.id;
        channelTitle = first?.snippet?.title;
      }
    } catch {
      // Non-fatal if channel snippet query fails (youtube.upload scope still active)
    }

    const sessionId = crypto.randomBytes(32).toString('hex');
    saveYouTubeSession(sessionId, {
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token,
      tokenExpiresAtMs: Date.now() + (tokenData.expires_in ?? 3600) * 1000,
      channelId,
      channelTitle,
    });

    res.cookie(SESSION_COOKIE_NAME, sessionId, {
      ...BASE_COOKIE_OPTIONS,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    res.type('html').send(renderOAuthCallbackHtml(true));
  } catch (err) {
    console.error('YouTube OAuth callback error:', err);
    res
      .status(500)
      .type('html')
      .send(
        renderOAuthCallbackHtml(
          false,
          err instanceof Error ? err.message : 'Token exchange failed'
        )
      );
  }
});

app.get('/api/auth/status', (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getYouTubeSession(sid);
  const configured = Boolean(
    process.env['YOUTUBE_CLIENT_ID']?.trim() && process.env['YOUTUBE_CLIENT_SECRET']?.trim()
  );

  res.json({
    configured,
    connected: Boolean(session),
    channelId: session?.channelId ?? null,
    channelTitle: session?.channelTitle ?? null,
    redirectUri: getRedirectUri('/auth/callback'),
  });
});

app.post('/api/auth/logout', (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({error: 'Forbidden origin'});
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  deleteYouTubeSession(sid);
  res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
  res.json({ok: true});
});

app.post(
  '/api/youtube/upload',
  express.raw({
    type: ['video/*', 'application/octet-stream'],
    limit: '150mb',
  }),
  async (req, res) => {
    try {
      if (!isAllowedRequestOrigin(req.headers.origin)) {
        res.status(403).json({error: 'Forbidden origin'});
        return;
      }

      const clientId = process.env['YOUTUBE_CLIENT_ID']?.trim() || '';
      const clientSecret = process.env['YOUTUBE_CLIENT_SECRET']?.trim() || '';
      if (!clientId || !clientSecret) {
        res.status(500).json({error: 'YouTube OAuth credentials are not configured.'});
        return;
      }

      const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
      const accessToken = await getValidYouTubeAccessToken(sid, clientId, clientSecret);
      if (!accessToken) {
        res.status(401).json({error: 'Please connect your YouTube channel first.'});
        return;
      }

      const videoBuffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (videoBuffer.length === 0) {
        res.status(400).json({error: 'Video file binary payload is empty.'});
        return;
      }

      const metaHeader = req.headers['x-upload-meta'];
      let meta: {
        title?: string;
        description?: string;
        tags?: string[];
        scheduledTimeLocal?: string;
        privacyStatus?: string;
        isShorts?: boolean;
      } = {};

      if (typeof metaHeader === 'string' && metaHeader.trim()) {
        try {
          meta = JSON.parse(decodeURIComponent(metaHeader)) as typeof meta;
        } catch {
          res.status(400).json({error: 'Invalid upload metadata header.'});
          return;
        }
      }

      const rawTitle = (meta.title || 'My Personal Agent Video').trim();
      const title = (meta.isShorts && !rawTitle.toLowerCase().includes('#shorts')
        ? `${rawTitle} #Shorts`
        : rawTitle
      ).slice(0, 100);

      let description = (meta.description || 'Uploaded via My Personal Agent').trim();
      if (meta.isShorts && !description.toLowerCase().includes('#shorts')) {
        description = `${description}\n\n#Shorts`.trim();
      }

      const tags = Array.isArray(meta.tags)
        ? meta.tags.map((t) => String(t).replace(/^#/, '').trim()).filter(Boolean).slice(0, 15)
        : [];
      if (meta.isShorts && !tags.some((t) => t.toLowerCase() === 'shorts')) {
        tags.unshift('Shorts');
      }

      let privacyStatus: 'private' | 'unlisted' | 'public' =
        meta.privacyStatus === 'public' || meta.privacyStatus === 'unlisted'
          ? meta.privacyStatus
          : 'private';

      let publishAt: string | undefined;
      if (meta.scheduledTimeLocal) {
        const parsedMs = Date.parse(meta.scheduledTimeLocal);
        if (!Number.isNaN(parsedMs) && parsedMs > Date.now() + 60_000) {
          // YouTube Data API requires privacyStatus='private' when scheduling publishAt
          privacyStatus = 'private';
          publishAt = new Date(parsedMs).toISOString();
        }
      }

      const contentType =
        (typeof req.headers['content-type'] === 'string' &&
          req.headers['content-type'].split(';')[0].trim()) ||
        'video/webm';

      const initBody = {
        snippet: {
          title,
          description: description.slice(0, 5000),
          tags,
          categoryId: '22',
        },
        status: {
          privacyStatus,
          ...(publishAt ? {publishAt} : {}),
          selfDeclaredMadeForKids: false,
        },
      };

      const initResp = await fetch(
        'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json; charset=UTF-8',
            'X-Upload-Content-Length': String(videoBuffer.length),
            'X-Upload-Content-Type': contentType,
          },
          body: JSON.stringify(initBody),
        }
      );

      if (!initResp.ok) {
        const errText = await initResp.text();
        res.status(initResp.status === 401 ? 401 : 400).json({
          error: `YouTube rejected upload initialization: ${errText}`,
        });
        return;
      }

      const uploadUrl = initResp.headers.get('location');
      if (!uploadUrl) {
        res.status(500).json({error: 'YouTube did not return an upload session URL.'});
        return;
      }

      const putResp = await fetch(uploadUrl, {
        method: 'PUT',
        headers: {
          'Content-Length': String(videoBuffer.length),
          'Content-Type': contentType,
        },
        body: new Uint8Array(videoBuffer),
      });

      const uploadedJson = (await putResp.json().catch(() => ({}))) as {
        id?: string;
        error?: {message?: string};
      };

      if (!putResp.ok || !uploadedJson.id) {
        res.status(400).json({
          error:
            uploadedJson.error?.message ||
            `YouTube video upload failed with HTTP ${putResp.status}`,
        });
        return;
      }

      res.json({
        ok: true,
        videoId: uploadedJson.id,
        watchUrl: `https://www.youtube.com/watch?v=${uploadedJson.id}`,
        studioUrl: `https://studio.youtube.com/video/${uploadedJson.id}/edit`,
        privacyStatus,
        publishAt: publishAt ?? null,
      });
    } catch (err) {
      console.error('YouTube upload error:', err);
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unexpected YouTube upload error.',
      });
    }
  }
);

app.use('/api', (_req, res) => {
  res.status(404).json({error: 'API endpoint not found.'});
});

app.use(
  (
    err: unknown,
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/auth')) {
      const status =
        typeof (err as {status?: number})?.status === 'number'
          ? (err as {status: number}).status
          : 400;
      const message =
        err instanceof Error ? err.message : 'Invalid request payload.';
      res.status(status).json({error: message});
      return;
    }
    next(err);
  }
);

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const httpServer = http.createServer(app);

  if (!isProd) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: {server: httpServer},
        hmr: process.env.DISABLE_HMR === 'true' ? false : {server: httpServer},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`My Personal Agent server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
