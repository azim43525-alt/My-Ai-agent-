import {SupportedLanguage} from '../types/agent';

export type AssistantVoiceName = 'Kore' | 'Zephyr' | 'Puck' | 'Charon' | 'Fenrir';

let activeAudioCtx: AudioContext | null = null;
let alarmIntervalId: number | null = null;
let activeTtsAbort: AbortController | null = null;
let activeTtsSource: AudioBufferSourceNode | null = null;
let activeTtsAudioEl: HTMLAudioElement | null = null;
let activeTtsObjectUrl: string | null = null;
let activeTtsResolve: (() => void) | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!activeAudioCtx || activeAudioCtx.state === 'closed') {
    activeAudioCtx = new AudioCtx();
  }
  if (activeAudioCtx.state === 'suspended') {
    activeAudioCtx.resume().catch(() => {});
  }
  return activeAudioCtx;
}

export function unlockAudioContext() {
  getAudioContext();
}

export function playWakeChime() {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  const notes = [523.25, 659.25, 783.99];
  notes.forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now + i * 0.08);
    gain.gain.setValueAtTime(0.001, now + i * 0.08);
    gain.gain.exponentialRampToValueAtTime(0.14, now + i * 0.08 + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.24);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + i * 0.08);
    osc.stop(now + i * 0.08 + 0.25);
  });
}

export function playAlarmTone() {
  stopAlarmTone();
  const ringOnce = () => {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const freqs = [880, 1046.5, 880, 1046.5];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + idx * 0.16);
      gain.gain.setValueAtTime(0.001, now + idx * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.22, now + idx * 0.16 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.16 + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.16);
      osc.stop(now + idx * 0.16 + 0.15);
    });
  };
  ringOnce();
  alarmIntervalId = window.setInterval(ringOnce, 1400);
}

export function stopAlarmTone() {
  if (alarmIntervalId !== null) {
    window.clearInterval(alarmIntervalId);
    alarmIntervalId = null;
  }
}

export function detectReplyLanguage(text: string, fallback: SupportedLanguage): string {
  if (/[\u0980-\u09FF]/.test(text)) return 'bn-BD';
  if (/[\u0900-\u097F]/.test(text)) return 'hi-IN';
  if (/[\u0600-\u06FF]/.test(text)) return 'ar-SA';
  return fallback || 'en-US';
}

function speakWithBrowserFallback(
  text: string,
  fallbackLang: SupportedLanguage = 'bn-BD'
): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      resolve();
      return;
    }
    let settled = false;
    const finish = () => {
      if (!settled) {
        settled = true;
        if (activeTtsResolve === finish) activeTtsResolve = null;
        resolve();
      }
    };
    activeTtsResolve = finish;
    try {
      window.speechSynthesis.cancel();
      const cleaned = text.replace(/[*_`#]/g, '').trim();
      if (!cleaned) {
        finish();
        return;
      }
      const utterance = new SpeechSynthesisUtterance(cleaned);
      const targetLang = detectReplyLanguage(cleaned, fallbackLang);
      utterance.lang = targetLang;
      const voices = window.speechSynthesis.getVoices();
      const prefix = targetLang.split('-')[0];
      const langVoices = voices.filter((v) => v.lang.toLowerCase().startsWith(prefix));
      const matched =
        langVoices.find((v) => /natural|google|neural|online/i.test(v.name)) ||
        voices.find((v) => v.lang.toLowerCase() === targetLang.toLowerCase()) ||
        langVoices[0];
      if (matched) utterance.voice = matched;
      utterance.rate = 0.98;
      utterance.pitch = 1.0;
      utterance.onend = finish;
      utterance.onerror = finish;
      window.setTimeout(finish, Math.max(4000, cleaned.length * 140));
      window.speechSynthesis.speak(utterance);
    } catch {
      finish();
    }
  });
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function stopSpeaking() {
  if (activeTtsAbort) {
    activeTtsAbort.abort();
    activeTtsAbort = null;
  }
  if (activeTtsSource) {
    try {
      activeTtsSource.stop();
      activeTtsSource.disconnect();
    } catch {
      // ignore already stopped
    }
    activeTtsSource = null;
  }
  if (activeTtsAudioEl) {
    try {
      activeTtsAudioEl.pause();
      activeTtsAudioEl.src = '';
    } catch {
      // ignore
    }
    activeTtsAudioEl = null;
  }
  if (activeTtsObjectUrl) {
    URL.revokeObjectURL(activeTtsObjectUrl);
    activeTtsObjectUrl = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
  if (activeTtsResolve) {
    const fn = activeTtsResolve;
    activeTtsResolve = null;
    fn();
  }
}

export async function speakText(
  text: string,
  fallbackLang: SupportedLanguage = 'bn-BD',
  voiceName: AssistantVoiceName = 'Kore'
) {
  stopSpeaking();
  const cleaned = text
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[*_`#~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return;

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    await speakWithBrowserFallback(cleaned, fallbackLang);
    return;
  }

  const controller = new AbortController();
  activeTtsAbort = controller;

  try {
    let data: {audioBase64?: string; mimeType?: string; error?: string} = {};
    for (let attempt = 1; attempt <= 2; attempt++) {
      const resp = await fetch('/api/tts', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({text: cleaned, voiceName}),
        signal: controller.signal,
      });
      data = await safeReadJsonResponse<{audioBase64?: string; mimeType?: string; error?: string}>(resp);
      if (resp.ok && data.audioBase64) break;
      if (attempt === 1 && !controller.signal.aborted) {
        await new Promise((r) => setTimeout(r, 250));
        continue;
      }
      throw new Error(data.error || 'TTS unavailable');
    }
    if (controller.signal.aborted) return;
    if (!data.audioBase64) {
      throw new Error('Empty TTS audio');
    }

    const bytes = base64ToUint8Array(data.audioBase64);
    const ctx = getAudioContext();

    if (ctx) {
      try {
        if (ctx.state === 'suspended') {
          await ctx.resume();
        }
        const copyBuf = new Uint8Array(bytes).buffer;
        const audioBuffer = await ctx.decodeAudioData(copyBuf);
        if (controller.signal.aborted) return;
        await new Promise<void>((resolve) => {
          let settled = false;
          const finish = () => {
            if (!settled) {
              settled = true;
              if (activeTtsResolve === finish) activeTtsResolve = null;
              resolve();
            }
          };
          activeTtsResolve = finish;
          const source = ctx.createBufferSource();
          source.buffer = audioBuffer;
          source.connect(ctx.destination);
          source.onended = () => {
            if (activeTtsSource === source) {
              activeTtsSource = null;
            }
            finish();
          };
          activeTtsSource = source;
          source.start(0);
        });
        return;
      } catch {
        // Fall through to HTMLAudioElement playback
      }
    }

    const blob = new Blob([new Uint8Array(bytes)], {type: data.mimeType || 'audio/wav'});
    const url = URL.createObjectURL(blob);
    activeTtsObjectUrl = url;
    const audio = new Audio(url);
    activeTtsAudioEl = audio;
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const finish = () => {
        if (!settled) {
          settled = true;
          if (activeTtsObjectUrl === url) {
            URL.revokeObjectURL(url);
            activeTtsObjectUrl = null;
          }
          if (activeTtsAudioEl === audio) {
            activeTtsAudioEl = null;
          }
          if (activeTtsResolve === finish) activeTtsResolve = null;
          resolve();
        }
      };
      activeTtsResolve = finish;
      audio.onended = finish;
      audio.onerror = () => {
        finish();
      };
      audio.play().catch((err) => {
        if (activeTtsResolve === finish) activeTtsResolve = null;
        reject(err);
      });
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return;
    await speakWithBrowserFallback(cleaned, fallbackLang);
  } finally {
    if (activeTtsAbort === controller) {
      activeTtsAbort = null;
    }
  }
}

export async function captureScreenFrame(): Promise<{base64: string; mimeType: string; dataUrl: string}> {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
    throw new Error('Screen capture is not supported on this browser.');
  }
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: {frameRate: 5},
    audio: false,
  });
  try {
    const video = document.createElement('video');
    video.srcObject = stream;
    video.muted = true;
    await video.play();
    await new Promise((r) => setTimeout(r, 250));
    const width = Math.min(video.videoWidth || 1280, 1280);
    const height = Math.round(((video.videoHeight || 720) / (video.videoWidth || 1280)) * width);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Unable to render captured screen frame.');
    ctx.drawImage(video, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    const base64 = dataUrl.split(',')[1] || '';
    return {base64, mimeType: 'image/jpeg', dataUrl};
  } finally {
    stream.getTracks().forEach((t) => t.stop());
  }
}

export interface LocalIntentResult {
  handled: boolean;
  replyText: string;
  toolCalls: Array<{name: string; args: Record<string, unknown>}>;
}

export function tryLocalOnDeviceIntent(rawText: string, agentName: string): LocalIntentResult | null {
  const lower = rawText.trim().toLowerCase();
  if (!lower) return null;

  // Quick offline/instant wake & sleep screen commands
  if (
    lower === 'sleep screen' ||
    lower === 'turn off screen' ||
    lower === 'screen off' ||
    lower.includes('স্ক্রিন অফ') ||
    lower.includes('স্ক্রিন বন্ধ')
  ) {
    return {
      handled: true,
      replyText: lower.includes('স্ক্রিন')
        ? `স্ক্রিন স্ট্যান্ডবাই মোডে নিচ্ছি। আবার আমাকে "${agentName}" বলে ডাকলেই স্ক্রিন অন হয়ে যাবে।`
        : `Entering Screen-Off Standby. Call "${agentName}" anytime to wake me up.`,
      toolCalls: [{name: 'control_device', args: {action: 'sleep_screen'}}],
    };
  }

  if (
    lower === 'wake screen' ||
    lower === 'turn on screen' ||
    lower === 'screen on' ||
    lower.includes('স্ক্রিন অন')
  ) {
    return {
      handled: true,
      replyText: lower.includes('স্ক্রিন')
        ? `স্ক্রিন অন করেছি! বলুন আমি আপনাকে কীভাবে সাহায্য করতে পারি?`
        : `Screen is awake and ready. How can I help you?`,
      toolCalls: [{name: 'control_device', args: {action: 'wake_screen'}}],
    };
  }

  // Exact offline time check
  if (
    lower === 'time' ||
    lower === 'what time is it' ||
    lower === 'কয়টা বাজে' ||
    lower === 'এখন কয়টা বাজে'
  ) {
    const now = new Date();
    const formatted = now.toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'});
    const isBn = /[\u0980-\u09FF]/.test(rawText);
    return {
      handled: true,
      replyText: isBn ? `এখন সময় ${formatted}।` : `The current time is ${formatted}.`,
      toolCalls: [],
    };
  }

  return null;
}

export async function safeReadJsonResponse<T = Record<string, unknown>>(res: Response): Promise<T> {
  const rawText = await res.text();
  if (!rawText || !rawText.trim()) {
    return {} as T;
  }
  try {
    return JSON.parse(rawText) as T;
  } catch {
    throw new Error('সার্ভারের সাথে সংযোগে সাময়িক সমস্যা হয়েছে, অনুগ্রহ করে আবার চেষ্টা করুন।');
  }
}

export function formatLocalDateTimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
