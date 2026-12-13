import React, { useState } from 'react';
import { X, Lock, User as UserIcon, Sparkles, Check, AlertCircle } from 'lucide-react';
import { api, setStoredToken } from '../../services/api';
import { SocialUser } from '../../types/social';
import { socket } from '../../services/socket';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (user: SocialUser) => void;
  initialMode?: 'login' | 'register';
}

const AVATAR_COLORS = [
  { id: 'bg-indigo-600', label: 'Indigo' },
  { id: 'bg-emerald-600', label: 'Emerald' },
  { id: 'bg-rose-600', label: 'Rose' },
  { id: 'bg-amber-600', label: 'Amber' },
  { id: 'bg-sky-600', label: 'Sky' },
  { id: 'bg-purple-600', label: 'Purple' },
  { id: 'bg-teal-600', label: 'Teal' },
  { id: 'bg-fuchsia-600', label: 'Fuchsia' },
];

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  initialMode = 'register',
}) => {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [avatarColor, setAvatarColor] = useState('bg-indigo-600');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanUsername = username.trim().toLowerCase();
    if (!cleanUsername) {
      setError('Username is required');
      return;
    }

    if (!password) {
      setError('Password is required');
      return;
    }

    if (mode === 'register') {
      if (cleanUsername.length < 3 || cleanUsername.length > 20) {
        setError('Username must be 3-20 characters');
        return;
      }
      if (!/^[a-z0-9_.]+$/.test(cleanUsername)) {
        setError('Username can only use letters, numbers, dots, and underscores');
        return;
      }
      if (password.length < 6) {
        setError('Password must be at least 6 characters');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match');
        return;
      }
    }

    setLoading(true);

    try {
      if (mode === 'register') {
        const res = await api.register({
          username: cleanUsername,
          password,
          displayName: displayName.trim() || cleanUsername,
          bio: bio.trim(),
          avatarColor,
        });
        setStoredToken(res.token);
        socket.connect();
        onSuccess(res.user);
        onClose();
      } else {
        const res = await api.login({
          username: cleanUsername,
          password,
        });
        setStoredToken(res.token);
        socket.connect();
        onSuccess(res.user);
        onClose();
      }
    } catch (err: any) {
      setError(err.message || 'Authentication failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="w-full max-w-md bg-white dark:bg-[#13161E] border border-[#EAECEF] dark:border-[#1F2430] rounded-3xl p-6 shadow-2xl relative">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close dialog"
          className="absolute top-5 right-5 w-10 h-10 rounded-full flex items-center justify-center text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-white/5 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Brand Header */}
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-2xl bg-[#4F46E5] flex items-center justify-center text-white font-bold text-lg">
            O
          </div>
          <div>
            <h2 className="text-xl font-bold tracking-tight text-[#111827] dark:text-[#F3F4F6]">
              {mode === 'register' ? 'Join ORBIT' : 'Welcome Back'}
            </h2>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {mode === 'register'
                ? 'Only username & password required. Real people only.'
                : 'Log in to your ORBIT account.'}
            </p>
          </div>
        </div>

        {/* Mode Selector Tabs */}
        <div className="grid grid-cols-2 p-1 rounded-2xl bg-[#F8F9FA] dark:bg-[#0A0C10] border border-[#EAECEF] dark:border-[#1F2430] mb-5">
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`min-h-[42px] rounded-xl text-xs font-semibold transition-all ${
              mode === 'register'
                ? 'bg-white dark:bg-[#13161E] text-[#4F46E5] dark:text-indigo-400 shadow-xs'
                : 'text-gray-600 dark:text-gray-400'
            }`}
          >
            Create Account
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`min-h-[42px] rounded-xl text-xs font-semibold transition-all ${
              mode === 'login'
                ? 'bg-white dark:bg-[#13161E] text-[#4F46E5] dark:text-indigo-400 shadow-xs'
                : 'text-gray-600 dark:text-gray-400'
            }`}
          >
            Sign In
          </button>
        </div>

        {/* Error Feedback */}
        {error && (
          <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Username Input */}
          <div>
            <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1.5">
              Unique Username *
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 font-mono text-sm">
                @
              </span>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, ''))}
                placeholder="yourname"
                className="w-full min-h-[46px] pl-9 pr-4 rounded-xl bg-[#F8F9FA] dark:bg-[#0A0C10] border border-[#EAECEF] dark:border-[#1F2430] text-sm text-[#111827] dark:text-[#F3F4F6] focus:outline-none focus:border-[#4F46E5]"
              />
            </div>
            {mode === 'register' && (
              <span className="text-[11px] text-gray-400 mt-1 block">
                Lowercase letters, numbers, dot or underscore (3-20 chars).
              </span>
            )}
          </div>

          {/* Registration optional fields */}
          {mode === 'register' && (
            <>
              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1.5">
                  Display Name
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="e.g. Alex Rivera"
                    className="w-full min-h-[46px] pl-10 pr-4 rounded-xl bg-[#F8F9FA] dark:bg-[#0A0C10] border border-[#EAECEF] dark:border-[#1F2430] text-sm text-[#111827] dark:text-[#F3F4F6] focus:outline-none focus:border-[#4F46E5]"
                  />
                </div>
              </div>

              {/* Avatar Color Picker */}
              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1.5">
                  Profile Avatar Color
                </label>
                <div className="flex items-center gap-2 flex-wrap">
                  {AVATAR_COLORS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setAvatarColor(c.id)}
                      className={`w-8 h-8 rounded-full ${c.id} flex items-center justify-center transition-transform ${
                        avatarColor === c.id
                          ? 'ring-2 ring-offset-2 ring-[#4F46E5] scale-110'
                          : 'opacity-80 hover:opacity-100'
                      }`}
                    >
                      {avatarColor === c.id && <Check className="w-4 h-4 text-white" />}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1.5">
                  Short Bio
                </label>
                <textarea
                  rows={2}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="What are you building or exploring?"
                  className="w-full p-3 rounded-xl bg-[#F8F9FA] dark:bg-[#0A0C10] border border-[#EAECEF] dark:border-[#1F2430] text-sm text-[#111827] dark:text-[#F3F4F6] focus:outline-none focus:border-[#4F46E5]"
                />
              </div>
            </>
          )}

          {/* Password Input */}
          <div>
            <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1.5">
              Password *
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'register' ? 'At least 6 characters' : 'Enter your password'}
                className="w-full min-h-[46px] pl-10 pr-4 rounded-xl bg-[#F8F9FA] dark:bg-[#0A0C10] border border-[#EAECEF] dark:border-[#1F2430] text-sm text-[#111827] dark:text-[#F3F4F6] focus:outline-none focus:border-[#4F46E5]"
              />
            </div>
          </div>

          {/* Confirm Password (register only) */}
          {mode === 'register' && (
            <div>
              <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1.5">
                Confirm Password *
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repeat your password"
                  className="w-full min-h-[46px] pl-10 pr-4 rounded-xl bg-[#F8F9FA] dark:bg-[#0A0C10] border border-[#EAECEF] dark:border-[#1F2430] text-sm text-[#111827] dark:text-[#F3F4F6] focus:outline-none focus:border-[#4F46E5]"
                />
              </div>
            </div>
          )}

          {/* Submit Button */}
          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[48px] rounded-2xl bg-[#4F46E5] hover:bg-indigo-700 disabled:opacity-60 text-white font-semibold text-sm transition-all shadow-md flex items-center justify-center gap-2 mt-2"
          >
            {loading ? (
              <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            ) : mode === 'register' ? (
              <>
                <Sparkles className="w-4 h-4" />
                <span>Create Account</span>
              </>
            ) : (
              <span>Sign In</span>
            )}
          </button>
        </form>
      </div>
    </div>
  );
};
