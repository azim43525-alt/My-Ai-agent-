import React, {useState} from 'react';
import {
  Check,
  Copy,
  MessageSquareText,
  Send,
  Share2,
  Smartphone,
  Trash2,
  Volume2,
} from 'lucide-react';
import {IncomingMessageItem} from '../types/agent';

interface MessagesPanelProps {
  agentName: string;
  busyMode: boolean;
  onToggleBusyMode: () => void;
  busyReason: string;
  onChangeBusyReason: (val: string) => void;
  inbox: IncomingMessageItem[];
  isProcessing: boolean;
  errorMessage: string | null;
  onClearError: () => void;
  onProcessMessage: (input: {
    sender: string;
    phone?: string;
    sourceApp: IncomingMessageItem['sourceApp'];
    messageText: string;
  }) => Promise<void>;
  onSpeakText: (text: string) => void;
  onUpdateReplyText: (id: string, replyText: string) => void;
  onMarkReplied: (id: string) => void;
  onDeleteItem: (id: string) => void;
}

const SAMPLE_MESSAGES: Array<{
  label: string;
  sender: string;
  sourceApp: IncomingMessageItem['sourceApp'];
  text: string;
}> = [
  {
    label: 'English (WhatsApp)',
    sender: 'Alex',
    sourceApp: 'WhatsApp',
    text: 'Hey bro, are you free right now? Call me when you see this!',
  },
  {
    label: 'বাংলা (Messenger)',
    sender: 'রহিম',
    sourceApp: 'Messenger',
    text: 'ভাই কোথায় আছেন? একটা জরুরি কথা ছিল, কখন ফ্রি হবেন?',
  },
  {
    label: 'हिन्दी (WhatsApp)',
    sender: 'राहुल',
    sourceApp: 'WhatsApp',
    text: 'भाई आप अभी कहाँ हो? मुझे एक ज़रूरी काम था।',
  },
  {
    label: 'العربية (SMS)',
    sender: 'أحمد',
    sourceApp: 'SMS',
    text: 'مرحباً أخي، هل أنت متفرغ الآن؟ أحتاج التحدث معك.',
  },
];

export const MessagesPanel: React.FC<MessagesPanelProps> = ({
  agentName,
  busyMode,
  onToggleBusyMode,
  busyReason,
  onChangeBusyReason,
  inbox,
  isProcessing,
  errorMessage,
  onClearError,
  onProcessMessage,
  onSpeakText,
  onUpdateReplyText,
  onMarkReplied,
  onDeleteItem,
}) => {
  const [sender, setSender] = useState('Alex');
  const [phone, setPhone] = useState('');
  const [sourceApp, setSourceApp] = useState<IncomingMessageItem['sourceApp']>('WhatsApp');
  const [messageText, setMessageText] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  const webhookUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/messages/incoming`
      : '/api/messages/incoming';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!messageText.trim() || isProcessing) return;
    await onProcessMessage({
      sender: sender.trim() || 'Unknown Contact',
      phone: phone.trim() || undefined,
      sourceApp,
      messageText: messageText.trim(),
    });
    setMessageText('');
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleCopyWebhook = async () => {
    try {
      await navigator.clipboard.writeText(webhookUrl);
      setCopiedWebhook(true);
      setTimeout(() => setCopiedWebhook(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleShareReply = async (item: IncomingMessageItem) => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Reply to ${item.sender}`,
          text: item.replyToSender,
        });
        onMarkReplied(item.id);
        return;
      } catch {
        // User cancelled or share unavailable
      }
    }
    await handleCopy(item.id, item.replyToSender);
    onMarkReplied(item.id);
  };

  const cleanDigits = (raw?: string) => (raw || '').replace(/[^\d+]/g, '');

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
      {/* Left: Busy Mode + Incoming Message Reader */}
      <div className="space-y-6 lg:col-span-5">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Owner Busy Auto-Reply
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {agentName} reads incoming messages & replies in the sender’s language
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleBusyMode}
              className={`min-h-[40px] rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                busyMode
                  ? 'bg-blue-600 text-white hover:bg-blue-500'
                  : 'border border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              }`}
            >
              {busyMode ? 'Busy Mode: ON' : 'Busy Mode: OFF'}
            </button>
          </div>

          <div className="mt-4">
            <label
              htmlFor="busy-reason-input"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              ব্যস্ত থাকার কারণ (Reply-তে উল্লেখ হবে)
            </label>
            <input
              id="busy-reason-input"
              type="text"
              value={busyReason}
              onChange={(e) => onChangeBusyReason(e.target.value)}
              placeholder="যেমন: এখন একটু ব্যস্ত আছেন / মিটিংয়ে আছেন"
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2">
            <MessageSquareText className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Read Message & Draft Reply
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            যেকোনো মেসেজ পেস্ট করুন বা স্যাম্পল ক্লিক করুন—এজেন্ট পড়ে শোনাবে ও ওই একই ভাষায় রিপ্লাই বানাবে।
          </p>

          <div className="mt-3 flex flex-wrap gap-1.5">
            {SAMPLE_MESSAGES.map((sample) => (
              <button
                key={sample.label}
                type="button"
                onClick={() => {
                  setSender(sample.sender);
                  setSourceApp(sample.sourceApp);
                  setMessageText(sample.text);
                }}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-blue-400 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {sample.label}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="mt-4 space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Sender Name
                </label>
                <input
                  type="text"
                  value={sender}
                  onChange={(e) => setSender(e.target.value)}
                  placeholder="রহিম / Alex"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  App
                </label>
                <select
                  value={sourceApp}
                  onChange={(e) =>
                    setSourceApp(e.target.value as IncomingMessageItem['sourceApp'])
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="WhatsApp">WhatsApp</option>
                  <option value="Messenger">Messenger</option>
                  <option value="SMS">SMS</option>
                  <option value="Instagram">Instagram</option>
                  <option value="Other">Other</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Phone / WhatsApp Number (Optional)
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+8801..."
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Incoming Message Text (Any Language)
              </label>
              <textarea
                rows={3}
                value={messageText}
                onChange={(e) => setMessageText(e.target.value)}
                placeholder="যে মেসেজ এসেছে সেটি এখানে লিখুন বা পেস্ট করুন..."
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            {errorMessage && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/40 dark:bg-rose-950/30 dark:text-rose-200">
                <span>{errorMessage}</span>
                <button
                  type="button"
                  onClick={onClearError}
                  className="font-semibold underline"
                >
                  Close
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={!messageText.trim() || isProcessing}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Volume2 className="h-4 w-4" />
              <span>{isProcessing ? 'Reading & Translating...' : 'Read Aloud & Draft Reply'}</span>
            </button>
          </form>
        </section>

        {/* Android Notification Webhook Setup */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2">
            <Smartphone className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Android Live Notification Bridge (MacroDroid / Tasker)
            </h3>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            ব্রাউজার নিরাপত্তা নিয়মে কোনো ওয়েব অ্যাপ সরাসরি ফোনের প্রাইভেট WhatsApp/SMS নোটিফিকেশন পড়তে পারে না। ফোনে স্বয়ংক্রিয়ভাবে চালাতে MacroDroid-এ Notification Trigger দিয়ে নিচের URL-এ POST করুন—অ্যাপটি সাথে সাথে পড়ে শোনাবে ও <code className="font-mono">replyToSender</code> রিটার্ন করবে।
          </p>
          <div className="mt-3 flex items-center gap-2">
            <input
              type="text"
              readOnly
              value={webhookUrl}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 font-mono text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            />
            <button
              type="button"
              onClick={handleCopyWebhook}
              className="flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              {copiedWebhook ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedWebhook ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
          <pre className="mt-2.5 overflow-x-auto rounded-lg bg-slate-950 p-3 font-mono text-[11px] text-slate-200">
{`{
  "sender": "[not_title]",
  "text": "[not_text]",
  "app": "[not_app_name]",
  "time": "[hour]:[minute]"
}`}
          </pre>
        </section>
      </div>

      {/* Right: Notification & Auto-Reply Inbox */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Incoming Notifications & Ready Replies ({inbox.length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              প্রতিটি মেসেজের ভাষা অনুযায়ী অটো-তৈরি রিপ্লাই এখান থেকে কপি বা সরাসরি WhatsApp/SMS-এ পাঠান
            </p>
          </div>
        </div>

        {inbox.length === 0 ? (
          <div className="py-12 text-center">
            <MessageSquareText className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" />
            <p className="mt-3 text-sm font-medium text-slate-600 dark:text-slate-300">
              এখনো কোনো ইনকামিং মেসেজ নেই
            </p>
            <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
              বাম পাশ থেকে যেকোনো ভাষার মেসেজ দিয়ে "Read Aloud & Draft Reply" টেস্ট করে দেখুন।
            </p>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            {inbox.map((item) => {
              const digits = cleanDigits(item.phone);
              const waHref = digits
                ? `https://wa.me/${digits.replace(/^\+/, '')}?text=${encodeURIComponent(item.replyToSender)}`
                : `https://wa.me/?text=${encodeURIComponent(item.replyToSender)}`;
              const smsHref = digits
                ? `sms:${digits}?body=${encodeURIComponent(item.replyToSender)}`
                : `sms:?body=${encodeURIComponent(item.replyToSender)}`;

              return (
                <article
                  key={item.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/50"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {item.sender}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="font-medium text-blue-600 dark:text-blue-400">
                        {item.sourceApp}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="text-slate-500 dark:text-slate-400">
                        {item.detectedLanguage}
                      </span>
                      {item.replied && (
                        <>
                          <span className="text-slate-400">·</span>
                          <span className="font-medium text-emerald-600 dark:text-emerald-400">
                            Replied
                          </span>
                        </>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onSpeakText(item.spokenSummaryBn)}
                        className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      >
                        <Volume2 className="h-3.5 w-3.5 text-blue-600" />
                        <span>Read Aloud</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteItem(item.id)}
                        aria-label="Delete message"
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <p className="mt-2 rounded-lg bg-white px-3 py-2 text-sm text-slate-700 dark:bg-slate-900 dark:text-slate-200">
                    “{item.messageText}”
                  </p>

                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-medium text-slate-700 dark:text-slate-300">অ্যাসিস্ট্যান্ট রিডআউট: </span>
                    {item.spokenSummaryBn}
                  </p>

                  <div className="mt-3">
                    <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Auto-Reply ({item.detectedLanguage})
                    </label>
                    <textarea
                      rows={3}
                      value={item.replyToSender}
                      onChange={(e) => onUpdateReplyText(item.id, e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onSpeakText(item.replyToSender)}
                      className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                      <span>Speak Reply</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        void handleCopy(item.id, item.replyToSender);
                        onMarkReplied(item.id);
                      }}
                      className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      {copiedId === item.id ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedId === item.id ? 'Copied' : 'Copy Reply'}</span>
                    </button>

                    <a
                      href={waHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => onMarkReplied(item.id)}
                      className="flex min-h-[38px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>Send WhatsApp</span>
                    </a>

                    <a
                      href={smsHref}
                      onClick={() => onMarkReplied(item.id)}
                      className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <MessageSquareText className="h-3.5 w-3.5" />
                      <span>SMS</span>
                    </a>

                    <button
                      type="button"
                      onClick={() => void handleShareReply(item)}
                      className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <Share2 className="h-3.5 w-3.5" />
                      <span>Share</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
