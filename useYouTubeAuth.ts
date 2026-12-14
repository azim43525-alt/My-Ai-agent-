import {useCallback, useEffect, useRef, useState} from 'react';
import {isTrustedOAuthOrigin} from '../lib/oauthOrigin';

export interface YouTubeAuthStatus {
  configured: boolean;
  connected: boolean;
  channelId: string | null;
  channelTitle: string | null;
  redirectUri: string;
}

export interface YouTubeUploadParams {
  file: Blob;
  title: string;
  description: string;
  tags?: string[];
  scheduledTimeLocal?: string;
  privacyStatus?: 'private' | 'unlisted' | 'public';
  isShorts?: boolean;
}

export interface YouTubeUploadResponse {
  ok: boolean;
  videoId: string;
  watchUrl: string;
  studioUrl: string;
  privacyStatus: string;
  publishAt: string | null;
}

export function useYouTubeAuth() {
  const [status, setStatus] = useState<YouTubeAuthStatus>({
    configured: false,
    connected: false,
    channelId: null,
    channelTitle: null,
    redirectUri:
      typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : '/auth/callback',
  });
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const refreshStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/status', {credentials: 'include'});
      if (!res.ok) return;
      const data = (await res.json()) as YouTubeAuthStatus;
      setStatus(data);
    } catch {
      // Ignore transient network errors
    }
  }, []);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setError(null);
        void refreshStatus();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setError(String(event.data.error || 'YouTube sign-in failed.'));
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [refreshStatus, stopPolling]);

  const connect = useCallback(async () => {
    setError(null);
    setConnecting(true);
    try {
      const resp = await fetch('/api/auth/url', {credentials: 'include'});
      const data = (await resp.json()) as {url?: string; error?: string};
      if (!resp.ok || !data.url) {
        throw new Error(
          data.error || 'Unable to start YouTube OAuth. Check Settings > Secrets.'
        );
      }

      const popup = window.open(data.url, 'oauth_popup', 'width=600,height=700');
      if (!popup) {
        setConnecting(false);
        setError('Popups are blocked. Please allow popups in your browser and try again.');
        return;
      }

      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        await refreshStatus();
      }, 500);
    } catch (err) {
      setConnecting(false);
      setError(err instanceof Error ? err.message : 'Unable to connect YouTube.');
    }
  }, [refreshStatus, stopPolling]);

  const disconnect = useCallback(async () => {
    setError(null);
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
      });
      await refreshStatus();
    } catch {
      setError('Failed to disconnect YouTube channel.');
    }
  }, [refreshStatus]);

  const uploadVideo = useCallback(
    async (params: YouTubeUploadParams): Promise<YouTubeUploadResponse> => {
      const meta = encodeURIComponent(
        JSON.stringify({
          title: params.title,
          description: params.description,
          tags: params.tags ?? [],
          scheduledTimeLocal: params.scheduledTimeLocal,
          privacyStatus: params.privacyStatus ?? 'private',
          isShorts: Boolean(params.isShorts),
        })
      );

      const resp = await fetch('/api/youtube/upload', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': params.file.type || 'video/webm',
          'X-Upload-Meta': meta,
        },
        body: params.file,
      });

      const data = (await resp.json().catch(() => ({}))) as Partial<YouTubeUploadResponse> & {
        error?: string;
      };
      if (!resp.ok || !data.videoId) {
        if (resp.status === 401) {
          void refreshStatus();
        }
        throw new Error(data.error || 'YouTube upload failed.');
      }
      return data as YouTubeUploadResponse;
    },
    [refreshStatus]
  );

  return {
    ...status,
    connecting,
    error,
    clearError: () => setError(null),
    connect,
    disconnect,
    refreshStatus,
    uploadVideo,
  };
}
