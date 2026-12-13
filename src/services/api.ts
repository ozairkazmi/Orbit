import { SocialUser, FriendRequest, ChatMessage, ConversationItem } from '../types/social';

const TOKEN_KEY = 'orbit_auth_token_v1';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearStoredToken(): void {
  localStorage.removeItem(TOKEN_KEY);
}

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(endpoint, {
    ...options,
    headers,
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || `Request failed with status ${response.status}`);
  }

  return data as T;
}

export const api = {
  // Auth
  register: (payload: {
    username: string;
    password: string;
    displayName?: string;
    bio?: string;
    avatarColor?: string;
  }) => request<{ token: string; user: SocialUser }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  }),

  login: (payload: { username: string; password: string }) =>
    request<{ token: string; user: SocialUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getMe: () => request<{ user: SocialUser }>('/api/auth/me'),

  updateProfile: (payload: Partial<SocialUser>) =>
    request<{ user: SocialUser }>('/api/auth/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  // Users & Discovery
  searchUsers: (q: string = '') =>
    request<{ users: SocialUser[] }>(`/api/users/search?q=${encodeURIComponent(q)}`),

  getUserProfile: (username: string) =>
    request<{ user: SocialUser }>(`/api/users/${encodeURIComponent(username)}`),

  // Friends
  getFriends: () => request<{ friends: SocialUser[] }>('/api/friends'),

  getFriendRequests: () =>
    request<{
      incoming: FriendRequest[];
      outgoing: FriendRequest[];
      count: number;
    }>('/api/friends/requests'),

  sendFriendRequest: (targetUsername: string) =>
    request<{ message: string }>('/api/friends/request', {
      method: 'POST',
      body: JSON.stringify({ targetUsername }),
    }),

  respondFriendRequest: (requestId: string, action: 'accept' | 'reject') =>
    request<{ message: string }>('/api/friends/respond', {
      method: 'POST',
      body: JSON.stringify({ requestId, action }),
    }),

  removeFriend: (friendUsername: string) =>
    request<{ message: string }>('/api/friends/remove', {
      method: 'POST',
      body: JSON.stringify({ friendUsername }),
    }),

  // Messages
  getConversations: () =>
    request<{ conversations: ConversationItem[] }>('/api/messages/conversations'),

  getMessages: (friendUsername: string) =>
    request<{ messages: ChatMessage[] }>(`/api/messages/${encodeURIComponent(friendUsername)}`),

  sendMessage: (to: string, text: string) =>
    request<{ message: ChatMessage }>('/api/messages/send', {
      method: 'POST',
      body: JSON.stringify({ to, text }),
    }),

  markMessagesRead: (from: string) =>
    request<{ success: boolean }>('/api/messages/read', {
      method: 'POST',
      body: JSON.stringify({ from }),
    }),
};
