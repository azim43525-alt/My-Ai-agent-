import React, {useEffect, useRef, useState} from 'react';
import {
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  Link2,
  LogOut,
  Plus,
  Trash2,
  UploadCloud,
  Video,
} from 'lucide-react';
import {ScheduledPost} from '../types/agent';
import {formatLocalDateTimeInput} from '../utils/audioAndDevice';

interface YouTubeConnectionView {
  configured: boolean;
  connected: boolean;
  channelTitle: string | null;
  connecting: boolean;
  error: string | null;
  onConnect: () => void;
  onDisconnect: () => void;
  onClearError: () => void;
}

interface SchedulerPanelProps {
  posts: ScheduledPost[];
  onAddPost: (
    post: Omit<ScheduledPost, 'id' | 'createdAt' | 'status'>,
    attachedFile?: Blob
  ) => void;
  onUpdateStatus: (id: string, status: ScheduledPost['status']) => void;
  onDeletePost: (id: string) => void;
  youtubeAuth: YouTubeConnectionView;
  hasAttachedBlob: (postId: string) => boolean;
  onUploadQueuedPostToYouTube: (
    post: ScheduledPost,
    overrideFile?: Blob,
    privacyStatus?: 'private' | 'unlisted' | 'public'
  ) => Promise<void>;
  onCreateAndUploadYouTube: (
    post: Omit<ScheduledPost, 'id' | 'createdAt' | 'status'>,
    file: Blob,
    privacyStatus: 'private' | 'unlisted' | 'public'
  ) => Promise<void>;
}

export const SchedulerPanel: React.FC<SchedulerPanelProps> = ({
  posts,
  onAddPost,
  onUpdateStatus,
  onDeletePost,
  youtubeAuth,
  hasAttachedBlob,
  onUploadQueuedPostToYouTube,
  onCreateAndUploadYouTube,
}) => {
  const defaultSchedule = () => {
    const d = new Date(Date.now() + 2 * 60 * 60 * 1000);
    return formatLocalDateTimeInput(d);
  };

  const [platform, setPlatform] = useState<'YouTube' | 'Facebook'>('YouTube');
  const [format, setFormat] = useState<'Shorts' | 'Reels' | 'Standard'>('Shorts');
  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [videoSource, setVideoSource] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [privacyStatus, setPrivacyStatus] = useState<'private' | 'unlisted' | 'public'>('private');
  const [scheduledTimeLocal, setScheduledTimeLocal] = useState(defaultSchedule);
  const [filter, setFilter] = useState<'all' | 'scheduled' | 'due' | 'published'>('all');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [uploadNotice, setUploadNotice] = useState<{type: 'ok' | 'err'; text: string} | null>(null);

  const formFileInputRef = useRef<HTMLInputElement | null>(null);
  const rowFileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingRowPostRef = useRef<ScheduledPost | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const handleSubmitQueueOnly = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !scheduledTimeLocal) return;
    onAddPost(
      {
        platform,
        format,
        title: title.trim(),
        caption: caption.trim(),
        videoSource: selectedFile?.name || videoSource.trim() || 'Attached local video',
        scheduledTimeLocal,
      },
      selectedFile ?? undefined
    );
    setTitle('');
    setCaption('');
    setVideoSource('');
    setSelectedFile(null);
  };

  const handleDirectUploadFromForm = async () => {
    if (!title.trim() || !selectedFile) return;
    setUploadNotice(null);
    setUploadingId('new-form');
    try {
      await onCreateAndUploadYouTube(
        {
          platform: 'YouTube',
          format,
          title: title.trim(),
          caption: caption.trim(),
          videoSource: selectedFile.name,
          scheduledTimeLocal,
        },
        selectedFile,
        privacyStatus
      );
      setTitle('');
      setCaption('');
      setVideoSource('');
      setSelectedFile(null);
      setUploadNotice({
        type: 'ok',
        text: 'Video uploaded & scheduled directly to your YouTube channel.',
      });
    } catch (err) {
      setUploadNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'YouTube upload failed.',
      });
    } finally {
      setUploadingId(null);
    }
  };

  const triggerRowYouTubeUpload = async (post: ScheduledPost, file?: Blob) => {
    setUploadNotice(null);
    setUploadingId(post.id);
    try {
      await onUploadQueuedPostToYouTube(post, file, privacyStatus);
      setUploadNotice({
        type: 'ok',
        text: `Uploaded "${post.title}" directly to your YouTube channel.`,
      });
    } catch (err) {
      setUploadNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'YouTube upload failed.',
      });
    } finally {
      setUploadingId(null);
    }
  };

  const filteredPosts = posts.filter((p) => (filter === 'all' ? true : p.status === filter));

  const formatCountdown = (isoLocal: string) => {
    const target = new Date(isoLocal).getTime();
    if (Number.isNaN(target)) return 'Invalid time';
    const diff = target - nowMs;
    if (diff <= 0) return 'Due now';
    const mins = Math.floor(diff / 60000);
    const hrs = Math.floor(mins / 60);
    const remMins = mins % 60;
    const secs = Math.floor((diff % 60000) / 1000);
    return `${String(hrs).padStart(2, '0')}h ${String(remMins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
  };

  const callbackUrlDisplay =
    typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : '/auth/callback';

  return (
    <div className="flex flex-col gap-6">
      {/* YouTube Channel Direct OAuth Connection Bar */}
      <section className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              YouTube Direct Channel Connection
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {youtubeAuth.connected
                ? `Connected to ${youtubeAuth.channelTitle || 'your YouTube channel'} · Direct upload & scheduled publish enabled`
                : 'Connect your YouTube channel via Google OAuth to upload Shorts & videos directly from this app.'}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {youtubeAuth.connected ? (
              <button
                type="button"
                onClick={youtubeAuth.onDisconnect}
                className="flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <LogOut className="h-3.5 w-3.5" />
                Disconnect YouTube
              </button>
            ) : (
              <button
                type="button"
                onClick={youtubeAuth.onConnect}
                disabled={youtubeAuth.connecting}
                className="flex min-h-[44px] items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white whitespace-nowrap"
              >
                <Link2 className="h-4 w-4" />
                {youtubeAuth.connecting ? 'Connecting...' : 'Connect YouTube Channel'}
              </button>
            )}
          </div>
        </div>

        {!youtubeAuth.configured && !youtubeAuth.connected && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
            Save <span className="font-mono-tabular font-semibold">YOUTUBE_CLIENT_ID</span> and{' '}
            <span className="font-mono-tabular font-semibold">YOUTUBE_CLIENT_SECRET</span> in{' '}
            <span className="font-semibold">Settings &gt; Secrets</span> and register{' '}
            <span className="font-mono-tabular underline">{callbackUrlDisplay}</span> as an
            Authorized Redirect URI in Google Cloud Console.
          </div>
        )}

        {youtubeAuth.error && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
            <span>{youtubeAuth.error}</span>
            <button
              type="button"
              onClick={youtubeAuth.onClearError}
              className="font-semibold underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {uploadNotice && (
          <div
            className={`rounded-xl border px-4 py-2.5 text-xs font-medium ${
              uploadNotice.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200'
                : 'border-red-200 bg-red-50 text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300'
            }`}
          >
            {uploadNotice.text}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Schedule New Video Upload */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Schedule Video Upload
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Attach a video file for direct YouTube scheduled upload or queue a reminder link.
          </p>

          <form onSubmit={handleSubmitQueueOnly} className="mt-5 flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Platform
                </label>
                <select
                  value={platform}
                  onChange={(e) => {
                    const val = e.target.value as 'YouTube' | 'Facebook';
                    setPlatform(val);
                    if (val === 'Facebook' && format === 'Shorts') setFormat('Reels');
                    if (val === 'YouTube' && format === 'Reels') setFormat('Shorts');
                  }}
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="YouTube">YouTube</option>
                  <option value="Facebook">Facebook</option>
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Format
                </label>
                <select
                  value={format}
                  onChange={(e) => setFormat(e.target.value as ScheduledPost['format'])}
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="Shorts">Shorts</option>
                  <option value="Reels">Reels</option>
                  <option value="Standard">Standard Video</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Video Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. আমার নতুন ভিডিও / Daily AI Tip"
                required
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Attach Video File (for Direct YouTube Upload)
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => formFileInputRef.current?.click()}
                  className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <Video className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  <span className="truncate">
                    {selectedFile ? selectedFile.name : 'Choose Video File (MP4 / WebM / MOV)'}
                  </span>
                </button>
                <input
                  ref={formFileInputRef}
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    setSelectedFile(f);
                    if (f && !title.trim()) {
                      setTitle(f.name.replace(/\.[^/.]+$/, ''));
                    }
                    e.target.value = '';
                  }}
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Original Video Link or Note (Optional)
              </label>
              <input
                type="text"
                value={videoSource}
                onChange={(e) => setVideoSource(e.target.value)}
                placeholder="https://... or clip note"
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Caption & Hashtags
              </label>
              <textarea
                rows={2}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Description and hashtags..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Publish Date & Time
                </label>
                <input
                  type="datetime-local"
                  value={scheduledTimeLocal}
                  onChange={(e) => setScheduledTimeLocal(e.target.value)}
                  required
                  className="font-mono-tabular min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              {platform === 'YouTube' && (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    YouTube Visibility
                  </label>
                  <select
                    value={privacyStatus}
                    onChange={(e) =>
                      setPrivacyStatus(e.target.value as 'private' | 'unlisted' | 'public')
                    }
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    <option value="private">Private / Auto-Schedule</option>
                    <option value="unlisted">Unlisted</option>
                    <option value="public">Public Immediately</option>
                  </select>
                </div>
              )}
            </div>

            {platform === 'YouTube' && youtubeAuth.connected && selectedFile && (
              <button
                type="button"
                onClick={() => void handleDirectUploadFromForm()}
                disabled={uploadingId === 'new-form' || !title.trim()}
                className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-500 disabled:opacity-50"
              >
                <UploadCloud className="h-4 w-4" />
                {uploadingId === 'new-form'
                  ? 'Uploading to YouTube...'
                  : 'Upload & Schedule to YouTube'}
              </button>
            )}

            <button
              type="submit"
              className={`flex min-h-[46px] items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold transition-colors ${
                platform === 'YouTube' && youtubeAuth.connected && selectedFile
                  ? 'border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800'
                  : 'bg-blue-600 text-white hover:bg-blue-500'
              }`}
            >
              <Plus className="h-4 w-4" />
              Save to Schedule Queue
            </button>
          </form>
        </section>

        {/* Queue List */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Upload Queue
            </h2>

            <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
              {(['all', 'scheduled', 'due', 'published'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilter(tab)}
                  className={`min-h-[36px] rounded-lg px-3 py-1 text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                    filter === tab
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          <input
            ref={rowFileInputRef}
            type="file"
            accept="video/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              const targetPost = pendingRowPostRef.current;
              pendingRowPostRef.current = null;
              e.target.value = '';
              if (file && targetPost) {
                void triggerRowYouTubeUpload(targetPost, file);
              }
            }}
          />

          {filteredPosts.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-14 text-center">
              <CalendarClock className="h-8 w-8 text-slate-400" />
              <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-200">
                No uploads in this view
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Say “ইউটিউবে রাত ৮টায় ভিডিওটা আপলোড করে দিও” or add one on the left.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredPosts.map((post) => {
                const studioHref = post.youtubeUrl
                  ? post.youtubeUrl
                  : post.platform === 'YouTube'
                    ? 'https://studio.youtube.com'
                    : 'https://business.facebook.com/latest/composer';

                const isUploadingThis = uploadingId === post.id;
                const attachedReady = hasAttachedBlob(post.id);

                return (
                  <li
                    key={post.id}
                    className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {post.title}
                      </p>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {post.platform} · {post.format} ·{' '}
                        <span className="font-mono-tabular">
                          {post.scheduledTimeLocal.replace('T', ' ')}
                        </span>
                        {post.status !== 'published' && (
                          <>
                            {' · '}
                            <span className="font-mono-tabular font-medium text-blue-600 dark:text-blue-400">
                              {formatCountdown(post.scheduledTimeLocal)}
                            </span>
                          </>
                        )}
                      </p>
                      {post.youtubeVideoId ? (
                        <p className="mt-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                          Uploaded to YouTube (ID: {post.youtubeVideoId})
                          {post.youtubePublishAt
                            ? ` · Auto-publishes ${new Date(post.youtubePublishAt).toLocaleString()}`
                            : ''}
                        </p>
                      ) : (
                        post.videoSource && (
                          <p className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">
                            Source: {post.videoSource}
                          </p>
                        )
                      )}
                    </div>

                    <div className="flex flex-wrap shrink-0 items-center gap-2">
                      {post.platform === 'YouTube' &&
                        !post.youtubeVideoId &&
                        youtubeAuth.connected && (
                          <button
                            type="button"
                            disabled={isUploadingThis}
                            onClick={() => {
                              if (attachedReady) {
                                void triggerRowYouTubeUpload(post);
                              } else {
                                pendingRowPostRef.current = post;
                                rowFileInputRef.current?.click();
                              }
                            }}
                            className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap"
                          >
                            <UploadCloud className="h-3.5 w-3.5" />
                            {isUploadingThis
                              ? 'Uploading...'
                              : attachedReady
                                ? 'Upload to YouTube'
                                : 'Attach & Upload'}
                          </button>
                        )}

                      <a
                        href={studioHref}
                        target="_blank"
                        rel="noreferrer"
                        className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        {post.youtubeUrl ? 'View Video' : `Open ${post.platform}`}
                      </a>

                      {post.status !== 'published' && (
                        <button
                          type="button"
                          onClick={() => onUpdateStatus(post.id, 'published')}
                          className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 whitespace-nowrap"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Done
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onDeletePost(post.id)}
                        aria-label={`Remove scheduled upload ${post.title}`}
                        className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-red-950/30 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
};
