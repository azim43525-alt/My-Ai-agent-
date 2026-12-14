import React, {useRef} from 'react';
import {
  Bell,
  CalendarClock,
  Eye,
  Film,
  Image as ImageIcon,
  Mic,
  MicOff,
  Send,
  ShieldCheck,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  AgentTab,
  AlarmItem,
  ChatMessage,
  DeviceControlState,
  ScheduledPost,
  SupportedLanguage,
} from '../types/agent';

interface AgentWorkspaceProps {
  agentName: string;
  messages: ChatMessage[];
  inputValue: string;
  onInputChange: (val: string) => void;
  onSendMessage: (overrideText?: string) => void;
  isSending: boolean;
  isListening: boolean;
  continuousVoice: boolean;
  onToggleContinuousVoice: () => void;
  onToggleListening: () => void;
  onCancelListening: () => void;
  voiceReplyEnabled: boolean;
  onToggleVoiceReply: () => void;
  language: SupportedLanguage;
  onChangeLanguage: (lang: SupportedLanguage) => void;
  voiceAvailable: boolean;
  voiceEngine: 'speech' | 'recorder';
  isTranscribing: boolean;
  voiceError: string | null;
  onClearVoiceError: () => void;
  liveTranscript: string;
  screenPreviewDataUrl: string | null;
  onCaptureScreen: () => void;
  onUploadVisionImage: (file: File) => void;
  onClearScreenPreview: () => void;
  alarms: AlarmItem[];
  scheduledPosts: ScheduledPost[];
  deviceState: DeviceControlState;
  onNavigateTab: (tab: AgentTab) => void;
  onToggleDevice: (key: keyof DeviceControlState) => void;
}

const LANGUAGE_OPTIONS: Array<{value: SupportedLanguage; label: string}> = [
  {value: 'bn-BD', label: 'বাংলা (Bengali)'},
  {value: 'en-US', label: 'English'},
  {value: 'hi-IN', label: 'हिन्दी (Hindi)'},
  {value: 'ar-SA', label: 'العربية (Arabic)'},
  {value: 'es-ES', label: 'Español'},
];

const QUICK_PROMPTS = [
  {
    label: 'সকাল ৬:৩০ অ্যালার্ম',
    prompt: 'আমাকে কাল সকালে ৬:৩০টায় ঘুম থেকে উঠিয়ে দিও',
  },
  {
    label: 'YouTube Upload 8 PM',
    prompt: 'আমার ইউটিউবে আজ রাত ৮টায় নতুন ভিডিওটা আপলোড শিডিউল করে দাও',
  },
  {
    label: 'CapCut Shorts Edit',
    prompt: 'ক্যাপকাট স্টাইলে আমার ভিডিওটা শর্টস আকারে বানিয়ে ইউটিউবে দেওয়ার জন্য রেডি করো',
  },
  {
    label: 'Screen Vision',
    prompt: 'আমার স্ক্রিনে কী আছে দেখে বলো এবং সাহায্য করো',
  },
];

export const AgentWorkspace: React.FC<AgentWorkspaceProps> = ({
  agentName,
  messages,
  inputValue,
  onInputChange,
  onSendMessage,
  isSending,
  isListening,
  continuousVoice,
  onToggleContinuousVoice,
  onToggleListening,
  onCancelListening,
  voiceReplyEnabled,
  onToggleVoiceReply,
  language,
  onChangeLanguage,
  voiceAvailable,
  voiceEngine,
  isTranscribing,
  voiceError,
  onClearVoiceError,
  liveTranscript,
  screenPreviewDataUrl,
  onCaptureScreen,
  onUploadVisionImage,
  onClearScreenPreview,
  alarms,
  scheduledPosts,
  deviceState,
  onNavigateTab,
  onToggleDevice,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const nextAlarm = alarms.find((a) => a.enabled) ?? null;
  const upcomingPost = scheduledPosts.find((p) => p.status !== 'published') ?? null;

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
      {/* Primary Voice & Command Core */}
      <section className="flex flex-col rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
        {/* Workspace Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onToggleListening}
              disabled={!voiceAvailable || isTranscribing}
              className={`flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                isListening
                  ? 'bg-blue-600 text-white hover:bg-blue-500'
                  : 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white'
              } disabled:cursor-not-allowed disabled:opacity-50`}
            >
              {isListening ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
              <span>
                {isTranscribing
                  ? 'Processing Voice...'
                  : isListening
                    ? liveTranscript || voiceEngine === 'recorder'
                      ? 'Send Now'
                      : 'Listening Live'
                    : 'Voice Command'}
              </span>
            </button>

            {isListening && (
              <button
                type="button"
                onClick={onCancelListening}
                aria-label="Stop listening"
                className="flex min-h-[44px] items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300 whitespace-nowrap shrink-0"
              >
                <X className="h-3.5 w-3.5" />
                <span>Stop</span>
              </button>
            )}

            <button
              type="button"
              onClick={onToggleContinuousVoice}
              className={`min-h-[44px] rounded-xl border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                continuousVoice
                  ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500/60 dark:bg-blue-950/40 dark:text-blue-300'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {continuousVoice ? 'Hands-Free: On' : 'Hands-Free: Off'}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <select
              aria-label="Voice recognition language"
              value={language}
              onChange={(e) => onChangeLanguage(e.target.value as SupportedLanguage)}
              className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {LANGUAGE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={onToggleVoiceReply}
              title={voiceReplyEnabled ? 'Mute spoken replies' : 'Enable spoken replies'}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {voiceReplyEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Interactive Voice Indicator & Screen Vision Strip */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 px-5 py-3.5 text-xs text-slate-500 dark:border-slate-800/80 dark:text-slate-400">
          <div className="flex items-center gap-2">
            <span>Wake word: {agentName}</span>
            <span aria-hidden="true">·</span>
            <span>
              {!voiceAvailable
                ? 'Text mode (browser mic unavailable)'
                : voiceEngine === 'recorder'
                  ? 'Voice engine: Mic + Gemini AI'
                  : 'Voice engine ready'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onCaptureScreen}
              className="flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Eye className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
              See My Screen
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <ImageIcon className="h-3.5 w-3.5" />
              Attach Image
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onUploadVisionImage(f);
                e.target.value = '';
              }}
            />
          </div>
        </div>

        {/* Voice Error / Permission Alert */}
        {voiceError && (
          <div className="flex items-center justify-between gap-3 border-b border-amber-200 bg-amber-50 px-5 py-3 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
            <p className="leading-relaxed">{voiceError}</p>
            <button
              type="button"
              onClick={onClearVoiceError}
              aria-label="Dismiss voice notice"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg hover:bg-amber-200/50 dark:hover:bg-amber-900/40"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Live Voice Waveform / Transcript */}
        {(isListening || isTranscribing || liveTranscript) && (
          <div className="border-b border-blue-100 bg-blue-50/70 px-5 py-3 dark:border-blue-900/40 dark:bg-blue-950/20">
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs font-medium text-blue-700 dark:text-blue-300">
                {isTranscribing
                  ? 'ভয়েস প্রসেস হচ্ছে...'
                  : liveTranscript
                    ? `“${liveTranscript}”`
                    : 'বলুন — আপনার কথা পুরোপুরি শেষ হলেই অটোমেটিক পাঠানো হবে (অথবা "Send Now" চাপুন)...'}
              </p>
              <span className="font-mono-tabular text-xs text-blue-600 dark:text-blue-400">
                {isTranscribing ? 'AI TRANSCRIBE' : 'MIC LIVE'}
              </span>
            </div>
          </div>
        )}

        {/* Attached Screen / Image Preview */}
        {screenPreviewDataUrl && (
          <div className="flex items-center justify-between gap-4 border-b border-slate-200 bg-slate-50 px-5 py-3 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="flex items-center gap-3">
              <img
                src={screenPreviewDataUrl}
                alt="Captured screen preview for agent vision"
                referrerPolicy="no-referrer"
                className="h-14 w-24 rounded-lg border border-slate-200 object-cover dark:border-slate-700"
              />
              <div>
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Screen frame attached
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Ask anything about what is on your screen.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClearScreenPreview}
              aria-label="Remove attached screen frame"
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Conversation Feed */}
        <div className="flex max-h-[430px] min-h-[300px] flex-col gap-4 overflow-y-auto px-5 py-5">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-blue-600 text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-100'
                }`}
              >
                {msg.attachedImage && (
                  <img
                    src={msg.attachedImage}
                    alt="User shared screen frame"
                    referrerPolicy="no-referrer"
                    className="mb-2.5 max-h-40 w-full rounded-lg object-cover"
                  />
                )}
                <p className="whitespace-pre-wrap">{msg.text}</p>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>{msg.role === 'user' ? 'You' : agentName}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">{msg.timestamp}</span>
                {msg.source === 'on-device' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>On-device instant</span>
                  </>
                )}
                {msg.actionBadges && msg.actionBadges.length > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-blue-600 dark:text-blue-400">
                      {msg.actionBadges.join(', ')}
                    </span>
                  </>
                )}
              </div>
            </div>
          ))}
          {isSending && (
            <div className="flex items-start">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-400">
                Thinking & executing...
              </div>
            </div>
          )}
        </div>

        {/* Starter Commands */}
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 px-5 py-3 dark:border-slate-800/80">
          {QUICK_PROMPTS.map((qp) => (
            <button
              key={qp.label}
              type="button"
              onClick={() => onSendMessage(qp.prompt)}
              className="min-h-[36px] rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-blue-500/50 dark:hover:text-blue-300 whitespace-nowrap"
            >
              {qp.label}
            </button>
          ))}
        </div>

        {/* Input Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSendMessage();
          }}
          className="flex items-center gap-3 border-t border-slate-200 px-5 py-4 dark:border-slate-800"
        >
          <input
            type="text"
            value={inputValue}
            onChange={(e) => onInputChange(e.target.value)}
            placeholder={`Ask ${agentName} in বাংলা, English, or any language...`}
            className="min-h-[46px] flex-1 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-blue-500"
          />
          <button
            type="submit"
            disabled={isSending || (!inputValue.trim() && !screenPreviewDataUrl)}
            className="flex min-h-[46px] items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Send className="h-4 w-4" />
            <span>Send</span>
          </button>
        </form>
      </section>

      {/* Right Context Column: Live Alarms, Scheduled Uploads & Device Controls */}
      <aside className="flex flex-col gap-6 lg:col-span-5">
        {/* Next Alarm Summary */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Morning Wake & Alarms
            </h2>
            <button
              type="button"
              onClick={() => onNavigateTab('alarms')}
              className="min-h-[40px] px-2 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400 whitespace-nowrap"
            >
              Manage Alarms
            </button>
          </div>
          {nextAlarm ? (
            <div className="mt-4 flex items-baseline justify-between border-t border-slate-100 pt-4 dark:border-slate-800">
              <div>
                <p className="font-mono-tabular text-3xl font-bold text-slate-900 dark:text-slate-100">
                  {nextAlarm.time24h}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {nextAlarm.label} · {nextAlarm.repeatDaily ? 'Repeats daily' : 'One-time'}
                </p>
              </div>
              <Bell className="h-5 w-5 text-blue-600 dark:text-blue-400" />
            </div>
          ) : (
            <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
              Tell {agentName} when to wake you up, e.g. “সকাল ৭টায় ঘুম থেকে উঠিয়ে দিও”.
            </p>
          )}
        </div>

        {/* Next Creator Upload & Shorts Pipeline */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Social & Shorts Pipeline
            </h2>
            <button
              type="button"
              onClick={() => onNavigateTab('scheduler')}
              className="min-h-[40px] px-2 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400 whitespace-nowrap"
            >
              Open Queue
            </button>
          </div>

          {upcomingPost ? (
            <div className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-800">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {upcomingPost.title}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {upcomingPost.platform} · {upcomingPost.format} ·{' '}
                <span className="font-mono-tabular">
                  {upcomingPost.scheduledTimeLocal.replace('T', ' ')}
                </span>
              </p>
            </div>
          ) : (
            <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
              No scheduled YouTube or Facebook uploads yet.
            </p>
          )}

          <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={() => onNavigateTab('shorts')}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Film className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              Shorts Studio
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('scheduler')}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <CalendarClock className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              Schedule Post
            </button>
          </div>
        </div>

        {/* Quick Device Control Surface */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Quick Device Control
            </h2>
            <button
              type="button"
              onClick={() => onNavigateTab('permissions')}
              className="flex min-h-[40px] items-center gap-1 px-2 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400 whitespace-nowrap"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Permissions
            </button>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3">
            {(
              [
                {key: 'wakeLockActive', label: 'Keep Screen On'},
                {key: 'dnd', label: 'Do Not Disturb'},
                {key: 'wifi', label: 'Wi-Fi Link'},
                {key: 'torch', label: 'Flashlight'},
              ] as const
            ).map((item) => {
              const active = deviceState[item.key];
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onToggleDevice(item.key)}
                  className={`flex min-h-[44px] items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs font-medium transition-colors ${
                    active
                      ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500/60 dark:bg-blue-950/40 dark:text-blue-300'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className="truncate">{item.label}</span>
                  <span className="font-mono-tabular text-[11px]">{active ? 'ON' : 'OFF'}</span>
                </button>
              );
            })}
          </div>
        </div>
      </aside>
    </div>
  );
};
