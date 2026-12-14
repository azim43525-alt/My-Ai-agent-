export type AgentTab = 'agent' | 'alarms' | 'messages' | 'shorts' | 'scheduler' | 'permissions';

export type SupportedLanguage = 'bn-BD' | 'en-US' | 'hi-IN' | 'ar-SA' | 'es-ES';

export interface AlarmItem {
  id: string;
  time24h: string; // HH:MM
  label: string;
  enabled: boolean;
  repeatDaily: boolean;
  lastTriggeredDate?: string; // YYYY-MM-DD
}

export interface ScheduledPost {
  id: string;
  platform: 'YouTube' | 'Facebook';
  format: 'Shorts' | 'Reels' | 'Standard';
  title: string;
  caption: string;
  videoSource: string; // URL or attached filename
  scheduledTimeLocal: string; // YYYY-MM-DDTHH:MM
  status: 'scheduled' | 'due' | 'published';
  createdAt: string;
  youtubeVideoId?: string;
  youtubeUrl?: string;
  youtubePublishAt?: string | null;
  hasLocalFile?: boolean;
}

export interface ShortsDraft {
  videoTitle: string;
  hookText: string;
  captionOverlay: string;
  description: string;
  hashtags: string[];
  targetPlatform: 'YouTube Shorts' | 'Facebook Reels';
  trimStartSec: number;
  trimEndSec: number;
  colorPreset: 'natural' | 'contrast' | 'warm';
  zoomFill: boolean;
}

export interface DeviceControlState {
  screenStandby: boolean;
  wakeLockActive: boolean;
  wifi: boolean;
  bluetooth: boolean;
  dnd: boolean;
  torch: boolean;
}

export interface PermissionStatusMap {
  microphone: 'granted' | 'denied' | 'prompt' | 'unknown';
  notifications: NotificationPermission | 'unsupported';
  screenVision: 'ready' | 'active' | 'unsupported';
  wakeLock: 'active' | 'ready' | 'unsupported';
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  timestamp: string;
  actionBadges?: string[];
  attachedImage?: string;
  source?: 'gemini' | 'on-device';
}

export interface IncomingMessageItem {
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
