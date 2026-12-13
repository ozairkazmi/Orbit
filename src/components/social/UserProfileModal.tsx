import React from 'react';
import { X, UserPlus, MessageCircle, Phone, Video, Check, Clock, UserMinus, ShieldCheck } from 'lucide-react';
import { SocialUser } from '../../types/social';

interface UserProfileModalProps {
  user: SocialUser | null;
  currentUser: SocialUser | null;
  isOpen: boolean;
  onClose: () => void;
  onSendFriendRequest: (username: string) => void;
  onAcceptFriendRequest: (requestId: string) => void;
  onRemoveFriend: (username: string) => void;
  onOpenChat: (user: SocialUser) => void;
  onStartCall: (user: SocialUser, type: 'audio' | 'video') => void;
}

export const UserProfileModal: React.FC<UserProfileModalProps> = ({
  user,
  currentUser,
  isOpen,
  onClose,
  onSendFriendRequest,
  onAcceptFriendRequest,
  onRemoveFriend,
  onOpenChat,
  onStartCall,
}) => {
  if (!isOpen || !user) return null;

  const isSelf = currentUser?.username.toLowerCase() === user.username.toLowerCase();
  const initials = (user.displayName || user.username)
    .split(' ')
    .map((n) => n[0])
    .join('')
    .substring(0, 2)
    .toUpperCase();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-md bg-white dark:bg-[#13161E] border border-[#EAECEF] dark:border-[#1F2430] rounded-3xl p-6 shadow-2xl relative">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close profile"
          className="absolute top-5 right-5 w-10 h-10 rounded-full flex items-center justify-center text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-white/5 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Avatar & Online Badge */}
        <div className="flex flex-col items-center text-center mb-5">
          <div className="relative mb-3">
            <div
              className={`w-20 h-20 rounded-3xl ${user.avatarColor || 'bg-indigo-600'} text-white font-bold text-2xl flex items-center justify-center shadow-lg`}
            >
              {initials}
            </div>
            <span
              className={`absolute bottom-0 right-0 w-5 h-5 rounded-full border-2 border-white dark:border-[#13161E] ${
                user.isOnline ? 'bg-emerald-500' : 'bg-gray-400'
              }`}
              title={user.isOnline ? 'Online now' : 'Offline'}
            />
          </div>

          <h3 className="text-xl font-bold text-[#111827] dark:text-[#F3F4F6]">
            {user.displayName || user.username}
          </h3>
          <span className="text-sm text-gray-500 dark:text-gray-400 font-mono mt-0.5">
            @{user.username}
          </span>

          <div className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Verified Human Account</span>
          </div>
        </div>

        {/* Bio */}
        {user.bio && (
          <p className="text-sm text-gray-700 dark:text-gray-300 text-center leading-relaxed mb-5 px-2">
            {user.bio}
          </p>
        )}

        {/* Stats */}
        <div className="grid grid-cols-2 gap-3 p-3 rounded-2xl bg-[#F8F9FA] dark:bg-[#0A0C10] border border-[#EAECEF] dark:border-[#1F2430] mb-5 text-center">
          <div>
            <span className="block text-xs text-gray-500 dark:text-gray-400">Status</span>
            <span
              className={`text-sm font-semibold ${
                user.isOnline ? 'text-emerald-600 dark:text-emerald-400' : 'text-gray-500'
              }`}
            >
              {user.isOnline ? 'Online Now' : 'Offline'}
            </span>
          </div>
          <div>
            <span className="block text-xs text-gray-500 dark:text-gray-400">Friends</span>
            <span className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
              {user.friendsCount ?? 0}
            </span>
          </div>
        </div>

        {/* Action Buttons */}
        {!isSelf && (
          <div className="space-y-2.5">
            {user.relationship === 'friends' && (
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenChat(user);
                  }}
                  className="min-h-[46px] rounded-2xl bg-[#4F46E5] hover:bg-indigo-700 text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors shadow-sm"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Chat</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onStartCall(user, 'audio');
                  }}
                  className="min-h-[46px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors shadow-sm"
                >
                  <Phone className="w-4 h-4" />
                  <span>Voice</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onStartCall(user, 'video');
                  }}
                  className="min-h-[46px] rounded-2xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors shadow-sm"
                >
                  <Video className="w-4 h-4" />
                  <span>Video</span>
                </button>
              </div>
            )}

            {user.relationship === 'none' && (
              <button
                type="button"
                onClick={() => onSendFriendRequest(user.username)}
                className="w-full min-h-[46px] rounded-2xl bg-[#4F46E5] hover:bg-indigo-700 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors shadow-sm"
              >
                <UserPlus className="w-4 h-4" />
                <span>Add Friend</span>
              </button>
            )}

            {user.relationship === 'request_sent' && (
              <div className="w-full min-h-[46px] rounded-2xl bg-gray-100 dark:bg-white/5 border border-[#EAECEF] dark:border-[#1F2430] text-gray-600 dark:text-gray-300 text-sm font-semibold flex items-center justify-center gap-2">
                <Clock className="w-4 h-4 text-[#4F46E5]" />
                <span>Friend Request Sent</span>
              </div>
            )}

            {user.relationship === 'request_received' && user.requestId && (
              <button
                type="button"
                onClick={() => onAcceptFriendRequest(user.requestId!)}
                className="w-full min-h-[46px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors shadow-sm"
              >
                <Check className="w-4 h-4" />
                <span>Accept Friend Request</span>
              </button>
            )}

            {user.relationship === 'friends' && (
              <button
                type="button"
                onClick={() => onRemoveFriend(user.username)}
                className="w-full py-2 text-xs text-rose-500 hover:underline flex items-center justify-center gap-1"
              >
                <UserMinus className="w-3.5 h-3.5" />
                <span>Remove from friends</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
