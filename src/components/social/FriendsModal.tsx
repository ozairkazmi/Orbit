import React, { useState, useEffect } from 'react';
import {
  X,
  Search,
  UserPlus,
  Users,
  Clock,
  Check,
  MessageCircle,
  Phone,
  Video,
  UserMinus,
  Sparkles,
  AlertCircle
} from 'lucide-react';
import { SocialUser, FriendRequest } from '../../types/social';
import { api } from '../../services/api';

interface FriendsModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: SocialUser | null;
  onOpenChat: (user: SocialUser) => void;
  onStartCall: (user: SocialUser, type: 'audio' | 'video') => void;
  onViewProfile: (user: SocialUser) => void;
  onToast: (msg: string) => void;
  initialTab?: 'friends' | 'find' | 'requests';
}

export const FriendsModal: React.FC<FriendsModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  onOpenChat,
  onStartCall,
  onViewProfile,
  onToast,
  initialTab = 'friends',
}) => {
  const [tab, setTab] = useState<'friends' | 'find' | 'requests'>(initialTab);
  const [friends, setFriends] = useState<SocialUser[]>([]);
  const [incoming, setIncoming] = useState<FriendRequest[]>([]);
  const [outgoing, setOutgoing] = useState<FriendRequest[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SocialUser[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (isOpen && currentUser) {
      loadData();
    }
  }, [isOpen, currentUser]);

  useEffect(() => {
    if (tab === 'find') {
      handleSearch(searchQuery);
    }
  }, [tab, searchQuery]);

  const loadData = async () => {
    try {
      setLoading(true);
      const [fRes, rRes] = await Promise.all([
        api.getFriends(),
        api.getFriendRequests(),
      ]);
      setFriends(fRes.friends);
      setIncoming(rRes.incoming);
      setOutgoing(rRes.outgoing);
    } catch (err: any) {
      console.error('Failed to load friends data:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleSearch = async (query: string) => {
    try {
      const res = await api.searchUsers(query);
      setSearchResults(res.users);
    } catch (err) {
      console.error('User search failed:', err);
    }
  };

  const handleSendRequest = async (username: string) => {
    try {
      await api.sendFriendRequest(username);
      onToast(`Friend request sent to @${username}`);
      loadData();
      handleSearch(searchQuery);
    } catch (err: any) {
      onToast(err.message || 'Failed to send request');
    }
  };

  const handleRespondRequest = async (requestId: string, action: 'accept' | 'reject') => {
    try {
      await api.respondFriendRequest(requestId, action);
      onToast(action === 'accept' ? 'Friend request accepted!' : 'Friend request declined');
      loadData();
    } catch (err: any) {
      onToast(err.message || 'Failed to process request');
    }
  };

  const handleRemoveFriend = async (username: string) => {
    if (!confirm(`Remove @${username} from your friends?`)) return;
    try {
      await api.removeFriend(username);
      onToast(`Removed @${username} from friends`);
      loadData();
    } catch (err: any) {
      onToast(err.message || 'Failed to remove friend');
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-xl bg-white dark:bg-[#13161E] border border-[#EAECEF] dark:border-[#1F2430] rounded-3xl p-5 sm:p-6 shadow-2xl max-h-[88dvh] flex flex-col relative">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-[#EAECEF] dark:border-[#1F2430]">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-[#4F46E5]" />
            <h2 className="text-lg font-bold text-[#111827] dark:text-[#F3F4F6]">
              Social & Friends
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-10 h-10 rounded-full flex items-center justify-center text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-white/5"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 3 Tabs */}
        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-[#F8F9FA] dark:bg-[#0A0C10] border border-[#EAECEF] dark:border-[#1F2430] my-4">
          <button
            type="button"
            onClick={() => setTab('friends')}
            className={`min-h-[42px] px-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
              tab === 'friends'
                ? 'bg-white dark:bg-[#13161E] text-[#4F46E5] dark:text-indigo-400 shadow-xs'
                : 'text-gray-600 dark:text-gray-400'
            }`}
          >
            <span>Friends</span>
            <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300">
              {friends.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setTab('find')}
            className={`min-h-[42px] px-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
              tab === 'find'
                ? 'bg-white dark:bg-[#13161E] text-[#4F46E5] dark:text-indigo-400 shadow-xs'
                : 'text-gray-600 dark:text-gray-400'
            }`}
          >
            <Search className="w-3.5 h-3.5" />
            <span>Discover</span>
          </button>

          <button
            type="button"
            onClick={() => setTab('requests')}
            className={`min-h-[42px] px-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all relative ${
              tab === 'requests'
                ? 'bg-white dark:bg-[#13161E] text-[#4F46E5] dark:text-indigo-400 shadow-xs'
                : 'text-gray-600 dark:text-gray-400'
            }`}
          >
            <span>Requests</span>
            {incoming.length > 0 && (
              <span className="w-2 h-2 rounded-full bg-[#F43F5E] animate-pulse" />
            )}
            <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-300">
              {incoming.length}
            </span>
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto space-y-3 pr-1">
          {/* TAB 1: FRIENDS LIST */}
          {tab === 'friends' && (
            <>
              {friends.length === 0 ? (
                <div className="p-8 text-center space-y-3">
                  <div className="w-14 h-14 rounded-3xl bg-[#F8F9FA] dark:bg-[#0A0C10] border border-[#EAECEF] dark:border-[#1F2430] flex items-center justify-center text-[#4F46E5] mx-auto text-xl">
                    <Users className="w-7 h-7" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-[#111827] dark:text-[#F3F4F6]">
                      No friends added yet
                    </h3>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 max-w-xs mx-auto">
                      Search for real registered users in the Discover tab to connect, chat and call!
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab('find')}
                    className="min-h-[42px] px-4 rounded-xl bg-[#4F46E5] text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm"
                  >
                    <Search className="w-3.5 h-3.5" />
                    <span>Find Real Users</span>
                  </button>
                </div>
              ) : (
                friends.map((friend) => (
                  <div
                    key={friend.id}
                    className="p-3.5 rounded-2xl bg-white dark:bg-[#0A0C10] border border-[#EAECEF] dark:border-[#1F2430] flex items-center justify-between gap-3 hover:border-gray-300 dark:hover:border-gray-700 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onViewProfile(friend)}
                      className="flex items-center gap-3 text-left min-w-0 flex-1"
                    >
                      <div className="relative shrink-0">
                        <div
                          className={`w-11 h-11 rounded-2xl ${friend.avatarColor || 'bg-indigo-600'} text-white font-bold text-sm flex items-center justify-center`}
                        >
                          {(friend.displayName || friend.username).substring(0, 2).toUpperCase()}
                        </div>
                        <span
                          className={`absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full border-2 border-white dark:border-[#0A0C10] ${
                            friend.isOnline ? 'bg-emerald-500' : 'bg-gray-400'
                          }`}
                        />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-bold text-[#111827] dark:text-[#F3F4F6] truncate">
                            {friend.displayName || friend.username}
                          </span>
                        </div>
                        <div className="text-xs text-gray-500 dark:text-gray-400 truncate font-mono">
                          @{friend.username}
                        </div>
                        {friend.lastMessage && (
                          <p className="text-xs text-gray-600 dark:text-gray-400 truncate mt-0.5 italic">
                            “{friend.lastMessage}”
                          </p>
                        )}
                      </div>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenChat(friend);
                        }}
                        aria-label="Message"
                        title="Chat"
                        className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-[#4F46E5] dark:text-indigo-400 flex items-center justify-center hover:bg-indigo-100 transition-colors"
                      >
                        <MessageCircle className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onStartCall(friend, 'audio');
                        }}
                        aria-label="Voice Call"
                        title="Voice Call"
                        className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center hover:bg-emerald-100 transition-colors"
                      >
                        <Phone className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onStartCall(friend, 'video');
                        }}
                        aria-label="Video Call"
                        title="Video Call"
                        className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center hover:bg-rose-100 transition-colors"
                      >
                        <Video className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </>
          )}

          {/* TAB 2: DISCOVER REAL USERS */}
          {tab === 'find' && (
            <div className="space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by @username or display name..."
                  className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-[#F8F9FA] dark:bg-[#0A0C10] border border-[#EAECEF] dark:border-[#1F2430] text-sm text-[#111827] dark:text-[#F3F4F6] focus:outline-none focus:border-[#4F46E5]"
                />
              </div>

              {searchResults.length === 0 ? (
                <div className="p-8 text-center space-y-2">
                  <p className="text-sm font-semibold text-gray-600 dark:text-gray-300">
                    {searchQuery
                      ? `No registered users found matching "${searchQuery}"`
                      : 'No other registered human accounts on ORBIT yet.'}
                  </p>
                  <p className="text-xs text-gray-500 dark:text-gray-400 max-w-sm mx-auto">
                    Every profile is a real person. Open another browser tab or share this app to create a second account and test connections!
                  </p>
                </div>
              ) : (
                searchResults.map((user) => (
                  <div
                    key={user.id}
                    className="p-3.5 rounded-2xl bg-white dark:bg-[#0A0C10] border border-[#EAECEF] dark:border-[#1F2430] flex items-center justify-between gap-3"
                  >
                    <button
                      type="button"
                      onClick={() => onViewProfile(user)}
                      className="flex items-center gap-3 text-left min-w-0"
                    >
                      <div className="relative shrink-0">
                        <div
                          className={`w-10 h-10 rounded-2xl ${user.avatarColor || 'bg-indigo-600'} text-white font-bold text-xs flex items-center justify-center`}
                        >
                          {(user.displayName || user.username).substring(0, 2).toUpperCase()}
                        </div>
                        <span
                          className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-white dark:border-[#0A0C10] ${
                            user.isOnline ? 'bg-emerald-500' : 'bg-gray-400'
                          }`}
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#111827] dark:text-[#F3F4F6] truncate">
                          {user.displayName || user.username}
                        </div>
                        <div className="text-xs text-gray-500 dark:text-gray-400 font-mono truncate">
                          @{user.username}
                        </div>
                      </div>
                    </button>

                    <div className="shrink-0">
                      {user.relationship === 'friends' && (
                        <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-semibold">
                          <Check className="w-3.5 h-3.5" />
                          <span>Friends</span>
                        </span>
                      )}

                      {user.relationship === 'request_sent' && (
                        <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-gray-100 dark:bg-white/5 text-gray-500 text-xs font-semibold">
                          <Clock className="w-3.5 h-3.5" />
                          <span>Pending</span>
                        </span>
                      )}

                      {user.relationship === 'request_received' && user.requestId && (
                        <button
                          type="button"
                          onClick={() => handleRespondRequest(user.requestId!, 'accept')}
                          className="min-h-[38px] px-3.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors shadow-xs"
                        >
                          Accept
                        </button>
                      )}

                      {user.relationship === 'none' && (
                        <button
                          type="button"
                          onClick={() => handleSendRequest(user.username)}
                          className="min-h-[38px] px-3.5 rounded-xl bg-[#4F46E5] text-white text-xs font-semibold hover:bg-indigo-700 transition-colors flex items-center gap-1.5 shadow-xs"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          <span>Add Friend</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 3: REQUESTS */}
          {tab === 'requests' && (
            <div className="space-y-4">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-2">
                  Incoming Friend Requests ({incoming.length})
                </h3>
                {incoming.length === 0 ? (
                  <p className="text-xs text-gray-400 py-3 italic">
                    No pending incoming requests.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {incoming.map((req) => (
                      <div
                        key={req.id}
                        className="p-3.5 rounded-2xl bg-white dark:bg-[#0A0C10] border border-[#EAECEF] dark:border-[#1F2430] flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-10 h-10 rounded-2xl ${req.sender?.avatarColor || 'bg-indigo-600'} text-white font-bold text-xs flex items-center justify-center shrink-0`}
                          >
                            {(req.sender?.displayName || req.sender?.username || 'U')
                              .substring(0, 2)
                              .toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-[#111827] dark:text-[#F3F4F6] truncate">
                              {req.sender?.displayName || req.sender?.username}
                            </div>
                            <div className="text-xs text-gray-500 dark:text-gray-400 font-mono">
                              @{req.sender?.username}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleRespondRequest(req.id, 'accept')}
                            className="min-h-[36px] px-3.5 rounded-xl bg-[#10B981] hover:bg-emerald-600 text-white text-xs font-semibold transition-colors"
                          >
                            Accept
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRespondRequest(req.id, 'reject')}
                            className="min-h-[36px] px-3 rounded-xl border border-gray-300 dark:border-gray-700 text-xs font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/5"
                          >
                            Decline
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {outgoing.length > 0 && (
                <div className="pt-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-2">
                    Sent Requests ({outgoing.length})
                  </h3>
                  <div className="space-y-2">
                    {outgoing.map((req) => (
                      <div
                        key={req.id}
                        className="p-3 rounded-xl bg-gray-50 dark:bg-white/5 border border-[#EAECEF] dark:border-[#1F2430] flex items-center justify-between text-xs text-gray-600 dark:text-gray-300"
                      >
                        <span className="font-mono">@{req.recipient?.username}</span>
                        <span className="text-gray-400">Waiting for response...</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
