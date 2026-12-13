export interface SocialUser {
  id: string;
  username: string;
  displayName: string;
  bio: string;
  avatarColor: string;
  avatarUrl?: string;
  skills: string[];
  createdAt: string;
  lastActive: string;
  isOnline: boolean;
  relationship?: 'none' | 'friends' | 'request_sent' | 'request_received';
  requestId?: string;
  friendsCount?: number;
  lastMessage?: string | null;
  lastMessageTime?: string | null;
  unreadCount?: number;
}

export interface FriendRequest {
  id: string;
  createdAt: string;
  sender?: SocialUser;
  recipient?: SocialUser;
}

export interface ChatMessage {
  id: string;
  from: string;
  to: string;
  text: string;
  createdAt: string;
  read: boolean;
}

export interface ConversationItem {
  friend: SocialUser;
  lastMessage: ChatMessage | null;
  unreadCount: number;
}

export type CallType = 'audio' | 'video';

export type CallStatus =
  | 'idle'
  | 'outgoing' // ringing recipient
  | 'incoming' // ringing locally
  | 'connected' // active call
  | 'ended';

export interface ActiveCall {
  targetUser: SocialUser;
  callType: CallType;
  status: CallStatus;
  offer?: RTCSessionDescriptionInit;
  isMuted: boolean;
  isVideoEnabled: boolean;
  startedAt?: number;
}
