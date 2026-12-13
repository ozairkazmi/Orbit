import React, { useState, useEffect, useRef } from 'react';
import { X, Send, Phone, Video, Check, CheckCheck, Clock } from 'lucide-react';
import { SocialUser, ChatMessage } from '../../types/social';
import { api } from '../../services/api';
import { socket } from '../../services/socket';
import { playMessageSound } from '../../services/webrtc';

interface ChatModalProps {
  friend: SocialUser | null;
  currentUser: SocialUser | null;
  isOpen: boolean;
  onClose: () => void;
  onStartCall: (friend: SocialUser, type: 'audio' | 'video') => void;
}

export const ChatModal: React.FC<ChatModalProps> = ({
  friend,
  currentUser,
  isOpen,
  onClose,
  onStartCall,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (isOpen && friend) {
      loadMessages();
    }
  }, [isOpen, friend?.username]);

  // Real-time incoming message listener
  useEffect(() => {
    if (!isOpen || !friend) return;

    const cleanup = socket.on('message:new', (event: any) => {
      const msg: ChatMessage = event.payload;
      if (
        (msg.from.toLowerCase() === friend.username.toLowerCase() &&
          msg.to.toLowerCase() === currentUser?.username.toLowerCase()) ||
        (msg.from.toLowerCase() === currentUser?.username.toLowerCase() &&
          msg.to.toLowerCase() === friend.username.toLowerCase())
      ) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === msg.id)) return prev;
          return [...prev, msg];
        });
        playMessageSound();
        // Mark read
        api.markMessagesRead(friend.username).catch(() => {});
      }
    });

    return () => {
      cleanup();
    };
  }, [isOpen, friend?.username, currentUser?.username]);

  // Auto-scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const loadMessages = async () => {
    if (!friend) return;
    try {
      setLoading(true);
      const res = await api.getMessages(friend.username);
      setMessages(res.messages);
    } catch (err) {
      console.error('Failed to load messages:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || !friend || !currentUser) return;

    const text = input.trim();
    setInput('');

    // Optimistic message
    const tempId = `temp-${Date.now()}`;
    const optimisticMsg: ChatMessage = {
      id: tempId,
      from: currentUser.username,
      to: friend.username,
      text,
      createdAt: new Date().toISOString(),
      read: false,
    };
    setMessages((prev) => [...prev, optimisticMsg]);
    playMessageSound();

    try {
      const res = await api.sendMessage(friend.username, text);
      setMessages((prev) =>
        prev.map((m) => (m.id === tempId ? res.message : m))
      );
    } catch (err: any) {
      console.error('Failed to send message:', err);
      // Remove or mark failed
    }
  };

  const formatTime = (iso: string) => {
    try {
      const d = new Date(iso);
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  };

  if (!isOpen || !friend) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-2 sm:p-4">
      <div className="w-full max-w-xl h-[85dvh] max-h-[700px] bg-white dark:bg-[#13161E] border border-[#EAECEF] dark:border-[#1F2430] rounded-3xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#EAECEF] dark:border-[#1F2430] flex items-center justify-between bg-[#F8F9FA]/80 dark:bg-[#0A0C10]/80 backdrop-blur-md">
          <div className="flex items-center gap-3 min-w-0">
            <div className="relative shrink-0">
              <div
                className={`w-10 h-10 rounded-2xl ${friend.avatarColor || 'bg-indigo-600'} text-white font-bold text-sm flex items-center justify-center`}
              >
                {(friend.displayName || friend.username).substring(0, 2).toUpperCase()}
              </div>
              <span
                className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-white dark:border-[#13161E] ${
                  friend.isOnline ? 'bg-emerald-500' : 'bg-gray-400'
                }`}
              />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[#111827] dark:text-[#F3F4F6] truncate">
                {friend.displayName || friend.username}
              </h3>
              <span className="text-xs text-gray-500 dark:text-gray-400 font-mono">
                @{friend.username} • {friend.isOnline ? 'Online' : 'Offline'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onStartCall(friend, 'audio')}
              aria-label="Start voice call"
              title="Voice Call"
              className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center hover:bg-emerald-100 transition-colors"
            >
              <Phone className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => onStartCall(friend, 'video')}
              aria-label="Start video call"
              title="Video Call"
              className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center hover:bg-rose-100 transition-colors"
            >
              <Video className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close chat"
              className="w-10 h-10 rounded-xl flex items-center justify-center text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-white/5"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Message Stream */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F8F9FA]/40 dark:bg-[#0A0C10]/40">
          {loading && messages.length === 0 ? (
            <div className="flex items-center justify-center h-full text-xs text-gray-400">
              Loading conversation...
            </div>
          ) : messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center p-6 space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 text-[#4F46E5] flex items-center justify-center">
                <Check className="w-6 h-6" />
              </div>
              <p className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
                You and @{friend.username} are connected!
              </p>
              <p className="text-xs text-gray-500 dark:text-gray-400 max-w-xs">
                Private end-to-end messaging and WebRTC voice & video calls are active.
              </p>
            </div>
          ) : (
            messages.map((m) => {
              const isMe = m.from.toLowerCase() === currentUser?.username.toLowerCase();
              return (
                <div
                  key={m.id}
                  className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[78%] px-4 py-2.5 rounded-2xl text-sm leading-relaxed ${
                      isMe
                        ? 'bg-[#4F46E5] text-white rounded-br-xs shadow-xs'
                        : 'bg-white dark:bg-[#1E2330] text-[#111827] dark:text-[#F3F4F6] border border-[#EAECEF] dark:border-[#272E3E] rounded-bl-xs shadow-xs'
                    }`}
                  >
                    <p className="whitespace-pre-wrap break-words">{m.text}</p>
                  </div>

                  <div className="flex items-center gap-1 text-[10px] text-gray-400 mt-1 px-1">
                    <span>{formatTime(m.createdAt)}</span>
                    {isMe && (
                      <span>
                        {m.read ? (
                          <CheckCheck className="w-3 h-3 text-[#4F46E5] dark:text-indigo-400 inline" />
                        ) : (
                          <Check className="w-3 h-3 inline" />
                        )}
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Message Input Footer */}
        <form
          onSubmit={handleSend}
          className="p-3 border-t border-[#EAECEF] dark:border-[#1F2430] bg-white dark:bg-[#13161E] flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={`Message @${friend.username}...`}
            className="flex-1 min-h-[46px] px-4 rounded-xl bg-[#F8F9FA] dark:bg-[#0A0C10] border border-[#EAECEF] dark:border-[#1F2430] text-sm text-[#111827] dark:text-[#F3F4F6] focus:outline-none focus:border-[#4F46E5]"
          />
          <button
            type="submit"
            disabled={!input.trim()}
            aria-label="Send message"
            className="w-12 h-11 rounded-xl bg-[#4F46E5] hover:bg-indigo-700 disabled:opacity-40 text-white flex items-center justify-center transition-colors shrink-0 shadow-sm"
          >
            <Send className="w-4 h-4 ml-0.5" />
          </button>
        </form>
      </div>
    </div>
  );
};
