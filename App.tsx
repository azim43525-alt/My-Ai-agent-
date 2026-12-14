/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  Bell,
  BellRing,
  CalendarClock,
  Film,
  MessageSquareText,
  Mic,
  Moon,
  Shield,
  WifiOff,
} from 'lucide-react';
import {AgentWorkspace} from './components/AgentWorkspace';
import {AlarmsPanel} from './components/AlarmsPanel';
import {MessagesPanel} from './components/MessagesPanel';
import {PermissionsPanel} from './components/PermissionsPanel';
import {SchedulerPanel} from './components/SchedulerPanel';
import {ScreenOffStandby} from './components/ScreenOffStandby';
import {ShortsStudio} from './components/ShortsStudio';
import {useOnlineStatus, usePWAInstall} from './hooks/usePWAInstall';
import {useYouTubeAuth} from './hooks/useYouTubeAuth';
import {
  AgentTab,
  AlarmItem,
  ChatMessage,
  DeviceControlState,
  IncomingMessageItem,
  PermissionStatusMap,
  ScheduledPost,
  ShortsDraft,
  SupportedLanguage,
} from './types/agent';
import {
  type AssistantVoiceName,
  captureScreenFrame,
  formatLocalDateTimeInput,
  playAlarmTone,
  playWakeChime,
  safeReadJsonResponse,
  speakText,
  stopAlarmTone,
  stopSpeaking,
  tryLocalOnDeviceIntent,
  unlockAudioContext,
} from './utils/audioAndDevice';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionInstanceLike extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: Event) => void) | null;
  onend: (() => void) | null;
}

function loadJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

const DEFAULT_SHORTS_DRAFT: ShortsDraft = {
  videoTitle: 'Daily AI Productivity Tip',
  hookText: 'এই ১টি ট্রিকস আপনার প্রতিদিন ১ ঘণ্টা বাঁচাবে!',
  captionOverlay: 'শেষ পর্যন্ত দেখুন — এখনই ট্রাই করুন',
  description: 'Created in My Personal Agent Shorts Studio.',
  hashtags: ['#Shorts', '#Productivity', '#AI'],
  targetPlatform: 'YouTube Shorts',
  trimStartSec: 0,
  trimEndSec: 15,
  colorPreset: 'contrast',
  zoomFill: true,
};

export default function App() {
  const [agentName, setAgentName] = useState<string>(() =>
    loadJSON('mpa_agent_name', 'My Personal Agent')
  );
  const [activeTab, setActiveTab] = useState<AgentTab>('agent');
  const [darkMode, setDarkMode] = useState<boolean>(() =>
    loadJSON('mpa_dark_mode', false)
  );
  const [language, setLanguage] = useState<SupportedLanguage>(() =>
    loadJSON('mpa_language', 'bn-BD')
  );
  const [voiceReplyEnabled, setVoiceReplyEnabled] = useState<boolean>(() =>
    loadJSON('mpa_voice_reply', true)
  );
  const [voicePersona, setVoicePersona] = useState<AssistantVoiceName>(() =>
    loadJSON('mpa_voice_persona', 'Kore')
  );
  const [continuousVoice, setContinuousVoice] = useState<boolean>(() =>
    loadJSON('mpa_continuous_voice', true)
  );
  const [isListening, setIsListening] = useState<boolean>(false);
  const [isTranscribing, setIsTranscribing] = useState<boolean>(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [liveTranscript, setLiveTranscript] = useState<string>('');
  const [isSending, setIsSending] = useState<boolean>(false);
  const [inputValue, setInputValue] = useState<string>('');
  const [screenPreview, setScreenPreview] = useState<{
    base64: string;
    mimeType: string;
    dataUrl: string;
  } | null>(null);

  const [alarms, setAlarms] = useState<AlarmItem[]>(() =>
    loadJSON('mpa_alarms', [
      {
        id: 'alarm-default-1',
        time24h: '06:30',
        label: 'সকালের ঘুম ভাঙার অ্যালার্ম',
        enabled: true,
        repeatDaily: true,
      },
    ])
  );

  const [ringingAlarm, setRingingAlarm] = useState<AlarmItem | null>(null);

  const [scheduledPosts, setScheduledPosts] = useState<ScheduledPost[]>(() =>
    loadJSON('mpa_scheduled_posts', [])
  );

  const [busyMode, setBusyMode] = useState<boolean>(() =>
    loadJSON('mpa_busy_mode', true)
  );
  const [busyReason, setBusyReason] = useState<string>(() =>
    loadJSON('mpa_busy_reason', 'এখন একটু ব্যস্ত আছেন')
  );
  const [messageInbox, setMessageInbox] = useState<IncomingMessageItem[]>(() =>
    loadJSON('mpa_message_inbox', [])
  );
  const [isProcessingMessage, setIsProcessingMessage] = useState<boolean>(false);
  const [messageError, setMessageError] = useState<string | null>(null);

  const [shortsDraft, setShortsDraft] = useState<ShortsDraft>(() =>
    loadJSON('mpa_shorts_draft', DEFAULT_SHORTS_DRAFT)
  );

  const [deviceState, setDeviceState] = useState<DeviceControlState>({
    screenStandby: false,
    wakeLockActive: false,
    wifi: true,
    bluetooth: false,
    dnd: false,
    torch: false,
  });

  const [permissions, setPermissions] = useState<PermissionStatusMap>({
    microphone: 'prompt',
    notifications:
      typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
    screenVision:
      typeof navigator !== 'undefined' &&
      !!navigator.mediaDevices?.getDisplayMedia
        ? 'ready'
        : 'unsupported',
    wakeLock:
      typeof navigator !== 'undefined' && 'wakeLock' in navigator
        ? 'ready'
        : 'unsupported',
  });

  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    loadJSON('mpa_messages', [
      {
        id: 'welcome-1',
        role: 'model',
        text: 'স্বাগতম! আমি আপনার My Personal Agent। বাংলা বা যেকোনো ভাষায় বলুন—আমি অ্যালার্ম সেট করতে পারি, আপনার স্ক্রিন দেখে সাহায্য করতে পারি, Shorts এডিট করতে পারি এবং YouTube ও Facebook আপলোড শিডিউল করতে পারি।',
        timestamp: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        }),
      },
    ])
  );

  const isOnline = useOnlineStatus();
  const pwa = usePWAInstall();
  const youtubeAuth = useYouTubeAuth();

  const videoFilesRef = useRef<Map<string, Blob>>(new Map());
  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const silenceRafRef = useRef<number | null>(null);
  const silenceAudioCtxRef = useRef<AudioContext | null>(null);
  const maxRecordTimerRef = useRef<number | null>(null);
  const wakeLockSentinelRef = useRef<{release: () => Promise<void>} | null>(null);
  const standbyRef = useRef(deviceState.screenStandby);
  const continuousRef = useRef(continuousVoice);
  const agentNameRef = useRef(agentName);
  const speechFatalErrorRef = useRef(false);
  const cancelRecordingDiscardRef = useRef(false);
  const recorderHeardSpeechRef = useRef(true);
  const speechBufferRef = useRef<string>('');
  const speechInterimRef = useRef<string>('');
  const speechFlushTimerRef = useRef<number | null>(null);
  const userPausedVoiceRef = useRef<boolean>(false);
  const lastInputWasVoiceRef = useRef<boolean>(false);
  const autoResumedCaptureRef = useRef<boolean>(false);
  const autoStartedOnMountRef = useRef<boolean>(false);
  const activeTabRef = useRef<AgentTab>(activeTab);
  const startListeningRef = useRef<(() => Promise<void>) | null>(null);

  const safeSaveJSON = useCallback((key: string, val: unknown) => {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch {
      // Ignore storage quota / restricted iframe errors
    }
  }, []);

  useEffect(() => {
    standbyRef.current = deviceState.screenStandby;
  }, [deviceState.screenStandby]);

  useEffect(() => {
    continuousRef.current = continuousVoice;
    safeSaveJSON('mpa_continuous_voice', continuousVoice);
  }, [continuousVoice, safeSaveJSON]);

  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  useEffect(() => {
    agentNameRef.current = agentName;
  }, [agentName]);

  // Persist user data locally
  useEffect(() => {
    safeSaveJSON('mpa_agent_name', agentName);
  }, [agentName, safeSaveJSON]);
  useEffect(() => {
    safeSaveJSON('mpa_dark_mode', darkMode);
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode, safeSaveJSON]);
  useEffect(() => {
    safeSaveJSON('mpa_language', language);
  }, [language, safeSaveJSON]);
  useEffect(() => {
    safeSaveJSON('mpa_voice_reply', voiceReplyEnabled);
  }, [voiceReplyEnabled, safeSaveJSON]);
  useEffect(() => {
    safeSaveJSON('mpa_voice_persona', voicePersona);
  }, [voicePersona, safeSaveJSON]);
  useEffect(() => {
    safeSaveJSON('mpa_alarms', alarms);
  }, [alarms, safeSaveJSON]);
  useEffect(() => {
    safeSaveJSON('mpa_scheduled_posts', scheduledPosts);
  }, [scheduledPosts, safeSaveJSON]);
  useEffect(() => {
    safeSaveJSON('mpa_busy_mode', busyMode);
  }, [busyMode, safeSaveJSON]);
  useEffect(() => {
    safeSaveJSON('mpa_busy_reason', busyReason);
  }, [busyReason, safeSaveJSON]);
  useEffect(() => {
    if (!isOnline) return;
    void fetch('/api/messages/rule', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        enabled: busyMode,
        replyInstruction: busyReason,
        agentName,
      }),
    }).catch(() => {});
  }, [agentName, busyMode, busyReason, isOnline]);
  useEffect(() => {
    safeSaveJSON('mpa_message_inbox', messageInbox.slice(0, 30));
  }, [messageInbox, safeSaveJSON]);
  useEffect(() => {
    safeSaveJSON('mpa_shorts_draft', shortsDraft);
  }, [shortsDraft, safeSaveJSON]);
  useEffect(() => {
    safeSaveJSON('mpa_messages', messages.slice(-30));
  }, [messages, safeSaveJSON]);

  // Check microphone permission status on mount
  useEffect(() => {
    if (navigator.permissions?.query) {
      navigator.permissions
        .query({name: 'microphone' as PermissionName})
        .then((status) => {
          setPermissions((prev) => ({
            ...prev,
            microphone: status.state,
          }));
          status.onchange = () => {
            setPermissions((prev) => ({
              ...prev,
              microphone: status.state,
            }));
          };
        })
        .catch(() => {});
    }
  }, []);

  const triggerAlarmNow = useCallback(
    (alarm: AlarmItem) => {
      setRingingAlarm(alarm);
      setDeviceState((prev) => ({...prev, screenStandby: false}));
      playAlarmTone();

      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        const title = `${agentNameRef.current} · Alarm`;
        const body = `${alarm.time24h} — ${alarm.label}`;
        if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
          navigator.serviceWorker.ready
            .then((reg) => reg.showNotification(title, {body}))
            .catch(() => {});
        } else {
          try {
            new Notification(title, {body});
          } catch {
            // Ignore environments disallowing Notification constructor
          }
        }
      }

      if (voiceReplyEnabled) {
        const isBn = /[\u0980-\u09FF]/.test(alarm.label);
        const greeting = isBn
          ? `সুপ্রভাত! এখন ${alarm.time24h} বাজে। ${alarm.label}।`
          : `Good morning! It is ${alarm.time24h}. ${alarm.label}.`;
        window.setTimeout(() => void speakText(greeting, language, voicePersona), 1500);
      }
    },
    [language, voicePersona, voiceReplyEnabled]
  );

  // 1-second background watcher for Alarms and Due Scheduled Uploads
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = new Date();
      const pad = (n: number) => String(n).padStart(2, '0');
      const hhmm = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
      const todayKey = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

      setAlarms((prev) => {
        let changed = false;
        const next = prev.map((a) => {
          if (a.enabled && a.time24h === hhmm && a.lastTriggeredDate !== todayKey) {
            changed = true;
            window.setTimeout(() => triggerAlarmNow(a), 0);
            return {
              ...a,
              lastTriggeredDate: todayKey,
              enabled: a.repeatDaily ? true : false,
            };
          }
          return a;
        });
        return changed ? next : prev;
      });

      const nowIsoMs = now.getTime();
      setScheduledPosts((prev) => {
        let changed = false;
        const next = prev.map((p) => {
          if (p.status === 'scheduled') {
            const targetMs = new Date(p.scheduledTimeLocal).getTime();
            if (!Number.isNaN(targetMs) && targetMs <= nowIsoMs) {
              changed = true;
              if (
                typeof Notification !== 'undefined' &&
                Notification.permission === 'granted'
              ) {
                const title = `${p.platform} Upload Ready`;
                const body = `"${p.title}" is scheduled for now.`;
                if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
                  navigator.serviceWorker.ready
                    .then((reg) => reg.showNotification(title, {body}))
                    .catch(() => {});
                } else {
                  try {
                    new Notification(title, {body});
                  } catch {
                    // ignore
                  }
                }
              }
              return {...p, status: 'due' as const};
            }
          }
          return p;
        });
        return changed ? next : prev;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [triggerAlarmNow]);

  // Poll incoming Android/Webhook message notifications and read them aloud
  useEffect(() => {
    if (!isOnline) return;
    let cancelled = false;

    const pollIncoming = async () => {
      try {
        const res = await fetch('/api/messages/incoming');
        if (!res.ok || cancelled) return;
        const data = await safeReadJsonResponse<{items?: IncomingMessageItem[]}>(res);
        const serverItems = Array.isArray(data.items) ? data.items : [];
        const unread = serverItems.filter((item) => !item.readOut);
        if (unread.length === 0 || cancelled) return;

        setMessageInbox((prev) => {
          const existingIds = new Set(prev.map((m) => m.id));
          const fresh = unread
            .filter((u) => !existingIds.has(u.id))
            .map((u) => ({...u, readOut: true}));
          return fresh.length > 0 ? [...fresh, ...prev].slice(0, 30) : prev;
        });

        for (const item of unread) {
          void fetch('/api/messages/mark-read', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({id: item.id, readOut: true}),
          }).catch(() => {});

          if (
            typeof Notification !== 'undefined' &&
            Notification.permission === 'granted'
          ) {
            try {
              new Notification(`${item.sender} (${item.sourceApp})`, {
                body: item.messageText,
              });
            } catch {
              // ignore
            }
          }
        }

        const latest = unread[0];
        if (voiceReplyEnabled && latest?.spokenSummaryBn) {
          void speakText(latest.spokenSummaryBn, language, voicePersona);
        }
      } catch {
        // Ignore transient polling failures
      }
    };

    const interval = window.setInterval(() => {
      void pollIncoming();
    }, 6000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [isOnline, language, voicePersona, voiceReplyEnabled]);

  const handleToggleWakeLock = useCallback(async (forceOn?: boolean) => {
    const nav = navigator as Navigator & {
      wakeLock?: {request: (type: 'screen') => Promise<{release: () => Promise<void>}>};
    };
    const nextState = forceOn !== undefined ? forceOn : !deviceState.wakeLockActive;

    if (!nav.wakeLock) {
      setDeviceState((prev) => ({...prev, wakeLockActive: nextState}));
      return;
    }

    try {
      if (nextState) {
        wakeLockSentinelRef.current = await nav.wakeLock.request('screen');
        setDeviceState((prev) => ({...prev, wakeLockActive: true}));
        setPermissions((prev) => ({...prev, wakeLock: 'active'}));
      } else {
        await wakeLockSentinelRef.current?.release();
        wakeLockSentinelRef.current = null;
        setDeviceState((prev) => ({...prev, wakeLockActive: false}));
        setPermissions((prev) => ({...prev, wakeLock: 'ready'}));
      }
    } catch {
      setDeviceState((prev) => ({...prev, wakeLockActive: false}));
    }
  }, [deviceState.wakeLockActive]);

  const handleToggleDevice = useCallback(
    (key: keyof DeviceControlState) => {
      if (key === 'wakeLockActive') {
        void handleToggleWakeLock();
        return;
      }
      setDeviceState((prev) => ({...prev, [key]: !prev[key]}));
    },
    [handleToggleWakeLock]
  );

  const handleCaptureScreen = useCallback(async () => {
    try {
      const frame = await captureScreenFrame();
      setScreenPreview(frame);
      setPermissions((prev) => ({...prev, screenVision: 'active'}));
      setActiveTab('agent');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Screen capture cancelled.';
      setMessages((prev) => [
        ...prev,
        {
          id: `sys-${Date.now()}`,
          role: 'model',
          text: msg,
          timestamp: new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'}),
        },
      ]);
    }
  }, []);

  const handleUploadVisionImage = useCallback((file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const base64 = dataUrl.split(',')[1] || '';
      setScreenPreview({
        base64,
        mimeType: file.type || 'image/png',
        dataUrl,
      });
      setActiveTab('agent');
    };
    reader.readAsDataURL(file);
  }, []);

  const applyToolCalls = useCallback(
    (toolCalls: Array<{name: string; args: Record<string, unknown>}>): string[] => {
      const badges: string[] = [];

      for (const call of toolCalls) {
        if (call.name === 'set_alarm') {
          const time24h = String(call.args.time24h || '07:00').slice(0, 5);
          const label = String(call.args.label || 'Wake-up Alarm');
          const repeatDaily = Boolean(call.args.repeatDaily ?? true);
          setAlarms((prev) => [
            {
              id: `alarm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              time24h,
              label,
              enabled: true,
              repeatDaily,
            },
            ...prev,
          ]);
          badges.push(`Alarm ${time24h}`);
        } else if (call.name === 'schedule_social_upload') {
          const platform =
            String(call.args.platform || 'YouTube').toLowerCase().includes('face')
              ? 'Facebook'
              : 'YouTube';
          const formatRaw = String(call.args.format || '');
          const format: ScheduledPost['format'] = formatRaw.includes('Reel')
            ? 'Reels'
            : formatRaw.includes('Standard')
              ? 'Standard'
              : platform === 'Facebook'
                ? 'Reels'
                : 'Shorts';
          const scheduledTimeLocal =
            String(call.args.scheduledTimeLocal || '').slice(0, 16) ||
            formatLocalDateTimeInput(new Date(Date.now() + 3600000));
          setScheduledPosts((prev) => [
            {
              id: `post-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              platform,
              format,
              title: String(call.args.title || 'Scheduled Video'),
              caption: String(call.args.caption || ''),
              videoSource: String(call.args.videoUrlOrNote || 'Attached video'),
              scheduledTimeLocal,
              status: 'scheduled',
              createdAt: new Date().toISOString(),
            },
            ...prev,
          ]);
          badges.push(`${platform} Scheduled`);
        } else if (call.name === 'prepare_shorts_edit') {
          const targetPlatform = String(call.args.targetPlatform || '').includes('Facebook')
            ? 'Facebook Reels'
            : 'YouTube Shorts';
          const trimDurationSec = Math.min(Math.max(Number(call.args.trimDurationSec) || 25, 5), 59);
          setShortsDraft((prev) => ({
            ...prev,
            videoTitle: String(call.args.videoTitle || prev.videoTitle),
            hookText: String(call.args.hookText || prev.hookText),
            targetPlatform,
            trimStartSec: 0,
            trimEndSec: trimDurationSec,
          }));
          setActiveTab('shorts');
          badges.push('Shorts Studio Ready');
        } else if (call.name === 'control_device') {
          const action = String(call.args.action || '');
          if (action === 'sleep_screen') {
            setDeviceState((prev) => ({...prev, screenStandby: true}));
            badges.push('Screen Off');
          } else if (action === 'wake_screen') {
            setDeviceState((prev) => ({...prev, screenStandby: false}));
            playWakeChime();
            badges.push('Screen Awake');
          } else if (action === 'toggle_torch') {
            setDeviceState((prev) => ({...prev, torch: !prev.torch}));
            badges.push('Torch Toggled');
          } else if (action === 'toggle_dnd') {
            setDeviceState((prev) => ({...prev, dnd: !prev.dnd}));
            badges.push('DND Toggled');
          } else if (action === 'toggle_wifi') {
            setDeviceState((prev) => ({...prev, wifi: !prev.wifi}));
            badges.push('Wi-Fi Toggled');
          } else if (action === 'toggle_bluetooth') {
            setDeviceState((prev) => ({...prev, bluetooth: !prev.bluetooth}));
            badges.push('Bluetooth Toggled');
          } else if (action === 'request_screen_vision') {
            void handleCaptureScreen();
            badges.push('Screen Vision');
          } else if (action === 'open_permissions') {
            setActiveTab('permissions');
            badges.push('Permissions');
          } else if (action === 'open_alarms') {
            setActiveTab('alarms');
            badges.push('Alarms');
          } else if (action === 'open_messages') {
            setActiveTab('messages');
            badges.push('Messages');
          } else if (action === 'open_shorts') {
            setActiveTab('shorts');
            badges.push('Shorts Studio');
          } else if (action === 'open_scheduler') {
            setActiveTab('scheduler');
            badges.push('Scheduler');
          }
        } else if (call.name === 'set_message_auto_reply_rule') {
          const enabled = call.args.enabled !== false;
          const platform = String(call.args.platform || 'All');
          const instruction = String(call.args.replyInstruction || '').trim();
          setBusyMode(enabled);
          if (instruction) {
            setBusyReason(instruction);
          }
          badges.push(
            enabled
              ? `${platform === 'All' ? 'Message' : platform} Auto-Reply On`
              : 'Auto-Reply Off'
          );
        } else if (call.name === 'rename_agent') {
          const newName = String(call.args.newName || '').trim();
          if (newName) {
            setAgentName(newName);
            badges.push(`Renamed: ${newName}`);
          }
        }
      }

      return badges;
    },
    [handleCaptureScreen]
  );

  const resumeHandsFreeIfEligible = useCallback(() => {
    if (
      (continuousRef.current || standbyRef.current) &&
      !userPausedVoiceRef.current &&
      (lastInputWasVoiceRef.current || standbyRef.current) &&
      activeTabRef.current === 'agent'
    ) {
      window.setTimeout(() => {
        if (
          (continuousRef.current || standbyRef.current) &&
          !userPausedVoiceRef.current &&
          activeTabRef.current === 'agent'
        ) {
          autoResumedCaptureRef.current = true;
          void startListeningRef.current?.();
        }
      }, 380);
    }
  }, []);

  const sendMessage = useCallback(
    async (overrideText?: string, fromVoice = false) => {
      const textToSend = (overrideText ?? inputValue).trim();
      if (!textToSend && !screenPreview) return;
      unlockAudioContext();
      lastInputWasVoiceRef.current = fromVoice;

      const timestamp = new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });

      const userMsg: ChatMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        text: textToSend || 'Please inspect my screen.',
        timestamp,
        attachedImage: screenPreview?.dataUrl,
      };

      setMessages((prev) => [...prev, userMsg]);
      if (!overrideText) setInputValue('');

      const attachedFrame = screenPreview;
      setScreenPreview(null);

      // Instant on-device command check (works even offline)
      if (!attachedFrame) {
        const localIntent = tryLocalOnDeviceIntent(textToSend, agentNameRef.current);
        if (localIntent?.handled) {
          const badges = applyToolCalls(localIntent.toolCalls);
          setMessages((prev) => [
            ...prev,
            {
              id: `m-${Date.now()}`,
              role: 'model',
              text: localIntent.replyText,
              timestamp: new Date().toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              }),
              actionBadges: badges,
              source: 'on-device',
            },
          ]);
          if (voiceReplyEnabled) {
            await speakText(localIntent.replyText, language, voicePersona);
          }
          resumeHandsFreeIfEligible();
          return;
        }
      }

      setIsSending(true);
      let spokenReplyToPlay: string | null = null;
      try {
        const historyPayload = messages
          .filter((m) => !m.id.startsWith('err-') && m.text.trim().length > 0)
          .slice(-8)
          .map((m) => ({
            role: m.role,
            text: m.text,
          }));

        const contextSummary = `Alarms: ${alarms
          .map((a) => `${a.time24h} (${a.label})`)
          .join('; ') || 'none'}. Scheduled posts: ${scheduledPosts
          .map((p) => `${p.platform} "${p.title}" at ${p.scheduledTimeLocal}`)
          .join('; ') || 'none'}. YouTube connected: ${
          youtubeAuth.connected
            ? `Yes (${youtubeAuth.channelTitle || 'Channel linked'})`
            : 'No (user can connect YouTube in Scheduler tab)'
        }. Message Auto-Reply: ${busyMode ? `ON ("${busyReason}")` : 'OFF'}.`;

        const res = await fetch('/api/agent', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            message: textToSend,
            history: historyPayload,
            agentName: agentNameRef.current,
            language,
            screenImageBase64: attachedFrame?.base64,
            screenMimeType: attachedFrame?.mimeType,
            currentTimeISO: formatLocalDateTimeInput(new Date()),
            contextSummary,
          }),
        });

        const data = await safeReadJsonResponse<{
          replyText?: string;
          toolCalls?: Array<{name: string; args: Record<string, unknown>}>;
          error?: string;
        }>(res);
        if (!res.ok) throw new Error(data.error || 'Unable to reach agent service.');

        const toolCalls = Array.isArray(data.toolCalls) ? data.toolCalls : [];
        const badges = applyToolCalls(toolCalls);
        const replyText = String(data.replyText || 'Done.');

        setMessages((prev) => [
          ...prev,
          {
            id: `m-${Date.now()}`,
            role: 'model',
            text: replyText,
            timestamp: new Date().toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            }),
            actionBadges: badges,
            source: 'gemini',
          },
        ]);

        if (voiceReplyEnabled) {
          spokenReplyToPlay = replyText;
        }
      } catch (err) {
        const rawErr = err instanceof Error ? err.message : '';
        const looksTechnical =
          !rawErr ||
          /unexpected token|syntaxerror|failed to fetch|networkerror|json/i.test(rawErr);
        const errorText = looksTechnical
          ? language === 'bn-BD'
            ? 'দুঃখিত ভাই, একটু সংযোগ সমস্যা হয়েছিল—অনুগ্রহ করে আরেকবার বলুন বা পাঠান!'
            : 'Sorry, there was a brief connection hiccup. Please try asking again!'
          : rawErr;
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'model',
            text: errorText,
            timestamp: new Date().toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            }),
          },
        ]);
      } finally {
        setIsSending(false);
      }

      if (spokenReplyToPlay) {
        await speakText(spokenReplyToPlay, language, voicePersona);
      }
      resumeHandsFreeIfEligible();
    },
    [
      alarms,
      applyToolCalls,
      busyMode,
      busyReason,
      inputValue,
      language,
      messages,
      resumeHandsFreeIfEligible,
      scheduledPosts,
      screenPreview,
      voicePersona,
      voiceReplyEnabled,
      youtubeAuth.channelTitle,
      youtubeAuth.connected,
    ]
  );

  // Dual-Engine Voice Setup: Web Speech API + MediaRecorder (Gemini Transcribe) fallback
  const speechCtor =
    typeof window !== 'undefined'
      ? (
          window as unknown as {
            SpeechRecognition?: new () => SpeechRecognitionInstanceLike;
            webkitSpeechRecognition?: new () => SpeechRecognitionInstanceLike;
          }
        ).SpeechRecognition ||
        (
          window as unknown as {
            webkitSpeechRecognition?: new () => SpeechRecognitionInstanceLike;
          }
        ).webkitSpeechRecognition
      : undefined;

  const speechSupported = Boolean(speechCtor);
  const recorderSupported =
    typeof window !== 'undefined' &&
    typeof MediaRecorder !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia);
  const voiceAvailable = speechSupported || recorderSupported;

  const [voiceEngine, setVoiceEngine] = useState<'speech' | 'recorder'>(() =>
    speechSupported ? 'speech' : 'recorder'
  );
  const voiceEngineRef = useRef<'speech' | 'recorder'>(voiceEngine);
  useEffect(() => {
    voiceEngineRef.current = voiceEngine;
  }, [voiceEngine]);

  const cleanupRecorderResources = useCallback(() => {
    if (silenceRafRef.current !== null) {
      window.cancelAnimationFrame(silenceRafRef.current);
      silenceRafRef.current = null;
    }
    if (maxRecordTimerRef.current !== null) {
      window.clearTimeout(maxRecordTimerRef.current);
      maxRecordTimerRef.current = null;
    }
    if (silenceAudioCtxRef.current) {
      silenceAudioCtxRef.current.close().catch(() => {});
      silenceAudioCtxRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
  }, []);

  const clearSpeechBuffers = useCallback(() => {
    if (speechFlushTimerRef.current !== null) {
      window.clearTimeout(speechFlushTimerRef.current);
      speechFlushTimerRef.current = null;
    }
    speechBufferRef.current = '';
    speechInterimRef.current = '';
  }, []);

  const handleRecognizedTranscript = useCallback(
    (spokenRaw: string) => {
      const spoken = spokenRaw.trim();
      if (!spoken) return;

      const wakeWord = agentNameRef.current.toLowerCase();
      const spokenLower = spoken.toLowerCase();

      if (standbyRef.current) {
        if (
          spokenLower.includes(wakeWord) ||
          spokenLower.includes('agent') ||
          spokenLower.includes('এজেন্ট') ||
          spokenLower.includes('wake') ||
          spokenLower.includes('স্ক্রিন অন')
        ) {
          setDeviceState((prev) => ({...prev, screenStandby: false}));
          playWakeChime();
          setLiveTranscript('');
          const escapedWake = wakeWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const stripped = spoken.replace(new RegExp(escapedWake, 'ig'), '').trim();
          if (stripped.length > 2) {
            void sendMessage(stripped, true);
          } else {
            const wakeReply =
              language === 'bn-BD'
                ? `জি, আমি ${agentNameRef.current}। স্ক্রিন অন করেছি—বলুন কীভাবে সাহায্য করব?`
                : `Yes, I am ${agentNameRef.current}. Screen is awake—how can I help?`;
            lastInputWasVoiceRef.current = true;
            if (voiceReplyEnabled) {
              void speakText(wakeReply, language, voicePersona).then(() =>
                resumeHandsFreeIfEligible()
              );
            } else {
              resumeHandsFreeIfEligible();
            }
          }
        }
        return;
      }

      setLiveTranscript('');
      void sendMessage(spoken, true);
    },
    [language, resumeHandsFreeIfEligible, sendMessage, voicePersona, voiceReplyEnabled]
  );

  const stopListening = useCallback(
    (discardRecorder = true) => {
      speechFatalErrorRef.current = true;
      clearSpeechBuffers();
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;

      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        cancelRecordingDiscardRef.current = discardRecorder;
        try {
          mediaRecorderRef.current.stop();
        } catch {
          cleanupRecorderResources();
        }
      } else {
        cleanupRecorderResources();
      }

      setIsListening(false);
      setLiveTranscript('');
    },
    [cleanupRecorderResources, clearSpeechBuffers]
  );

  const startRecorderCapture = useCallback(async () => {
    if (!recorderSupported) {
      setVoiceError('এই ব্রাউজারে মাইক্রোফোন ভয়েস রেকর্ডিং সাপোর্ট করে না। অনুগ্রহ করে Chrome বা Safari ব্যবহার করুন।');
      setIsListening(false);
      return;
    }

    stopSpeaking();
    cleanupRecorderResources();
    setVoiceError(null);
    cancelRecordingDiscardRef.current = false;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({audio: true});
      mediaStreamRef.current = stream;
      setPermissions((prev) => ({...prev, microphone: 'granted'}));

      const candidateTypes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg;codecs=opus',
        'audio/ogg',
      ];
      const mimeType =
        candidateTypes.find(
          (t) => typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(t)
        ) || '';

      const recorder = mimeType
        ? new MediaRecorder(stream, {mimeType})
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        const shouldDiscard = cancelRecordingDiscardRef.current;
        const heardAnySpeech = recorderHeardSpeechRef.current;
        const chunks = [...audioChunksRef.current];
        const recordedMime = recorder.mimeType || mimeType || 'audio/webm';
        cleanupRecorderResources();
        setIsListening(false);

        if (shouldDiscard || chunks.length === 0) return;

        if (!heardAnySpeech) {
          if (!autoResumedCaptureRef.current) {
            setVoiceError('কোনো কথা শোনা যায়নি—অনুগ্রহ করে মাইকের কাছে স্পষ্টভাবে বলুন।');
          }
          autoResumedCaptureRef.current = false;
          return;
        }
        autoResumedCaptureRef.current = false;

        const blob = new Blob(chunks, {type: recordedMime});
        if (blob.size < 600) return;

        setIsTranscribing(true);
        try {
          const base64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
            reader.onerror = () => reject(new Error('Failed to read recorded audio.'));
            reader.readAsDataURL(blob);
          });

          const res = await fetch('/api/transcribe', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({
              audioBase64: base64,
              mimeType: recordedMime,
              language,
            }),
          });
          const data = await safeReadJsonResponse<{transcript?: string; error?: string}>(res);
          if (!res.ok) throw new Error(data.error || 'Voice transcription failed.');
          const transcript = String(data.transcript || '').trim();
          if (transcript) {
            handleRecognizedTranscript(transcript);
          } else {
            setVoiceError('কোনো স্পষ্ট কথা শোনা যায়নি—অনুগ্রহ করে মাইকের কাছে স্পষ্টভাবে বলুন।');
          }
        } catch (err) {
          setVoiceError(
            err instanceof Error ? err.message : 'ভয়েস প্রসেস করতে সমস্যা হয়েছে।'
          );
        } finally {
          setIsTranscribing(false);
        }
      };

      // Forgiving silence detector: tolerates natural pauses mid-sentence (~2.6s) and sends when finished
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
      if (AudioCtx) {
        try {
          const audioCtx = new AudioCtx();
          silenceAudioCtxRef.current = audioCtx;
          const source = audioCtx.createMediaStreamSource(stream);
          const analyser = audioCtx.createAnalyser();
          analyser.fftSize = 1024;
          source.connect(analyser);
          const dataArray = new Uint8Array(analyser.fftSize);

          let heardSpeech = false;
          recorderHeardSpeechRef.current = false;
          let silenceStart: number | null = null;
          const startedAt = Date.now();

          const checkVolume = () => {
            if (!mediaRecorderRef.current || mediaRecorderRef.current.state !== 'recording') {
              return;
            }
            analyser.getByteTimeDomainData(dataArray);
            let sumSquares = 0;
            for (let i = 0; i < dataArray.length; i++) {
              const norm = (dataArray[i] - 128) / 128;
              sumSquares += norm * norm;
            }
            const rms = Math.sqrt(sumSquares / dataArray.length);
            const nowMs = Date.now();

            if (rms > 0.012) {
              heardSpeech = true;
              recorderHeardSpeechRef.current = true;
              silenceStart = null;
            } else if (heardSpeech && nowMs - startedAt > 1200) {
              if (silenceStart === null) {
                silenceStart = nowMs;
              } else if (nowMs - silenceStart > 2600) {
                cancelRecordingDiscardRef.current = false;
                recorder.stop();
                return;
              }
            }
            silenceRafRef.current = window.requestAnimationFrame(checkVolume);
          };
          silenceRafRef.current = window.requestAnimationFrame(checkVolume);
        } catch {
          // AudioContext optional; user can tap "Send Now"
        }
      }

      maxRecordTimerRef.current = window.setTimeout(() => {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
          cancelRecordingDiscardRef.current = false;
          mediaRecorderRef.current.stop();
        }
      }, 45000);

      recorder.start(250);
      setIsListening(true);
    } catch (err) {
      cleanupRecorderResources();
      setIsListening(false);
      const errName = err instanceof DOMException ? err.name : '';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        setPermissions((prev) => ({...prev, microphone: 'denied'}));
        setVoiceError(
          'মাইক্রোফোন পারমিশন ব্লক করা আছে। ব্রাউজারের Mic আইকন থেকে Allow দিন অথবা অ্যাপটি নতুন ট্যাবে খুলে চেষ্টা করুন।'
        );
      } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        setVoiceError('এই ডিভাইসে কোনো মাইক্রোফোন পাওয়া যায়নি।');
      } else {
        setVoiceError('মাইক্রোফোন চালু করা যায়নি। আবার চেষ্টা করুন।');
      }
    }
  }, [cleanupRecorderResources, handleRecognizedTranscript, language, recorderSupported]);

  const startListening = useCallback(async () => {
    setVoiceError(null);

    if (!voiceAvailable) {
      setVoiceError('এই ব্রাউজারে মাইক্রোফোন সাপোর্ট নেই। অনুগ্রহ করে নিচে টাইপ করে কমান্ড দিন।');
      return;
    }

    if (voiceEngineRef.current === 'recorder' || !speechCtor) {
      setVoiceEngine('recorder');
      await startRecorderCapture();
      return;
    }

    stopSpeaking();

    // Ensure browser microphone permission prompt is triggered cleanly on first use
    if (permissions.microphone !== 'granted' && navigator.mediaDevices?.getUserMedia) {
      try {
        const probeStream = await navigator.mediaDevices.getUserMedia({audio: true});
        probeStream.getTracks().forEach((t) => t.stop());
        setPermissions((prev) => ({...prev, microphone: 'granted'}));
      } catch (err) {
        const errName = err instanceof DOMException ? err.name : '';
        if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
          setPermissions((prev) => ({...prev, microphone: 'denied'}));
          setVoiceError(
            'মাইক্রোফোন পারমিশন ব্লক করা আছে। ব্রাউজারের Mic আইকন থেকে Allow দিন অথবা অ্যাপটি নতুন ট্যাবে খুলে চেষ্টা করুন।'
          );
          setIsListening(false);
          return;
        }
      }
    }

    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }

    speechFatalErrorRef.current = false;
    clearSpeechBuffers();
    const rec = new speechCtor();
    rec.lang = language;
    rec.continuous = true;
    rec.interimResults = true;

    const flushSpeechBuffer = () => {
      const combined = `${speechBufferRef.current} ${speechInterimRef.current}`.trim();
      clearSpeechBuffers();
      if (!combined) return;
      speechFatalErrorRef.current = true;
      try {
        rec.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
      setIsListening(false);
      setLiveTranscript('');
      handleRecognizedTranscript(combined);
    };

    rec.onresult = (event: SpeechRecognitionEventLike) => {
      let interim = '';
      let finalChunk = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const chunk = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalChunk += chunk + ' ';
        } else {
          interim += chunk;
        }
      }

      if (finalChunk.trim()) {
        speechBufferRef.current = `${speechBufferRef.current} ${finalChunk}`.trim();
      }
      speechInterimRef.current = interim.trim();

      const preview = `${speechBufferRef.current} ${speechInterimRef.current}`.trim();
      if (preview) {
        setLiveTranscript(preview);
        if (speechFlushTimerRef.current !== null) {
          window.clearTimeout(speechFlushTimerRef.current);
        }
        // Wait 2.4s of quiet after the user finishes speaking before submitting the full sentence
        speechFlushTimerRef.current = window.setTimeout(() => {
          flushSpeechBuffer();
        }, 2400);
      }
    };

    rec.onerror = (ev: Event) => {
      const errCode = (ev as unknown as {error?: string}).error || '';
      if (
        errCode === 'network' ||
        errCode === 'service-not-allowed' ||
        errCode === 'language-not-supported'
      ) {
        // Browser speech backend blocked or unreachable (common in iframes / some phones): fall back seamlessly to Mic + Gemini AI
        speechFatalErrorRef.current = true;
        clearSpeechBuffers();
        recognitionRef.current = null;
        setVoiceEngine('recorder');
        void startRecorderCapture();
        return;
      }

      if (errCode === 'not-allowed') {
        speechFatalErrorRef.current = true;
        clearSpeechBuffers();
        setPermissions((prev) => ({...prev, microphone: 'denied'}));
        setVoiceError(
          'মাইক্রোফোন পারমিশন ব্লক করা আছে। ব্রাউজারের Mic আইকন থেকে Allow দিন অথবা অ্যাপটি নতুন ট্যাবে খুলে চেষ্টা করুন।'
        );
        setIsListening(false);
        return;
      }

      if (errCode === 'audio-capture') {
        speechFatalErrorRef.current = true;
        clearSpeechBuffers();
        setVoiceError('মাইক্রোফোন অ্যাক্সেস করা যাচ্ছে না। অন্য অ্যাপে মাইক্রোফোন চালু থাকলে বন্ধ করুন।');
        setIsListening(false);
        return;
      }

      if (errCode === 'no-speech' && !continuousRef.current && !standbyRef.current) {
        if (!autoResumedCaptureRef.current) {
          setVoiceError('কোনো কথা শোনা যায়নি—আবার Voice Command চেপে বলুন।');
        }
        setIsListening(false);
      }
    };

    rec.onend = () => {
      const pendingText = `${speechBufferRef.current} ${speechInterimRef.current}`.trim();
      if (!speechFatalErrorRef.current && pendingText) {
        flushSpeechBuffer();
        return;
      }
      if (
        !speechFatalErrorRef.current &&
        !userPausedVoiceRef.current &&
        (continuousRef.current || standbyRef.current)
      ) {
        window.setTimeout(() => {
          if (
            !speechFatalErrorRef.current &&
            !userPausedVoiceRef.current &&
            (continuousRef.current || standbyRef.current)
          ) {
            try {
              rec.start();
              setIsListening(true);
            } catch {
              setIsListening(false);
            }
          }
        }, 300);
      } else {
        setIsListening(false);
      }
    };

    try {
      rec.start();
      recognitionRef.current = rec;
      setIsListening(true);
    } catch {
      if (recorderSupported) {
        setVoiceEngine('recorder');
        await startRecorderCapture();
      } else {
        setVoiceError('ভয়েস কমান্ড চালু করা যায়নি। অনুগ্রহ করে মাইক্রোফোন পারমিশন দিন।');
        setIsListening(false);
      }
    }
  }, [
    clearSpeechBuffers,
    handleRecognizedTranscript,
    language,
    permissions.microphone,
    recorderSupported,
    speechCtor,
    startRecorderCapture,
    voiceAvailable,
  ]);

  useEffect(() => {
    startListeningRef.current = startListening;
  }, [startListening]);

  // Auto-connect mic directly on app entry if permission is already granted & Hands-Free is On
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.permissions?.query) return;
    let cancelled = false;
    navigator.permissions
      .query({name: 'microphone' as PermissionName})
      .then((perm) => {
        if (cancelled) return;
        if (perm.state === 'granted' || perm.state === 'denied' || perm.state === 'prompt') {
          setPermissions((prev) => ({...prev, microphone: perm.state}));
        }
        if (
          perm.state === 'granted' &&
          continuousRef.current &&
          !autoStartedOnMountRef.current &&
          !userPausedVoiceRef.current &&
          activeTabRef.current === 'agent'
        ) {
          autoStartedOnMountRef.current = true;
          autoResumedCaptureRef.current = true;
          lastInputWasVoiceRef.current = true;
          window.setTimeout(() => {
            if (!cancelled && !userPausedVoiceRef.current && activeTabRef.current === 'agent') {
              void startListeningRef.current?.();
            }
          }, 350);
        }
        perm.onchange = () => {
          if (!cancelled) {
            setPermissions((prev) => ({...prev, microphone: perm.state}));
          }
        };
      })
      .catch(() => {
        // Ignore if Permissions API for microphone is unsupported
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const toggleListening = useCallback(() => {
    unlockAudioContext();
    if (isListening) {
      if (voiceEngineRef.current === 'recorder' && mediaRecorderRef.current?.state === 'recording') {
        // User tapped "Send Now" while recording -> finish & transcribe immediately
        cancelRecordingDiscardRef.current = false;
        mediaRecorderRef.current.stop();
      } else {
        const pending = `${speechBufferRef.current} ${speechInterimRef.current}`.trim();
        if (pending) {
          clearSpeechBuffers();
          speechFatalErrorRef.current = true;
          try {
            recognitionRef.current?.stop();
          } catch {
            // ignore
          }
          recognitionRef.current = null;
          setIsListening(false);
          setLiveTranscript('');
          handleRecognizedTranscript(pending);
        } else {
          userPausedVoiceRef.current = true;
          stopListening(true);
        }
      }
    } else {
      userPausedVoiceRef.current = false;
      autoResumedCaptureRef.current = false;
      void startListening();
    }
  }, [clearSpeechBuffers, handleRecognizedTranscript, isListening, startListening, stopListening]);

  const cancelListening = useCallback(() => {
    userPausedVoiceRef.current = true;
    autoResumedCaptureRef.current = false;
    stopListening(true);
  }, [stopListening]);

  // Restart speech recognition cleanly if language changes while listening
  useEffect(() => {
    if (isListening && voiceEngineRef.current === 'speech') {
      stopListening(true);
      window.setTimeout(() => void startListening(), 120);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language]);

  useEffect(() => {
    return () => {
      clearSpeechBuffers();
      cleanupRecorderResources();
    };
  }, [cleanupRecorderResources, clearSpeechBuffers]);

  const requestMicrophonePermission = async () => {
    if (!navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({audio: true});
      stream.getTracks().forEach((t) => t.stop());
      setPermissions((prev) => ({...prev, microphone: 'granted'}));
      setVoiceError(null);
    } catch {
      setPermissions((prev) => ({...prev, microphone: 'denied'}));
      setVoiceError(
        'মাইক্রোফোন পারমিশন ব্লক করা আছে। ব্রাউজারের Mic আইকন থেকে Allow দিন অথবা অ্যাপটি নতুন ট্যাবে খুলে চেষ্টা করুন।'
      );
    }
  };

  const requestNotificationsPermission = async () => {
    if (typeof Notification === 'undefined') return;
    const perm = await Notification.requestPermission();
    setPermissions((prev) => ({...prev, notifications: perm}));
  };

  const handleSnoozeAlarm = () => {
    if (!ringingAlarm) return;
    stopAlarmTone();
    const snoozeDate = new Date(Date.now() + 5 * 60 * 1000);
    const pad = (n: number) => String(n).padStart(2, '0');
    const snoozeTime = `${pad(snoozeDate.getHours())}:${pad(snoozeDate.getMinutes())}`;
    setAlarms((prev) => [
      {
        id: `snooze-${Date.now()}`,
        time24h: snoozeTime,
        label: `Snoozed: ${ringingAlarm.label}`,
        enabled: true,
        repeatDaily: false,
      },
      ...prev,
    ]);
    setRingingAlarm(null);
  };

  const handleDismissAlarm = () => {
    stopAlarmTone();
    stopSpeaking();
    setRingingAlarm(null);
  };

  const handleSendShortsToScheduler = (
    draft: ShortsDraft,
    videoSourceNote: string,
    videoBlob?: Blob
  ) => {
    const platform = draft.targetPlatform.includes('Facebook') ? 'Facebook' : 'YouTube';
    const format = platform === 'Facebook' ? 'Reels' : 'Shorts';
    const defaultTime = formatLocalDateTimeInput(new Date(Date.now() + 60 * 60 * 1000));
    const newId = `post-${Date.now()}`;
    if (videoBlob) {
      videoFilesRef.current.set(newId, videoBlob);
    }
    setScheduledPosts((prev) => [
      {
        id: newId,
        platform,
        format,
        title: draft.videoTitle || 'Edited Shorts Clip',
        caption: `${draft.description} ${draft.hashtags.join(' ')}`.trim(),
        videoSource: `Shorts Studio (${videoSourceNote})`,
        scheduledTimeLocal: defaultTime,
        status: 'scheduled',
        createdAt: new Date().toISOString(),
        hasLocalFile: Boolean(videoBlob),
      },
      ...prev,
    ]);
    setActiveTab('scheduler');
  };

  const handleUploadQueuedPostToYouTube = async (
    post: ScheduledPost,
    overrideFile?: Blob,
    privacyStatus: 'private' | 'unlisted' | 'public' = 'private'
  ) => {
    const fileToUpload = overrideFile ?? videoFilesRef.current.get(post.id);
    if (!fileToUpload) {
      throw new Error('Please attach a video file first.');
    }
    const res = await youtubeAuth.uploadVideo({
      file: fileToUpload,
      title: post.title,
      description: post.caption,
      scheduledTimeLocal: post.scheduledTimeLocal,
      privacyStatus,
      isShorts: post.format === 'Shorts',
    });
    videoFilesRef.current.delete(post.id);
    setScheduledPosts((prev) =>
      prev.map((p) =>
        p.id === post.id
          ? {
              ...p,
              status: 'published',
              youtubeVideoId: res.videoId,
              youtubeUrl: res.watchUrl,
              youtubePublishAt: res.publishAt,
              hasLocalFile: false,
            }
          : p
      )
    );
  };

  const handleCreateAndUploadYouTube = async (
    post: Omit<ScheduledPost, 'id' | 'createdAt' | 'status'>,
    file: Blob,
    privacyStatus: 'private' | 'unlisted' | 'public'
  ) => {
    const res = await youtubeAuth.uploadVideo({
      file,
      title: post.title,
      description: post.caption,
      scheduledTimeLocal: post.scheduledTimeLocal,
      privacyStatus,
      isShorts: post.format === 'Shorts',
    });
    setScheduledPosts((prev) => [
      {
        ...post,
        id: `post-${Date.now()}`,
        status: 'published',
        createdAt: new Date().toISOString(),
        youtubeVideoId: res.videoId,
        youtubeUrl: res.watchUrl,
        youtubePublishAt: res.publishAt,
        hasLocalFile: false,
      },
      ...prev,
    ]);
  };

  const handleProcessIncomingMessage = async (input: {
    sender: string;
    phone?: string;
    sourceApp: IncomingMessageItem['sourceApp'];
    messageText: string;
  }) => {
    unlockAudioContext();
    setIsProcessingMessage(true);
    setMessageError(null);
    try {
      const res = await fetch('/api/messages/auto-reply', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          sender: input.sender,
          sourceApp: input.sourceApp,
          messageText: input.messageText,
          agentName,
          busyMode,
          busyReason,
        }),
      });
      const data = await safeReadJsonResponse<{
        detectedLanguage?: string;
        spokenSummaryBn?: string;
        replyToSender?: string;
        error?: string;
      }>(res);
      if (!res.ok) {
        throw new Error(data.error || 'মেসেজটি প্রসেস করা যায়নি।');
      }

      const newItem: IncomingMessageItem = {
        id: `msg-${Date.now()}`,
        sender: input.sender,
        phone: input.phone,
        sourceApp: input.sourceApp,
        messageText: input.messageText,
        detectedLanguage: data.detectedLanguage || 'Auto',
        spokenSummaryBn:
          data.spokenSummaryBn || `${input.sender} লিখেছেন: ${input.messageText}`,
        replyToSender: data.replyToSender || '',
        receivedAt: new Date().toISOString(),
        readOut: true,
        replied: false,
      };
      setMessageInbox((prev) => [newItem, ...prev].slice(0, 30));

      if (voiceReplyEnabled && newItem.spokenSummaryBn) {
        void speakText(newItem.spokenSummaryBn, language, voicePersona);
      }
    } catch (err) {
      setMessageError(
        err instanceof Error ? err.message : 'মেসেজ প্রসেস করতে সমস্যা হয়েছে।'
      );
    } finally {
      setIsProcessingMessage(false);
    }
  };

  const navItems: Array<{id: AgentTab; label: string; mobileLabel: string; icon: React.ReactNode}> = [
    {id: 'agent', label: 'Agent', mobileLabel: 'Agent', icon: <Mic className="h-5 w-5" />},
    {id: 'alarms', label: 'Alarms', mobileLabel: 'Alarms', icon: <Bell className="h-5 w-5" />},
    {id: 'messages', label: 'Messages', mobileLabel: 'Messages', icon: <MessageSquareText className="h-5 w-5" />},
    {id: 'shorts', label: 'Shorts Studio', mobileLabel: 'Shorts', icon: <Film className="h-5 w-5" />},
    {id: 'scheduler', label: 'Scheduler', mobileLabel: 'Queue', icon: <CalendarClock className="h-5 w-5" />},
    {id: 'permissions', label: 'Permissions', mobileLabel: 'Access', icon: <Shield className="h-5 w-5" />},
  ];

  const nextEnabledAlarm = alarms.find((a) => a.enabled) ?? null;

  return (
    <div className="min-h-screen bg-[#f7f8fa] text-slate-900 dark:bg-[#090d16] dark:text-slate-100">
      {/* Screen-Off Standby Overlay */}
      {deviceState.screenStandby && (
        <ScreenOffStandby
          agentName={agentName}
          isListening={isListening}
          lastTranscript={liveTranscript}
          voiceError={voiceError}
          nextAlarm={nextEnabledAlarm}
          onToggleListening={toggleListening}
          onWakeScreen={(spoken) => {
            setDeviceState((prev) => ({...prev, screenStandby: false}));
            playWakeChime();
            if (spoken) void sendMessage(spoken);
          }}
        />
      )}

      {/* Active Ringing Alarm Modal */}
      {ringingAlarm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          role="alertdialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-blue-600 text-white">
              <BellRing className="h-7 w-7" />
            </div>
            <p className="font-mono-tabular mt-4 text-4xl font-bold text-slate-900 dark:text-slate-100">
              {ringingAlarm.time24h}
            </p>
            <p className="mt-1 text-base font-medium text-slate-700 dark:text-slate-200">
              {ringingAlarm.label}
            </p>
            <div className="mt-6 flex gap-3">
              <button
                type="button"
                onClick={handleSnoozeAlarm}
                className="min-h-[46px] flex-1 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Snooze 5 min
              </button>
              <button
                type="button"
                onClick={handleDismissAlarm}
                className="min-h-[46px] flex-1 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/90">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('agent')}
            className="text-left text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
          >
            {agentName}
          </button>

          {/* Zone 2: concise single-line nav links */}
          <nav className="hidden items-center gap-5 md:flex">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`border-b-2 py-4 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === item.id
                    ? 'border-blue-600 text-slate-900 dark:border-blue-400 dark:text-white'
                    : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => {
                setDeviceState((prev) => ({...prev, screenStandby: true}));
                if (voiceAvailable && !isListening) void startListening();
              }}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white whitespace-nowrap shrink-0"
            >
              <Moon className="h-3.5 w-3.5" />
              <span>Screen Off</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="mx-auto max-w-7xl px-4 pb-24 pt-6 sm:px-6 md:pb-10">
        {/* Clean Editorial Intro */}
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-balance text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-3xl">
              {activeTab === 'agent' && `${agentName} Command Workspace`}
              {activeTab === 'alarms' && 'Alarms & Morning Wake-Up'}
              {activeTab === 'messages' && 'Message Reader & Auto-Reply'}
              {activeTab === 'shorts' && 'CapCut-Style Shorts Studio'}
              {activeTab === 'scheduler' && 'YouTube & Facebook Upload Queue'}
              {activeTab === 'permissions' && 'Device Permissions & Identity'}
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {activeTab === 'agent' &&
                'Voice-first multilingual assistant · Screen vision · On-device instant actions'}
              {activeTab === 'alarms' &&
                'Set voice or manual alarms that ring with audio, notifications, and spoken wake-up'}
              {activeTab === 'messages' &&
                'Reads incoming notifications aloud and drafts busy auto-replies in the sender’s exact language'}
              {activeTab === 'shorts' &&
                'Trim 9:16 clips, overlay AI hooks and captions, export WebM, or queue for upload'}
              {activeTab === 'scheduler' &&
                'Track scheduled YouTube Shorts and Facebook Reels uploads with live countdowns'}
              {activeTab === 'permissions' &&
                'Customize wake word, grant microphone/screen access, and install as mobile app'}
            </p>
          </div>
        </div>

        {activeTab === 'agent' && (
          <AgentWorkspace
            agentName={agentName}
            messages={messages}
            inputValue={inputValue}
            onInputChange={setInputValue}
            onSendMessage={(txt) => void sendMessage(txt, false)}
            isSending={isSending}
            isListening={isListening}
            continuousVoice={continuousVoice}
            onToggleContinuousVoice={() => {
              setContinuousVoice((v) => {
                const next = !v;
                if (next) {
                  userPausedVoiceRef.current = false;
                } else {
                  userPausedVoiceRef.current = true;
                  stopListening(true);
                }
                return next;
              });
            }}
            onToggleListening={toggleListening}
            onCancelListening={cancelListening}
            voiceReplyEnabled={voiceReplyEnabled}
            onToggleVoiceReply={() => setVoiceReplyEnabled((v) => !v)}
            language={language}
            onChangeLanguage={setLanguage}
            voiceAvailable={voiceAvailable}
            voiceEngine={voiceEngine}
            isTranscribing={isTranscribing}
            voiceError={voiceError}
            onClearVoiceError={() => setVoiceError(null)}
            liveTranscript={liveTranscript}
            screenPreviewDataUrl={screenPreview?.dataUrl ?? null}
            onCaptureScreen={handleCaptureScreen}
            onUploadVisionImage={handleUploadVisionImage}
            onClearScreenPreview={() => setScreenPreview(null)}
            alarms={alarms}
            scheduledPosts={scheduledPosts}
            deviceState={deviceState}
            onNavigateTab={setActiveTab}
            onToggleDevice={handleToggleDevice}
          />
        )}

        {activeTab === 'alarms' && (
          <AlarmsPanel
            alarms={alarms}
            onAddAlarm={(alarm) =>
              setAlarms((prev) => [{...alarm, id: `alarm-${Date.now()}`}, ...prev])
            }
            onToggleAlarm={(id) =>
              setAlarms((prev) =>
                prev.map((a) => (a.id === id ? {...a, enabled: !a.enabled} : a))
              )
            }
            onDeleteAlarm={(id) =>
              setAlarms((prev) => prev.filter((a) => a.id !== id))
            }
            onTestAlarm={triggerAlarmNow}
          />
        )}

        {activeTab === 'messages' && (
          <MessagesPanel
            agentName={agentName}
            busyMode={busyMode}
            onToggleBusyMode={() => setBusyMode((b) => !b)}
            busyReason={busyReason}
            onChangeBusyReason={setBusyReason}
            inbox={messageInbox}
            isProcessing={isProcessingMessage}
            errorMessage={messageError}
            onClearError={() => setMessageError(null)}
            onProcessMessage={handleProcessIncomingMessage}
            onSpeakText={(txt) => {
              unlockAudioContext();
              void speakText(txt, language, voicePersona);
            }}
            onUpdateReplyText={(id, replyText) =>
              setMessageInbox((prev) =>
                prev.map((m) => (m.id === id ? {...m, replyToSender: replyText} : m))
              )
            }
            onMarkReplied={(id) =>
              setMessageInbox((prev) =>
                prev.map((m) => (m.id === id ? {...m, replied: true} : m))
              )
            }
            onDeleteItem={(id) =>
              setMessageInbox((prev) => prev.filter((m) => m.id !== id))
            }
          />
        )}

        {activeTab === 'shorts' && (
          <ShortsStudio
            draft={shortsDraft}
            onUpdateDraft={setShortsDraft}
            onSendToScheduler={handleSendShortsToScheduler}
          />
        )}

        {activeTab === 'scheduler' && (
          <SchedulerPanel
            posts={scheduledPosts}
            onAddPost={(post, attachedFile) => {
              const newId = `post-${Date.now()}`;
              if (attachedFile) {
                videoFilesRef.current.set(newId, attachedFile);
              }
              setScheduledPosts((prev) => [
                {
                  ...post,
                  id: newId,
                  status: 'scheduled',
                  createdAt: new Date().toISOString(),
                  hasLocalFile: Boolean(attachedFile),
                },
                ...prev,
              ]);
            }}
            onUpdateStatus={(id, status) =>
              setScheduledPosts((prev) =>
                prev.map((p) => (p.id === id ? {...p, status} : p))
              )
            }
            onDeletePost={(id) => {
              videoFilesRef.current.delete(id);
              setScheduledPosts((prev) => prev.filter((p) => p.id !== id));
            }}
            youtubeAuth={{
              configured: youtubeAuth.configured,
              connected: youtubeAuth.connected,
              channelTitle: youtubeAuth.channelTitle,
              connecting: youtubeAuth.connecting,
              error: youtubeAuth.error,
              onConnect: () => void youtubeAuth.connect(),
              onDisconnect: () => void youtubeAuth.disconnect(),
              onClearError: youtubeAuth.clearError,
            }}
            hasAttachedBlob={(postId) => videoFilesRef.current.has(postId)}
            onUploadQueuedPostToYouTube={handleUploadQueuedPostToYouTube}
            onCreateAndUploadYouTube={handleCreateAndUploadYouTube}
          />
        )}

        {activeTab === 'permissions' && (
          <PermissionsPanel
            agentName={agentName}
            onRenameAgent={setAgentName}
            darkMode={darkMode}
            onToggleDarkMode={() => setDarkMode((d) => !d)}
            voicePersona={voicePersona}
            onChangeVoicePersona={setVoicePersona}
            onTestVoice={(persona) => {
              unlockAudioContext();
              const sample =
                language === 'bn-BD'
                  ? `হ্যালো! আমি ${agentName}। এখন থেকে আপনি আমার কাছ থেকে একদম স্পষ্ট ও স্বাভাবিক কণ্ঠে উত্তর শুনতে পাবেন।`
                  : `Hello! I am ${agentName}. My natural voice replies are ready and crystal clear.`;
              void speakText(sample, language, persona);
            }}
            permissions={permissions}
            onRequestMicrophone={requestMicrophonePermission}
            onRequestNotifications={requestNotificationsPermission}
            onCaptureScreen={handleCaptureScreen}
            deviceState={deviceState}
            onToggleDevice={handleToggleDevice}
            pwaInstallable={pwa.isInstallable}
            pwaInstalled={pwa.isInstalled}
            pwaIsIOS={pwa.isIOS}
            onInstallPWA={() => void pwa.install()}
          />
        )}
      </main>

      {/* Mobile Bottom Tab Bar (Thumb Zone, <= 15% viewport height) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95 md:hidden pb-safe"
      >
        <div className="grid h-14 grid-cols-6 items-center">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex h-full flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                  active
                    ? 'text-blue-600 dark:text-blue-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {item.icon}
                <span className="truncate">{item.mobileLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Offline Indicator */}
      {!isOnline && (
        <div className="fixed bottom-16 left-4 z-40 flex items-center gap-2 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-medium text-white shadow-lg md:bottom-4">
          <WifiOff className="h-3.5 w-3.5" />
          <span>Offline Mode · On-device alarms & basic commands active</span>
        </div>
      )}
    </div>
  );
}
