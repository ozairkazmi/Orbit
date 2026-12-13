import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Home,
  Flame,
  Plus,
  Compass,
  User,
  Bell,
  Sun,
  Moon,
  Heart,
  MessageCircle,
  GitBranch,
  Bookmark,
  MoreHorizontal,
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize2,
  X,
  Check,
  Clock,
  Sparkles,
  Search,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
  Video,
  BarChart2,
  Users,
  Send,
  Share2,
  Flag,
  EyeOff,
  Copy,
  Edit3,
  ExternalLink,
  CheckCircle2,
  Layers,
  Zap,
  Database,
  Code2,
  Sliders,
  LogIn,
  LogOut,
  Phone,
  ShieldCheck
} from 'lucide-react';
import { SocialUser, CallType, CallStatus } from './types/social';
import { api, getStoredToken, clearStoredToken } from './services/api';
import { socket } from './services/socket';
import { AuthModal } from './components/social/AuthModal';
import { FriendsModal } from './components/social/FriendsModal';
import { ChatModal } from './components/social/ChatModal';
import { CallModal } from './components/social/CallModal';
import { UserProfileModal } from './components/social/UserProfileModal';

// ============================================================================
// 1. SUPABASE-READY TYPESCRIPT MODELS (/src/types/orbit.ts equivalent)
// ============================================================================

export type MediaType = 'image' | 'video' | 'canvas-loop';

export interface MediaItem {
  id: string;
  type: MediaType;
  url: string;
  aspectRatio?: '16:9' | '4:3' | '1:1' | '9:16';
  caption?: string;
  canvasPreset?: 'nebula' | 'waves' | 'grid';
}

export interface UserProfile {
  id: string;
  name: string;
  handle: string;
  avatarColor: string;
  initials: string;
  bio: string;
  skills: string[];
  collaborationsCompleted: number;
  streakWeeks: number[]; // 84 days (12 weeks) intensity 0-4
}

export interface OrbitCommunity {
  id: string;
  slug: string;
  name: string;
  icon: string;
  description: string;
  memberCount: number;
  activeNow: number;
  isJoined: boolean;
  accentColor: string;
  pinnedResources: { title: string; url: string; tag: string }[];
}

export interface OpenLoopMeta {
  status: 'OPEN' | 'IN_PROGRESS' | 'COMPLETED';
  goal: string;
  estimate: '15m' | '1h' | 'Weekend';
  skills: string[];
  participants: string[];
  maxParticipants: number;
  isJoined?: boolean;
}

export interface PollOption {
  id: string;
  text: string;
  votes: number;
}

export interface PollMeta {
  question: string;
  options: PollOption[];
  votedOptionId?: string;
  voterNote?: string;
}

export interface CommentItem {
  id: string;
  author: Pick<UserProfile, 'name' | 'handle' | 'initials' | 'avatarColor'>;
  text: string;
  createdAt: string;
}

export interface Post {
  id: string;
  type: 'media' | 'open-loop' | 'poll' | 'spark';
  author: Pick<UserProfile, 'id' | 'name' | 'handle' | 'initials' | 'avatarColor'>;
  orbitSlug?: string;
  orbitName?: string;
  createdAt: string;
  content: string;
  media?: MediaItem[];
  openLoop?: OpenLoopMeta;
  poll?: PollMeta;
  remixedFrom?: {
    handle: string;
    postId: string;
  };
  likes: number;
  isLiked: boolean;
  isBookmarked: boolean;
  comments: CommentItem[];
}

export interface PulseSprint {
  id: string;
  title: string;
  hostHandle: string;
  participantsCount: number;
  remainingSeconds: number;
  isJoined: boolean;
}

// ============================================================================
// 2. SUPABASE SCHEMA & ENV BLUEPRINT (Phase 2 Reference Modal/Drawer)
// ============================================================================

const SUPABASE_SCHEMA_SQL = `-- ORBIT Phase 2: Supabase Postgres & Storage Schema
-- Buckets: 'orbit-images', 'orbit-videos', 'orbit-sparks'

create table public.profiles (
  id uuid references auth.users on delete cascade primary key,
  handle text unique not null,
  full_name text not null,
  bio text,
  skills text[] default '{}',
  collaborations_completed int default 0,
  created_at timestamptz default now()
);

create table public.orbits (
  id uuid default gen_random_uuid() primary key,
  slug text unique not null,
  name text not null,
  icon text not null,
  description text,
  pinned_capsule jsonb default '[]'::jsonb,
  created_at timestamptz default now()
);

create table public.orbit_members (
  orbit_id uuid references public.orbits on delete cascade,
  user_id uuid references public.profiles on delete cascade,
  joined_at timestamptz default now(),
  primary key (orbit_id, user_id)
);

create table public.posts (
  id uuid default gen_random_uuid() primary key,
  author_id uuid references public.profiles on delete cascade not null,
  orbit_id uuid references public.orbits on delete set null,
  post_type text check (post_type in ('media', 'open-loop', 'poll', 'spark')) not null,
  content text not null,
  remixed_from_id uuid references public.posts on delete set null,
  loop_status text check (loop_status in ('OPEN', 'IN_PROGRESS', 'COMPLETED')),
  loop_estimate text check (loop_estimate in ('15m', '1h', 'Weekend')),
  loop_skills text[] default '{}',
  created_at timestamptz default now()
);

create table public.post_media (
  id uuid default gen_random_uuid() primary key,
  post_id uuid references public.posts on delete cascade not null,
  storage_bucket text not null,
  storage_path text not null,
  media_type text check (media_type in ('image', 'video')) not null,
  aspect_ratio text default '16:9',
  sort_order int default 0
);

create table public.open_loop_participants (
  post_id uuid references public.posts on delete cascade,
  user_id uuid references public.profiles on delete cascade,
  joined_at timestamptz default now(),
  primary key (post_id, user_id)
);

create table public.pulse_sprints (
  id uuid default gen_random_uuid() primary key,
  title text not null,
  host_id uuid references public.profiles on delete cascade,
  ends_at timestamptz not null,
  created_at timestamptz default now()
);

create table public.poll_options (
  id uuid default gen_random_uuid() primary key,
  post_id uuid references public.posts on delete cascade not null,
  option_text text not null
);

create table public.poll_votes (
  option_id uuid references public.poll_options on delete cascade,
  user_id uuid references public.profiles on delete cascade,
  voter_note text,
  primary key (option_id, user_id)
);

create table public.likes (
  post_id uuid references public.posts on delete cascade,
  user_id uuid references public.profiles on delete cascade,
  primary key (post_id, user_id)
);

create table public.comments (
  id uuid default gen_random_uuid() primary key,
  post_id uuid references public.posts on delete cascade not null,
  author_id uuid references public.profiles on delete cascade not null,
  body text not null,
  created_at timestamptz default now()
);`;

// ============================================================================
// 3. DATA LAYER & MOCK SEED (/src/lib/data/ equivalent)
// ============================================================================

const INITIAL_USER: UserProfile = {
  id: 'u-me',
  name: 'Aarav Nair',
  handle: '@aarav.design',
  avatarColor: 'bg-indigo-600',
  initials: 'AN',
  bio: 'Product engineer & spatial interface designer. Building calm software tools and tactile hardware prototypes.',
  skills: ['TypeScript', 'Next.js', 'Figma', 'WebAudio', 'Shader Art'],
  collaborationsCompleted: 14,
  streakWeeks: Array.from({ length: 84 }, (_, i) => {
    if (i % 7 === 0 || i % 11 === 0) return 0;
    if (i % 5 === 0) return 4;
    if (i % 3 === 0) return 3;
    if (i % 2 === 0) return 2;
    return 1;
  }),
};

const INITIAL_ORBITS: OrbitCommunity[] = [
  {
    id: 'orb-1',
    slug: 'design-systems',
    name: 'Design Systems',
    icon: '✦',
    description: 'Token architecture, accessible primitives, and calm interface craft.',
    memberCount: 2840,
    activeNow: 42,
    isJoined: true,
    accentColor: '#4F46E5',
    pinnedResources: [
      { title: 'ORBIT 44px Touch Target Spec v2.4', url: '#spec', tag: 'Guide' },
      { title: 'Alabaster & Charcoal Contrast Matrix', url: '#tokens', tag: 'Tokens' },
      { title: 'Weekly Critique Thread (Thursdays)', url: '#critique', tag: 'Ritual' },
    ],
  },
  {
    id: 'orb-2',
    slug: 'indie-builders',
    name: 'Indie Builders',
    icon: '⚡',
    description: 'Shipping micro-SaaS, local-first apps, and weekend hardware experiments.',
    memberCount: 4190,
    activeNow: 89,
    isJoined: true,
    accentColor: '#10B981',
    pinnedResources: [
      { title: 'Zero-Bloat Launch Checklist', url: '#launch', tag: 'Playbook' },
      { title: 'Supabase Edge Functions Starter', url: '#supabase', tag: 'Repo' },
    ],
  },
  {
    id: 'orb-3',
    slug: 'creative-coding',
    name: 'Creative Coding',
    icon: '◈',
    description: 'GLSL shaders, procedural audio, and interactive HTML5 canvas studies.',
    memberCount: 1620,
    activeNow: 27,
    isJoined: false,
    accentColor: '#F43F5E',
    pinnedResources: [
      { title: '60fps Mobile Canvas Optimization', url: '#perf', tag: 'Article' },
      { title: 'Generative Palette Sandbox', url: '#palette', tag: 'Tool' },
    ],
  },
  {
    id: 'orb-4',
    slug: 'sound-synthesis',
    name: 'Sound & Synths',
    icon: '∿',
    description: 'WebAudio DSP, field recordings, and tactile pocket synthesizers.',
    memberCount: 980,
    activeNow: 15,
    isJoined: false,
    accentColor: '#8B5CF6',
    pinnedResources: [
      { title: 'Ambient Field Pack — Monsoon Rain', url: '#audio', tag: 'Pack' },
    ],
  },
];

const INITIAL_PULSES: PulseSprint[] = [
  {
    id: 'pulse-1',
    title: 'Silent UI Polish Sprint',
    hostHandle: '@maya.ui',
    participantsCount: 18,
    remainingSeconds: 1142, // ~19 mins
    isJoined: false,
  },
  {
    id: 'pulse-2',
    title: 'Ship Landing Page Copy',
    hostHandle: '@devon_builds',
    participantsCount: 9,
    remainingSeconds: 685,
    isJoined: false,
  },
  {
    id: 'pulse-3',
    title: 'Shader & Motion Study',
    hostHandle: '@sora.glsl',
    participantsCount: 12,
    remainingSeconds: 1490,
    isJoined: false,
  },
];

const INITIAL_POSTS: Post[] = [
  {
    id: 'post-1',
    type: 'open-loop',
    author: {
      id: 'u-2',
      name: 'Maya Lin',
      handle: '@maya.ui',
      initials: 'ML',
      avatarColor: 'bg-emerald-600',
    },
    orbitSlug: 'design-systems',
    orbitName: 'Design Systems',
    createdAt: '18m ago',
    content:
      'Refining the bottom-sheet gesture physics for tablet split-screen viewports. Looking for someone comfortable with spring damping curves to test on Android Chrome.',
    openLoop: {
      status: 'OPEN',
      goal: 'Validate touch-drag velocity threshold & backdrop blur performance on Android tablets',
      estimate: '1h',
      skills: ['TypeScript', 'Touch Events', 'CSS Motion'],
      participants: ['@maya.ui', '@kiran.dev'],
      maxParticipants: 4,
      isJoined: false,
    },
    likes: 34,
    isLiked: false,
    isBookmarked: false,
    comments: [
      {
        id: 'c-1',
        author: {
          name: 'Kiran Rao',
          handle: '@kiran.dev',
          initials: 'KR',
          avatarColor: 'bg-sky-600',
        },
        text: 'Testing on a Galaxy Tab S9 right now—velocity threshold at 0.45 feels super natural.',
        createdAt: '11m ago',
      },
    ],
  },
  {
    id: 'post-2',
    type: 'media',
    author: {
      id: 'u-3',
      name: 'Sora Takahashi',
      handle: '@sora.glsl',
      initials: 'ST',
      avatarColor: 'bg-rose-600',
    },
    orbitSlug: 'creative-coding',
    orbitName: 'Creative Coding',
    createdAt: '1h ago',
    content:
      'Two studies from this morning’s silent sprint: procedural wave interference in pure HTML5 canvas and a minimalist tactile dial layout. Swipe to inspect both.',
    media: [
      {
        id: 'm-1',
        type: 'canvas-loop',
        url: '',
        aspectRatio: '16:9',
        canvasPreset: 'nebula',
        caption: 'Study 01 — Harmonic Orbital Drift (60fps)',
      },
      {
        id: 'm-2',
        type: 'canvas-loop',
        url: '',
        aspectRatio: '16:9',
        canvasPreset: 'waves',
        caption: 'Study 02 — Low-Frequency Phase Grid',
      },
    ],
    likes: 89,
    isLiked: true,
    isBookmarked: true,
    comments: [
      {
        id: 'c-2',
        author: {
          name: 'Elena Vance',
          handle: '@elena.v',
          initials: 'EV',
          avatarColor: 'bg-amber-600',
        },
        text: 'The restraint in the color palette makes the motion feel effortless.',
        createdAt: '42m ago',
      },
    ],
  },
  {
    id: 'post-3',
    type: 'poll',
    author: {
      id: 'u-4',
      name: 'Devon Brooks',
      handle: '@devon_builds',
      initials: 'DB',
      avatarColor: 'bg-indigo-600',
    },
    orbitSlug: 'indie-builders',
    orbitName: 'Indie Builders',
    createdAt: '3h ago',
    remixedFrom: {
      handle: '@maya.ui',
      postId: 'post-1',
    },
    content:
      'For our upcoming weekend buildathon, which collaborative primitive should we ship first into the open starter kit?',
    poll: {
      question: 'Primary starter kit primitive for v0.2?',
      options: [
        { id: 'opt-1', text: 'Real-time multiplayer cursor & presence bar', votes: 42 },
        { id: 'opt-2', text: 'Offline-first voice memo & waveform card', votes: 67 },
        { id: 'opt-3', text: '25-minute Focus Pulse room with ambient audio', votes: 54 },
      ],
      voterNote: 'Offline-first audio memos would pair nicely with mobile field notes.',
    },
    likes: 51,
    isLiked: false,
    isBookmarked: false,
    comments: [],
  },
  {
    id: 'post-4',
    type: 'media',
    author: {
      id: 'u-5',
      name: 'Liam O’Connor',
      handle: '@liam.craft',
      initials: 'LO',
      avatarColor: 'bg-teal-600',
    },
    orbitSlug: 'indie-builders',
    orbitName: 'Indie Builders',
    createdAt: '5h ago',
    content:
      'Recorded a quick loop of the new procedural dot-matrix sequencer running in browser. Zero external audio samples—100% synthesized oscillators.',
    media: [
      {
        id: 'm-3',
        type: 'canvas-loop',
        url: '',
        aspectRatio: '16:9',
        canvasPreset: 'grid',
        caption: 'Synthesizer Matrix Loop — 118 BPM',
      },
    ],
    openLoop: {
      status: 'OPEN',
      goal: 'Add MIDI controller WebMIDI mapping for hardware pads',
      estimate: '15m',
      skills: ['WebAudio', 'WebMIDI'],
      participants: ['@liam.craft'],
      maxParticipants: 3,
      isJoined: false,
    },
    likes: 63,
    isLiked: false,
    isBookmarked: false,
    comments: [],
  },
  // Sparks (9:16 Vertical Shorts)
  {
    id: 'spark-1',
    type: 'spark',
    author: {
      id: 'u-3',
      name: 'Sora Takahashi',
      handle: '@sora.glsl',
      initials: 'ST',
      avatarColor: 'bg-rose-600',
    },
    orbitSlug: 'creative-coding',
    orbitName: 'Creative Coding',
    createdAt: '2h ago',
    content: 'Fluid orbital particles reacting to touch velocity on tablet screens. Built in 40 lines of canvas math.',
    media: [
      {
        id: 'sm-1',
        type: 'canvas-loop',
        url: '',
        aspectRatio: '9:16',
        canvasPreset: 'nebula',
      },
    ],
    openLoop: {
      status: 'OPEN',
      goal: 'Port particle attractor to WebGL2 instanced mesh',
      estimate: 'Weekend',
      skills: ['WebGL', 'Math', 'Canvas'],
      participants: ['@sora.glsl', '@aarav.design'],
      maxParticipants: 4,
      isJoined: true,
    },
    likes: 214,
    isLiked: false,
    isBookmarked: true,
    comments: [
      {
        id: 'sc-1',
        author: {
          name: 'Aarav Nair',
          handle: '@aarav.design',
          initials: 'AN',
          avatarColor: 'bg-indigo-600',
        },
        text: 'Running smoothly at 120Hz on tablet!',
        createdAt: '1h ago',
      },
    ],
  },
  {
    id: 'spark-2',
    type: 'spark',
    author: {
      id: 'u-2',
      name: 'Maya Lin',
      handle: '@maya.ui',
      initials: 'ML',
      avatarColor: 'bg-emerald-600',
    },
    orbitSlug: 'design-systems',
    orbitName: 'Design Systems',
    createdAt: '4h ago',
    content: 'Micro-interaction study: Hairline borders + zero drop shadows create calm hierarchy without visual fatigue.',
    media: [
      {
        id: 'sm-2',
        type: 'canvas-loop',
        url: '',
        aspectRatio: '9:16',
        canvasPreset: 'waves',
      },
    ],
    likes: 178,
    isLiked: true,
    isBookmarked: false,
    comments: [],
  },
  {
    id: 'spark-3',
    type: 'spark',
    author: {
      id: 'u-5',
      name: 'Liam O’Connor',
      handle: '@liam.craft',
      initials: 'LO',
      avatarColor: 'bg-teal-600',
    },
    orbitSlug: 'sound-synthesis',
    orbitName: 'Sound & Synths',
    createdAt: '6h ago',
    content: 'Harmonic pulse grid — visual rhythm generator for deep work sprints.',
    media: [
      {
        id: 'sm-3',
        type: 'canvas-loop',
        url: '',
        aspectRatio: '9:16',
        canvasPreset: 'grid',
      },
    ],
    openLoop: {
      status: 'OPEN',
      goal: 'Export loop patterns as shareable JSON presets',
      estimate: '1h',
      skills: ['TypeScript', 'JSON'],
      participants: ['@liam.craft'],
      maxParticipants: 3,
      isJoined: false,
    },
    likes: 142,
    isLiked: false,
    isBookmarked: false,
    comments: [],
  },
];

// ============================================================================
// 4. GENERATIVE MOTION CANVAS COMPONENT (Zero-Broken-Link Rich Media Loop)
// ============================================================================

interface GenerativeCanvasProps {
  preset?: 'nebula' | 'waves' | 'grid';
  isPlaying: boolean;
  className?: string;
}

const GenerativeCanvas: React.FC<GenerativeCanvasProps> = ({
  preset = 'nebula',
  isPlaying,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationFrameId: number;
    let time = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    const render = () => {
      const rect = canvas.getBoundingClientRect();
      const w = rect.width || 320;
      const h = rect.height || 180;

      if (isPlaying) {
        time += 0.018;
      }

      // Deep space background
      ctx.fillStyle = '#0B0E17';
      ctx.fillRect(0, 0, w, h);

      if (preset === 'nebula') {
        // Concentric orbital rings & glowing satellites
        const cx = w / 2;
        const cy = h / 2;
        const maxR = Math.min(w, h) * 0.4;

        for (let i = 1; i <= 4; i++) {
          const r = (maxR / 4) * i;
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(99, 102, 241, ${0.14 + i * 0.05})`;
          ctx.lineWidth = 1.25;
          ctx.stroke();

          const angle = time * (0.6 / i) + i * 1.4;
          const sx = cx + Math.cos(angle) * r;
          const sy = cy + Math.sin(angle) * r;

          ctx.beginPath();
          ctx.arc(sx, sy, 4 + i, 0, Math.PI * 2);
          ctx.fillStyle = i % 2 === 0 ? '#10B981' : '#818CF8';
          ctx.fill();
        }

        // Core glow
        const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, maxR * 0.45);
        grad.addColorStop(0, 'rgba(79, 70, 229, 0.55)');
        grad.addColorStop(1, 'rgba(79, 70, 229, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, maxR * 0.45, 0, Math.PI * 2);
        ctx.fill();
      } else if (preset === 'waves') {
        // Flowing harmonic sine ribbons
        const lines = 7;
        for (let l = 0; l < lines; l++) {
          ctx.beginPath();
          for (let x = 0; x <= w; x += 6) {
            const normX = x / w;
            const amp = Math.sin(normX * Math.PI) * (h * 0.22);
            const y =
              h / 2 +
              Math.sin(normX * 5 + time * 1.5 + l * 0.45) * amp * 0.7 +
              Math.cos(normX * 3 - time + l * 0.3) * 14;
            if (x === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.strokeStyle =
            l % 2 === 0
              ? `rgba(16, 185, 129, ${0.25 + l * 0.08})`
              : `rgba(129, 140, 248, ${0.25 + l * 0.08})`;
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      } else {
        // Tactile synthesizer dot matrix
        const cols = 12;
        const rows = 7;
        const padX = w * 0.14;
        const padY = h * 0.18;
        const stepX = (w - padX * 2) / Math.max(1, cols - 1);
        const stepY = (h - padY * 2) / Math.max(1, rows - 1);

        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const x = padX + c * stepX;
            const y = padY + r * stepY;
            const wave = Math.sin(c * 0.55 - time * 2.4 + r * 0.4);
            const active = wave > 0.35;
            const radius = active ? 5.5 : 2.5;

            ctx.beginPath();
            ctx.arc(x, y, radius, 0, Math.PI * 2);
            ctx.fillStyle = active
              ? c % 3 === 0
                ? '#F43F5E'
                : '#10B981'
              : 'rgba(148, 163, 184, 0.25)';
            ctx.fill();
          }
        }
      }

      animationFrameId = requestAnimationFrame(render);
    };

    render();

    return () => {
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener('resize', resize);
    };
  }, [preset, isPlaying]);

  return <canvas ref={canvasRef} className={`w-full h-full block ${className}`} />;
};

// ============================================================================
// 5. CUSTOM INLINE VIDEO & MEDIA PLAYER COMPONENT (/src/components/feed/)
// ============================================================================

interface RichMediaViewerProps {
  media: MediaItem[];
  onOpenLightbox?: (item: MediaItem) => void;
  isVerticalSpark?: boolean;
  globalMuted: boolean;
  onToggleGlobalMute: () => void;
}

const RichMediaViewer: React.FC<RichMediaViewerProps> = ({
  media,
  onOpenLightbox,
  isVerticalSpark = false,
  globalMuted,
  onToggleGlobalMute,
}) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [progress, setProgress] = useState(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const touchStartX = useRef<number | null>(null);

  const currentItem = media[activeIndex] || media[0];

  useEffect(() => {
    setProgress(0);
    setIsPlaying(true);
  }, [activeIndex, currentItem?.id]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.muted = globalMuted;
      if (isPlaying) {
        videoRef.current.play().catch(() => {});
      } else {
        videoRef.current.pause();
      }
    }
  }, [isPlaying, globalMuted, currentItem]);

  // Simulated smooth progress bar for generative canvas loops
  useEffect(() => {
    if (currentItem?.type !== 'canvas-loop' || !isPlaying) return;
    const interval = setInterval(() => {
      setProgress((prev) => (prev >= 100 ? 0 : prev + 1.25));
    }, 100);
    return () => clearInterval(interval);
  }, [currentItem?.type, isPlaying]);

  if (!currentItem) return null;

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null || media.length <= 1) return;
    const delta = e.changedTouches[0].clientX - touchStartX.current;
    if (delta < -40 && activeIndex < media.length - 1) {
      setActiveIndex((i) => i + 1);
    } else if (delta > 40 && activeIndex > 0) {
      setActiveIndex((i) => i - 1);
    }
    touchStartX.current = null;
  };

  const handleScrub = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    setProgress(pct * 100);
    if (videoRef.current && videoRef.current.duration) {
      videoRef.current.currentTime = pct * videoRef.current.duration;
    }
  };

  const containerAspect = isVerticalSpark
    ? 'h-full w-full'
    : currentItem.aspectRatio === '9:16'
    ? 'aspect-[9/16] max-h-[520px] mx-auto'
    : 'aspect-video w-full';

  return (
    <div
      className={`relative overflow-hidden select-none bg-[#0B0E17] ${
        isVerticalSpark ? 'w-full h-full' : 'rounded-2xl border border-[#EAECEF] dark:border-[#1F2430]'
      } ${containerAspect}`}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* Media Render */}
      {currentItem.type === 'image' && (
        <img
          src={currentItem.url}
          alt={currentItem.caption || 'Uploaded post media'}
          onClick={() => onOpenLightbox && onOpenLightbox(currentItem)}
          className="w-full h-full object-cover cursor-zoom-in transition-transform duration-300"
        />
      )}

      {currentItem.type === 'video' && (
        <video
          ref={videoRef}
          src={currentItem.url}
          loop
          playsInline
          muted={globalMuted}
          onClick={() => setIsPlaying((p) => !p)}
          onTimeUpdate={(e) => {
            const v = e.currentTarget;
            if (v.duration) setProgress((v.currentTime / v.duration) * 100);
          }}
          className="w-full h-full object-cover cursor-pointer"
        />
      )}

      {currentItem.type === 'canvas-loop' && (
        <div
          onClick={() => setIsPlaying((p) => !p)}
          className="w-full h-full cursor-pointer"
        >
          <GenerativeCanvas preset={currentItem.canvasPreset} isPlaying={isPlaying} />
        </div>
      )}

      {/* Minimal Custom Video/Loop Controls Overlay */}
      {(currentItem.type === 'video' || currentItem.type === 'canvas-loop') && (
        <>
          {!isPlaying && (
            <button
              type="button"
              onClick={() => setIsPlaying(true)}
              aria-label="Play media"
              className="absolute inset-0 m-auto w-14 h-14 rounded-full bg-black/55 backdrop-blur-md text-white flex items-center justify-center transition-transform active:scale-95"
            >
              <Play className="w-6 h-6 fill-current ml-0.5" />
            </button>
          )}

          {!isVerticalSpark && (
            <div className="absolute bottom-3 left-3 right-3 flex items-center gap-2.5 px-3 py-2 rounded-xl bg-black/50 backdrop-blur-md text-white">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsPlaying((p) => !p);
                }}
                aria-label={isPlaying ? 'Pause' : 'Play'}
                className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-white/10"
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              </button>

              {/* Scrubber */}
              <div
                onClick={handleScrub}
                className="flex-1 h-2 bg-white/25 rounded-full overflow-hidden cursor-pointer"
              >
                <div
                  className="h-full bg-indigo-400 transition-all duration-100"
                  style={{ width: `${progress}%` }}
                />
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleGlobalMute();
                }}
                aria-label={globalMuted ? 'Unmute' : 'Mute'}
                className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-white/10"
              >
                {globalMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>

              {onOpenLightbox && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenLightbox(currentItem);
                  }}
                  aria-label="Expand preview"
                  className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-white/10"
                >
                  <Maximize2 className="w-4 h-4" />
                </button>
              )}
            </div>
          )}
        </>
      )}

      {/* Image Expand Button */}
      {currentItem.type === 'image' && onOpenLightbox && !isVerticalSpark && (
        <button
          type="button"
          onClick={() => onOpenLightbox(currentItem)}
          aria-label="Full screen image"
          className="absolute bottom-3 right-3 w-10 h-10 rounded-full bg-black/50 backdrop-blur-md text-white flex items-center justify-center hover:bg-black/70"
        >
          <Maximize2 className="w-4 h-4" />
        </button>
      )}

      {/* Carousel Controls & Dots */}
      {media.length > 1 && (
        <>
          {activeIndex > 0 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setActiveIndex((i) => i - 1);
              }}
              aria-label="Previous slide"
              className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/50 backdrop-blur-md text-white flex items-center justify-center"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          )}
          {activeIndex < media.length - 1 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setActiveIndex((i) => i + 1);
              }}
              aria-label="Next slide"
              className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/50 backdrop-blur-md text-white flex items-center justify-center"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          )}

          <div className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-black/55 backdrop-blur-md text-white text-xs font-medium">
            {activeIndex + 1} / {media.length}
          </div>
        </>
      )}

      {/* Subtle Caption Tag */}
      {currentItem.caption && !isVerticalSpark && currentItem.type === 'image' && (
        <div className="absolute bottom-3 left-3 max-w-[75%] px-3 py-1.5 rounded-xl bg-black/55 backdrop-blur-md text-white text-xs truncate">
          {currentItem.caption}
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 6. CLUTTER-FREE FEED CARD COMPONENT (/src/components/feed/)
// ============================================================================

interface FeedCardProps {
  post: Post;
  onToggleLike: (postId: string) => void;
  onToggleBookmark: (postId: string) => void;
  onJoinLoop: (postId: string) => void;
  onVotePoll: (postId: string, optionId: string) => void;
  onOpenComments: (post: Post) => void;
  onRemix: (post: Post) => void;
  onSelectOrbit: (slug: string) => void;
  onOpenLightbox: (item: MediaItem) => void;
  onToast: (msg: string) => void;
  globalMuted: boolean;
  onToggleGlobalMute: () => void;
  onViewProfile?: (username: string) => void;
}

const FeedCard: React.FC<FeedCardProps> = ({
  post,
  onToggleLike,
  onToggleBookmark,
  onJoinLoop,
  onVotePoll,
  onOpenComments,
  onRemix,
  onSelectOrbit,
  onOpenLightbox,
  onToast,
  globalMuted,
  onToggleGlobalMute,
  onViewProfile,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);

  const isOpenLoop = Boolean(post.openLoop);
  const totalPollVotes = post.poll
    ? post.poll.options.reduce((acc, o) => acc + o.votes, 0)
    : 0;

  return (
    <article
      className={`relative bg-white dark:bg-[#13161E] border border-[#EAECEF] dark:border-[#1F2430] rounded-2xl p-5 transition-colors ${
        isOpenLoop ? 'border-l-[3px] border-l-[#10B981]' : ''
      }`}
    >
      {/* Remix Provenance Pill */}
      {post.remixedFrom && (
        <div className="mb-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
          <GitBranch className="w-3.5 h-3.5" />
          <span>Remixed from {post.remixedFrom.handle}</span>
        </div>
      )}

      {/* Card Header */}
      <div className="flex items-center justify-between gap-3 mb-3.5">
        <div
          onClick={() => onViewProfile && onViewProfile(post.author.handle)}
          className={`flex items-center gap-3 min-w-0 ${onViewProfile ? 'cursor-pointer group' : ''}`}
        >
          <div
            className={`w-10 h-10 rounded-full ${post.author.avatarColor} text-white font-semibold text-sm flex items-center justify-center shrink-0 shadow-xs group-hover:opacity-90 transition-opacity`}
          >
            {post.author.initials}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold text-[15px] text-[#111827] dark:text-[#F3F4F6] truncate group-hover:text-[#4F46E5] dark:group-hover:text-indigo-400 transition-colors">
                {post.author.name}
              </span>
              <span className="text-xs text-gray-500 dark:text-gray-400 truncate">
                {post.author.handle}
              </span>
            </div>
            <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              <span>{post.createdAt}</span>
              {post.orbitName && post.orbitSlug && (
                <>
                  <span>•</span>
                  <button
                    type="button"
                    onClick={() => onSelectOrbit(post.orbitSlug!)}
                    className="font-medium text-[#4F46E5] dark:text-indigo-400 hover:underline"
                  >
                    {post.orbitName}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Progressive Disclosure ••• Menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            aria-label="More options"
            className="w-11 h-11 rounded-full flex items-center justify-center text-gray-500 hover:bg-gray-100 dark:hover:bg-white/5 transition-colors"
          >
            <MoreHorizontal className="w-5 h-5" />
          </button>

          {menuOpen && (
            <>
              <div
                className="fixed inset-0 z-10"
                onClick={() => setMenuOpen(false)}
              />
              <div className="absolute right-0 top-12 z-20 w-48 rounded-2xl bg-white dark:bg-[#1A1E29] border border-[#EAECEF] dark:border-[#262C3A] py-1.5 shadow-lg">
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onToast('Link copied to clipboard');
                  }}
                  className="w-full px-4 py-2.5 text-left text-sm flex items-center gap-2.5 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-white/5"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Share link</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    navigator.clipboard?.writeText(post.content).catch(() => {});
                    onToast('Post text copied');
                  }}
                  className="w-full px-4 py-2.5 text-left text-sm flex items-center gap-2.5 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-white/5"
                >
                  <Copy className="w-4 h-4" />
                  <span>Copy text</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onToast(`Muted ${post.author.handle}`);
                  }}
                  className="w-full px-4 py-2.5 text-left text-sm flex items-center gap-2.5 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-white/5"
                >
                  <EyeOff className="w-4 h-4" />
                  <span>Mute creator</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onToast('Feedback submitted');
                  }}
                  className="w-full px-4 py-2.5 text-left text-sm flex items-center gap-2.5 text-rose-600 dark:text-rose-400 hover:bg-gray-50 dark:hover:bg-white/5"
                >
                  <Flag className="w-4 h-4" />
                  <span>Report</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Body Copy */}
      <p className="text-[15px] leading-relaxed text-[#111827] dark:text-[#F3F4F6] mb-4 whitespace-pre-line">
        {post.content}
      </p>

      {/* Media / Carousel / Video Attachment */}
      {post.media && post.media.length > 0 && (
        <div className="mb-4">
          <RichMediaViewer
            media={post.media}
            onOpenLightbox={onOpenLightbox}
            globalMuted={globalMuted}
            onToggleGlobalMute={onToggleGlobalMute}
          />
        </div>
      )}

      {/* Open Loop Collaboration Block */}
      {post.openLoop && (
        <div className="mb-4 p-4 rounded-2xl bg-[#F8F9FA] dark:bg-[#0D1017] border border-[#EAECEF] dark:border-[#1F2430]">
          <div className="flex items-center justify-between gap-2 mb-2.5 flex-wrap">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
                <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
                {post.openLoop.status}
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-white dark:bg-[#13161E] border border-[#EAECEF] dark:border-[#1F2430] text-gray-700 dark:text-gray-300">
                <Clock className="w-3.5 h-3.5 text-[#10B981]" />
                {post.openLoop.estimate}
              </span>
            </div>

            <span className="text-xs text-gray-500 dark:text-gray-400">
              {post.openLoop.participants.length}/{post.openLoop.maxParticipants} builders
            </span>
          </div>

          <p className="text-sm font-medium text-[#111827] dark:text-[#F3F4F6] mb-3">
            {post.openLoop.goal}
          </p>

          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-1.5 flex-wrap">
              {post.openLoop.skills.slice(0, 3).map((skill) => (
                <span
                  key={skill}
                  className="px-2.5 py-1 rounded-lg text-xs font-medium bg-white dark:bg-[#13161E] border border-[#EAECEF] dark:border-[#1F2430] text-gray-600 dark:text-gray-300"
                >
                  {skill}
                </span>
              ))}
            </div>

            <button
              type="button"
              onClick={() => onJoinLoop(post.id)}
              className={`min-h-[44px] px-4 rounded-xl text-sm font-semibold flex items-center gap-2 transition-all active:scale-[0.98] ${
                post.openLoop.isJoined
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                  : 'bg-[#10B981] text-white hover:bg-emerald-600'
              }`}
            >
              {post.openLoop.isJoined ? (
                <>
                  <Check className="w-4 h-4" />
                  <span>Joined Loop</span>
                </>
              ) : (
                <>
                  <Zap className="w-4 h-4" />
                  <span>Join Loop</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Decision Poll Block */}
      {post.poll && (
        <div className="mb-4 space-y-2.5">
          <div className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
            {post.poll.question}
          </div>

          {post.poll.options.map((opt) => {
            const pct =
              totalPollVotes > 0 ? Math.round((opt.votes / totalPollVotes) * 100) : 0;
            const isSelected = post.poll?.votedOptionId === opt.id;
            const hasVoted = Boolean(post.poll?.votedOptionId);

            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onVotePoll(post.id, opt.id)}
                className={`relative w-full min-h-[46px] px-4 py-2.5 rounded-xl border text-left overflow-hidden transition-colors flex items-center justify-between gap-3 ${
                  isSelected
                    ? 'border-[#4F46E5] dark:border-indigo-500'
                    : 'border-[#EAECEF] dark:border-[#1F2430] hover:border-gray-300 dark:hover:border-gray-700'
                }`}
              >
                {/* Animated Percentage Fill */}
                {hasVoted && (
                  <div
                    className={`absolute inset-y-0 left-0 transition-all duration-500 ${
                      isSelected
                        ? 'bg-[#4F46E5]/15 dark:bg-indigo-500/20'
                        : 'bg-gray-100 dark:bg-white/5'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                )}

                <span className="relative z-10 text-sm font-medium text-[#111827] dark:text-[#F3F4F6] flex items-center gap-2">
                  {isSelected && (
                    <CheckCircle2 className="w-4 h-4 text-[#4F46E5] dark:text-indigo-400 shrink-0" />
                  )}
                  <span>{opt.text}</span>
                </span>

                {hasVoted && (
                  <span className="relative z-10 text-xs font-semibold text-gray-600 dark:text-gray-300 shrink-0">
                    {pct}%
                  </span>
                )}
              </button>
            );
          })}

          <div className="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400 pt-1">
            <span>{totalPollVotes} votes</span>
            {post.poll.voterNote && (
              <span className="italic truncate max-w-[70%]">“{post.poll.voterNote}”</span>
            )}
          </div>
        </div>
      )}

      {/* Essential 4-Action Footer (44px touch targets) */}
      <div className="flex items-center justify-between pt-2 border-t border-[#EAECEF] dark:border-[#1F2430]">
        <div className="flex items-center gap-1 sm:gap-2">
          <button
            type="button"
            onClick={() => onToggleLike(post.id)}
            aria-label="Like"
            className={`min-h-[44px] px-3 rounded-xl flex items-center gap-1.5 text-sm font-medium transition-colors ${
              post.isLiked
                ? 'text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/30'
                : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-white/5'
            }`}
          >
            <Heart className={`w-4 h-4 ${post.isLiked ? 'fill-current' : ''}`} />
            <span>{post.likes}</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenComments(post)}
            aria-label="Comments"
            className="min-h-[44px] px-3 rounded-xl flex items-center gap-1.5 text-sm font-medium text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-white/5 transition-colors"
          >
            <MessageCircle className="w-4 h-4" />
            <span>{post.comments.length}</span>
          </button>

          <button
            type="button"
            onClick={() => onRemix(post)}
            aria-label="Remix post"
            className="min-h-[44px] px-3 rounded-xl flex items-center gap-1.5 text-sm font-medium text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-white/5 transition-colors"
          >
            <GitBranch className="w-4 h-4" />
            <span className="hidden sm:inline">Remix</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => onToggleBookmark(post.id)}
          aria-label="Bookmark"
          className={`w-11 h-11 rounded-xl flex items-center justify-center transition-colors ${
            post.isBookmarked
              ? 'text-[#4F46E5] dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40'
              : 'text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-white/5'
          }`}
        >
          <Bookmark className={`w-4 h-4 ${post.isBookmarked ? 'fill-current' : ''}`} />
        </button>
      </div>
    </article>
  );
};

// ============================================================================
// 7. SPARKS (VERTICAL SHORTS) & EXPLORE VIEW (/src/components/sparks/)
// ============================================================================

interface SparksExploreViewProps {
  posts: Post[];
  orbits: OrbitCommunity[];
  onToggleLike: (postId: string) => void;
  onJoinLoop: (postId: string) => void;
  onOpenComments: (post: Post) => void;
  onRemix: (post: Post) => void;
  onSelectOrbit: (slug: string) => void;
  onToggleJoinOrbit: (orbitId: string) => void;
  globalMuted: boolean;
  onToggleGlobalMute: () => void;
  onViewProfile?: (username: string) => void;
}

const SparksExploreView: React.FC<SparksExploreViewProps> = ({
  posts,
  orbits,
  onToggleLike,
  onJoinLoop,
  onOpenComments,
  onRemix,
  onSelectOrbit,
  onToggleJoinOrbit,
  globalMuted,
  onToggleGlobalMute,
  onViewProfile,
}) => {
  const [mode, setMode] = useState<'sparks' | 'explore'>('sparks');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);

  const sparkPosts = useMemo(
    () => posts.filter((p) => p.type === 'spark'),
    [posts]
  );

  const trendingTags = ['TypeScript', 'WebAudio', 'Shader Art', 'Touch Events', 'WebGL', 'Figma'];

  const openLoops = useMemo(
    () => posts.filter((p) => Boolean(p.openLoop)),
    [posts]
  );

  const filteredLoops = useMemo(() => {
    return openLoops.filter((p) => {
      const q = searchQuery.toLowerCase().trim();
      const matchesQuery =
        !q ||
        p.content.toLowerCase().includes(q) ||
        p.openLoop?.goal.toLowerCase().includes(q) ||
        p.author.handle.toLowerCase().includes(q);
      const matchesTag =
        !selectedTag ||
        p.openLoop?.skills.some((s) => s.toLowerCase() === selectedTag.toLowerCase());
      return matchesQuery && matchesTag;
    });
  }, [openLoops, searchQuery, selectedTag]);

  const filteredOrbits = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return orbits;
    return orbits.filter(
      (o) =>
        o.name.toLowerCase().includes(q) ||
        o.description.toLowerCase().includes(q)
    );
  }, [orbits, searchQuery]);

  return (
    <div className="flex flex-col h-[calc(100dvh-132px)]">
      {/* Top Segmented Toggle Switch */}
      <div className="flex justify-center py-3 px-4 shrink-0">
        <div className="inline-flex p-1 rounded-2xl bg-white dark:bg-[#13161E] border border-[#EAECEF] dark:border-[#1F2430]">
          <button
            type="button"
            onClick={() => setMode('sparks')}
            className={`min-h-[40px] px-5 rounded-xl text-sm font-semibold transition-all ${
              mode === 'sparks'
                ? 'bg-[#4F46E5] text-white'
                : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
            }`}
          >
            Sparks
          </button>
          <button
            type="button"
            onClick={() => setMode('explore')}
            className={`min-h-[40px] px-5 rounded-xl text-sm font-semibold transition-all ${
              mode === 'explore'
                ? 'bg-[#4F46E5] text-white'
                : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
            }`}
          >
            Explore
          </button>
        </div>
      </div>

      {mode === 'sparks' ? (
        /* Full-Height Snap-Scrolling Vertical Shorts Player */
        <div className="flex-1 overflow-y-auto snap-y snap-mandatory px-3 pb-3 space-y-4 no-scrollbar">
          {sparkPosts.map((spark) => (
            <div
              key={spark.id}
              className="relative w-full max-w-[440px] h-full min-h-[480px] mx-auto snap-start snap-always rounded-3xl overflow-hidden border border-[#EAECEF] dark:border-[#1F2430] bg-[#0B0E17]"
            >
              {/* Video or Canvas Loop */}
              {spark.media && spark.media.length > 0 && (
                <RichMediaViewer
                  media={spark.media}
                  isVerticalSpark={true}
                  globalMuted={globalMuted}
                  onToggleGlobalMute={onToggleGlobalMute}
                />
              )}

              {/* Subtle Bottom Scrim for Legibility */}
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-black/85 via-black/40 to-transparent" />

              {/* Bottom-Left Creator & Loop Overlay */}
              <div className="absolute bottom-5 left-4 right-20 text-white space-y-2.5">
                <div
                  onClick={() => onViewProfile && onViewProfile(spark.author.handle)}
                  className={`flex items-center gap-2.5 ${
                    onViewProfile ? 'cursor-pointer hover:opacity-90' : ''
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-full ${spark.author.avatarColor} flex items-center justify-center text-xs font-bold shrink-0 shadow-xs`}
                  >
                    {spark.author.initials}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate hover:underline">
                      {spark.author.handle}
                    </div>
                    {spark.orbitName && spark.orbitSlug && (
                      <button
                        type="button"
                        onClick={() => onSelectOrbit(spark.orbitSlug!)}
                        className="text-xs text-indigo-300 hover:underline"
                      >
                        #{spark.orbitName}
                      </button>
                    )}
                  </div>
                </div>

                <p className="text-sm text-gray-100 leading-snug line-clamp-3">
                  {spark.content}
                </p>

                {spark.openLoop && (
                  <button
                    type="button"
                    onClick={() => onJoinLoop(spark.id)}
                    className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-all ${
                      spark.openLoop.isJoined
                        ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/40'
                        : 'bg-[#10B981] text-white hover:bg-emerald-600'
                    }`}
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span>
                      {spark.openLoop.isJoined
                        ? 'Joined Loop'
                        : `Join Loop (${spark.openLoop.estimate})`}
                    </span>
                  </button>
                )}
              </div>

              {/* Right-Side Minimal Vertical Action Stack (44px touch targets) */}
              <div className="absolute bottom-5 right-3 flex flex-col items-center gap-3">
                <button
                  type="button"
                  onClick={() => onToggleLike(spark.id)}
                  aria-label="Like Spark"
                  className="flex flex-col items-center gap-1"
                >
                  <div
                    className={`w-11 h-11 rounded-full backdrop-blur-md flex items-center justify-center transition-colors ${
                      spark.isLiked
                        ? 'bg-rose-500 text-white'
                        : 'bg-black/45 text-white hover:bg-black/65'
                    }`}
                  >
                    <Heart className={`w-5 h-5 ${spark.isLiked ? 'fill-current' : ''}`} />
                  </div>
                  <span className="text-[11px] font-semibold text-white">
                    {spark.likes}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onOpenComments(spark)}
                  aria-label="Comments"
                  className="flex flex-col items-center gap-1"
                >
                  <div className="w-11 h-11 rounded-full bg-black/45 backdrop-blur-md text-white flex items-center justify-center hover:bg-black/65">
                    <MessageCircle className="w-5 h-5" />
                  </div>
                  <span className="text-[11px] font-semibold text-white">
                    {spark.comments.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onRemix(spark)}
                  aria-label="Remix Spark"
                  className="flex flex-col items-center gap-1"
                >
                  <div className="w-11 h-11 rounded-full bg-black/45 backdrop-blur-md text-white flex items-center justify-center hover:bg-black/65">
                    <GitBranch className="w-5 h-5" />
                  </div>
                  <span className="text-[11px] font-semibold text-white">Remix</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleGlobalMute}
                  aria-label={globalMuted ? 'Unmute' : 'Mute'}
                  className="w-11 h-11 rounded-full bg-black/45 backdrop-blur-md text-white flex items-center justify-center hover:bg-black/65"
                >
                  {globalMuted ? (
                    <VolumeX className="w-5 h-5" />
                  ) : (
                    <Volume2 className="w-5 h-5" />
                  )}
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        /* Explore Mode: Search, Trending Skills, Urgent Open Loops & Orbits */
        <div className="flex-1 overflow-y-auto px-4 pb-6 space-y-6 max-w-2xl w-full mx-auto">
          {/* Unified Search Input */}
          <div className="relative">
            <Search className="w-5 h-5 text-gray-400 absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Orbits, Open Loops, or skills..."
              className="w-full min-h-[48px] pl-12 pr-10 rounded-2xl bg-white dark:bg-[#13161E] border border-[#EAECEF] dark:border-[#1F2430] text-sm text-[#111827] dark:text-[#F3F4F6] placeholder-gray-400 focus:outline-none focus:border-[#4F46E5]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-gray-400"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Trending Skill Tags */}
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-2.5">
              Trending Skills
            </h3>
            <div className="flex items-center gap-2 flex-wrap">
              {trendingTags.map((tag) => {
                const active = selectedTag === tag;
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setSelectedTag(active ? null : tag)}
                    className={`min-h-[40px] px-3.5 rounded-xl text-xs font-medium border transition-colors ${
                      active
                        ? 'bg-[#4F46E5] text-white border-[#4F46E5]'
                        : 'bg-white dark:bg-[#13161E] border-[#EAECEF] dark:border-[#1F2430] text-gray-700 dark:text-gray-300'
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Urgent Open Loops */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
              Open Loops Ready to Join ({filteredLoops.length})
            </h3>
            {filteredLoops.map((loopPost) => (
              <div
                key={loopPost.id}
                className="p-4 rounded-2xl bg-white dark:bg-[#13161E] border border-[#EAECEF] dark:border-[#1F2430] border-l-[3px] border-l-[#10B981] flex items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400 mb-1">
                    <span className="font-semibold text-[#10B981]">
                      {loopPost.openLoop?.estimate}
                    </span>
                    <span>•</span>
                    <span>{loopPost.author.handle}</span>
                  </div>
                  <p className="text-sm font-medium text-[#111827] dark:text-[#F3F4F6] line-clamp-2">
                    {loopPost.openLoop?.goal}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onJoinLoop(loopPost.id)}
                  className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold shrink-0 ${
                    loopPost.openLoop?.isJoined
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                      : 'bg-[#10B981] text-white'
                  }`}
                >
                  {loopPost.openLoop?.isJoined ? 'Joined' : 'Join'}
                </button>
              </div>
            ))}
          </div>

          {/* Suggested Orbits */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
              Active Orbits
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {filteredOrbits.map((orbit) => (
                <div
                  key={orbit.id}
                  className="p-4 rounded-2xl bg-white dark:bg-[#13161E] border border-[#EAECEF] dark:border-[#1F2430] flex items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => onSelectOrbit(orbit.slug)}
                    className="flex items-center gap-3 text-left min-w-0"
                  >
                    <div className="w-10 h-10 rounded-xl bg-[#F8F9FA] dark:bg-[#0A0C10] border border-[#EAECEF] dark:border-[#1F2430] flex items-center justify-center text-lg shrink-0">
                      {orbit.icon}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6] truncate">
                        {orbit.name}
                      </div>
                      <div className="text-xs text-gray-500 dark:text-gray-400">
                        {orbit.activeNow} active now
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onToggleJoinOrbit(orbit.id)}
                    className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold shrink-0 ${
                      orbit.isJoined
                        ? 'bg-gray-100 dark:bg-white/10 text-gray-700 dark:text-gray-200'
                        : 'bg-[#4F46E5] text-white'
                    }`}
                  >
                    {orbit.isJoined ? 'Joined' : 'Join'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 8. UNIVERSAL MEDIA & POST COMPOSER (/src/components/composer/)
// ============================================================================

interface UniversalComposerModalProps {
  isOpen: boolean;
  onClose: () => void;
  orbits: OrbitCommunity[];
  remixTarget: Post | null;
  onPublish: (newPost: Omit<Post, 'id' | 'author' | 'createdAt' | 'likes' | 'isLiked' | 'isBookmarked' | 'comments'>) => void;
}

const UniversalComposerModal: React.FC<UniversalComposerModalProps> = ({
  isOpen,
  onClose,
  orbits,
  remixTarget,
  onPublish,
}) => {
  const [mode, setMode] = useState<'post' | 'spark' | 'loop' | 'poll'>('post');
  const [content, setContent] = useState('');
  const [selectedOrbitSlug, setSelectedOrbitSlug] = useState<string>(orbits[0]?.slug || '');
  const [uploadedMedia, setUploadedMedia] = useState<MediaItem[]>([]);

  // Open Loop fields
  const [loopGoal, setLoopGoal] = useState('');
  const [loopEstimate, setLoopEstimate] = useState<'15m' | '1h' | 'Weekend'>('1h');
  const [loopSkillsInput, setLoopSkillsInput] = useState('TypeScript, UI Design');

  // Poll fields
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (remixTarget) {
      setMode('post');
      setContent(`Building on ${remixTarget.author.handle}'s idea: `);
      if (remixTarget.orbitSlug) setSelectedOrbitSlug(remixTarget.orbitSlug);
    }
  }, [remixTarget]);

  if (!isOpen) return null;

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const newItems: MediaItem[] = Array.from(files).map((file, idx) => {
      const objectUrl = URL.createObjectURL(file);
      const isVideo = file.type.startsWith('video/');
      return {
        id: `local-${Date.now()}-${idx}`,
        type: isVideo ? 'video' : 'image',
        url: objectUrl,
        aspectRatio: mode === 'spark' ? '9:16' : '16:9',
        caption: file.name.replace(/\.[^/.]+$/, ''),
      };
    });

    if (mode === 'spark') {
      setUploadedMedia(newItems.slice(0, 1));
    } else {
      setUploadedMedia((prev) => [...prev, ...newItems]);
    }
    e.target.value = '';
  };

  const removeMedia = (id: string) => {
    setUploadedMedia((prev) => prev.filter((m) => m.id !== id));
  };

  const handlePublish = (e: React.FormEvent) => {
    e.preventDefault();
    const orbitObj = orbits.find((o) => o.slug === selectedOrbitSlug);

    if (mode === 'post') {
      if (!content.trim() && uploadedMedia.length === 0) return;
      onPublish({
        type: 'media',
        orbitSlug: orbitObj?.slug,
        orbitName: orbitObj?.name,
        content: content.trim() || 'Shared new visual progress.',
        media: uploadedMedia.length > 0 ? uploadedMedia : undefined,
        remixedFrom: remixTarget
          ? { handle: remixTarget.author.handle, postId: remixTarget.id }
          : undefined,
      });
    } else if (mode === 'spark') {
      const sparkMedia: MediaItem[] =
        uploadedMedia.length > 0
          ? uploadedMedia
          : [
              {
                id: `spark-canvas-${Date.now()}`,
                type: 'canvas-loop',
                url: '',
                aspectRatio: '9:16',
                canvasPreset: 'nebula',
              },
            ];
      onPublish({
        type: 'spark',
        orbitSlug: orbitObj?.slug,
        orbitName: orbitObj?.name,
        content: content.trim() || 'Quick prototype demo loop.',
        media: sparkMedia,
      });
    } else if (mode === 'loop') {
      if (!loopGoal.trim()) return;
      const skills = loopSkillsInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 3);
      onPublish({
        type: 'open-loop',
        orbitSlug: orbitObj?.slug,
        orbitName: orbitObj?.name,
        content: content.trim() || loopGoal.trim(),
        openLoop: {
          status: 'OPEN',
          goal: loopGoal.trim(),
          estimate: loopEstimate,
          skills: skills.length > 0 ? skills : ['Collaboration'],
          participants: ['@aarav.design'],
          maxParticipants: 4,
          isJoined: true,
        },
      });
    } else if (mode === 'poll') {
      const validOpts = pollOptions.map((o) => o.trim()).filter(Boolean);
      if (!pollQuestion.trim() || validOpts.length < 2) return;
      onPublish({
        type: 'poll',
        orbitSlug: orbitObj?.slug,
        orbitName: orbitObj?.name,
        content: content.trim() || pollQuestion.trim(),
        poll: {
          question: pollQuestion.trim(),
          options: validOpts.map((text, idx) => ({
            id: `opt-${Date.now()}-${idx}`,
            text,
            votes: idx === 0 ? 1 : 0,
          })),
        },
      });
    }

    // Reset state
    setContent('');
    setUploadedMedia([]);
    setLoopGoal('');
    setPollQuestion('');
    setPollOptions(['', '']);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full max-w-xl bg-white dark:bg-[#13161E] border-t sm:border border-[#EAECEF] dark:border-[#1F2430] rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 max-h-[90dvh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-[#111827] dark:text-[#F3F4F6]">
              Create
            </h2>
            {remixTarget && (
              <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                Remixing {remixTarget.author.handle}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close composer"
            className="w-11 h-11 rounded-full flex items-center justify-center text-gray-500 hover:bg-gray-100 dark:hover:bg-white/5"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 4 Creation Mode Tabs */}
        <div className="grid grid-cols-4 gap-1.5 p-1 rounded-2xl bg-[#F8F9FA] dark:bg-[#0A0C10] border border-[#EAECEF] dark:border-[#1F2430] mb-5">
          {[
            { id: 'post', label: 'Post', icon: ImageIcon },
            { id: 'spark', label: 'Spark', icon: Flame },
            { id: 'loop', label: 'Open Loop', icon: Zap },
            { id: 'poll', label: 'Poll', icon: BarChart2 },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setMode(tab.id as typeof mode);
                  setUploadedMedia([]);
                }}
                className={`min-h-[44px] px-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                  active
                    ? 'bg-white dark:bg-[#13161E] text-[#4F46E5] dark:text-indigo-400 border border-[#EAECEF] dark:border-[#1F2430]'
                    : 'text-gray-600 dark:text-gray-400'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <form onSubmit={handlePublish} className="space-y-4">
          {/* Orbit Selector */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-1.5">
              Target Orbit
            </label>
            <select
              value={selectedOrbitSlug}
              onChange={(e) => setSelectedOrbitSlug(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#F8F9FA] dark:bg-[#0A0C10] border border-[#EAECEF] dark:border-[#1F2430] text-sm text-[#111827] dark:text-[#F3F4F6] focus:outline-none focus:border-[#4F46E5]"
            >
              {orbits.map((o) => (
                <option key={o.id} value={o.slug}>
                  {o.icon} {o.name}
                </option>
              ))}
            </select>
          </div>

          {/* Mode-Specific Inputs */}
          {mode === 'loop' && (
            <div className="space-y-3 p-4 rounded-2xl bg-[#F8F9FA] dark:bg-[#0A0C10] border border-[#EAECEF] dark:border-[#1F2430]">
              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                  Collaboration Goal *
                </label>
                <input
                  type="text"
                  required
                  value={loopGoal}
                  onChange={(e) => setLoopGoal(e.target.value)}
                  placeholder="e.g., Review accessibility contrast on mobile cards"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-[#13161E] border border-[#EAECEF] dark:border-[#1F2430] text-sm text-[#111827] dark:text-[#F3F4F6]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                    Time Estimate
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['15m', '1h', 'Weekend'] as const).map((est) => (
                      <button
                        key={est}
                        type="button"
                        onClick={() => setLoopEstimate(est)}
                        className={`min-h-[44px] rounded-xl text-xs font-semibold border ${
                          loopEstimate === est
                            ? 'bg-[#10B981] text-white border-[#10B981]'
                            : 'bg-white dark:bg-[#13161E] border-[#EAECEF] dark:border-[#1F2430] text-gray-700 dark:text-gray-300'
                        }`}
                      >
                        {est}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                    Skills (up to 3)
                  </label>
                  <input
                    type="text"
                    value={loopSkillsInput}
                    onChange={(e) => setLoopSkillsInput(e.target.value)}
                    placeholder="React, Figma, Audio"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-[#13161E] border border-[#EAECEF] dark:border-[#1F2430] text-sm text-[#111827] dark:text-[#F3F4F6]"
                  />
                </div>
              </div>
            </div>
          )}

          {mode === 'poll' && (
            <div className="space-y-2.5 p-4 rounded-2xl bg-[#F8F9FA] dark:bg-[#0A0C10] border border-[#EAECEF] dark:border-[#1F2430]">
              <input
                type="text"
                required
                value={pollQuestion}
                onChange={(e) => setPollQuestion(e.target.value)}
                placeholder="Ask a clear decision question..."
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-[#13161E] border border-[#EAECEF] dark:border-[#1F2430] text-sm font-medium text-[#111827] dark:text-[#F3F4F6]"
              />
              {pollOptions.map((opt, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    required={idx < 2}
                    value={opt}
                    onChange={(e) => {
                      const next = [...pollOptions];
                      next[idx] = e.target.value;
                      setPollOptions(next);
                    }}
                    placeholder={`Option ${idx + 1}`}
                    className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-[#13161E] border border-[#EAECEF] dark:border-[#1F2430] text-sm text-[#111827] dark:text-[#F3F4F6]"
                  />
                  {pollOptions.length > 2 && (
                    <button
                      type="button"
                      onClick={() =>
                        setPollOptions(pollOptions.filter((_, i) => i !== idx))
                      }
                      className="w-11 h-11 rounded-xl flex items-center justify-center text-gray-400 hover:text-rose-500"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
              {pollOptions.length < 4 && (
                <button
                  type="button"
                  onClick={() => setPollOptions([...pollOptions, ''])}
                  className="min-h-[40px] px-3 text-xs font-semibold text-[#4F46E5] dark:text-indigo-400 flex items-center gap-1"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add option</span>
                </button>
              )}
            </div>
          )}

          {/* Caption / Context Textarea */}
          <div>
            <textarea
              rows={3}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder={
                mode === 'spark'
                  ? 'Add a concise caption for your vertical Spark...'
                  : mode === 'loop'
                  ? 'Share context or links for collaborators...'
                  : 'Share an update, work-in-progress, or thought...'
              }
              className="w-full p-3.5 rounded-2xl bg-[#F8F9FA] dark:bg-[#0A0C10] border border-[#EAECEF] dark:border-[#1F2430] text-sm text-[#111827] dark:text-[#F3F4F6] placeholder-gray-400 focus:outline-none focus:border-[#4F46E5]"
            />
          </div>

          {/* Local Photo / Video File Picker (URL.createObjectURL) */}
          {(mode === 'post' || mode === 'spark') && (
            <div className="space-y-3">
              <input
                ref={fileInputRef}
                type="file"
                accept={mode === 'spark' ? 'video/*' : 'image/*,video/*'}
                multiple={mode === 'post'}
                onChange={handleFileUpload}
                className="hidden"
              />

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full min-h-[52px] px-4 rounded-2xl border border-dashed border-gray-300 dark:border-gray-700 hover:border-[#4F46E5] dark:hover:border-indigo-500 flex items-center justify-center gap-2.5 text-sm font-medium text-gray-700 dark:text-gray-300 transition-colors"
              >
                {mode === 'spark' ? (
                  <>
                    <Video className="w-5 h-5 text-rose-500" />
                    <span>Upload 9:16 Vertical Video from Device</span>
                  </>
                ) : (
                  <>
                    <ImageIcon className="w-5 h-5 text-[#4F46E5]" />
                    <span>Upload Photos or Video from Gallery</span>
                  </>
                )}
              </button>

              {/* Local Previews */}
              {uploadedMedia.length > 0 && (
                <div
                  className={`grid gap-3 ${
                    mode === 'spark' ? 'grid-cols-1 max-w-[200px] mx-auto' : 'grid-cols-2'
                  }`}
                >
                  {uploadedMedia.map((item) => (
                    <div
                      key={item.id}
                      className={`relative rounded-2xl overflow-hidden border border-[#EAECEF] dark:border-[#1F2430] bg-black ${
                        mode === 'spark' ? 'aspect-[9/16]' : 'aspect-video'
                      }`}
                    >
                      {item.type === 'video' ? (
                        <video
                          src={item.url}
                          muted
                          loop
                          autoPlay
                          playsInline
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <img
                          src={item.url}
                          alt="Preview"
                          className="w-full h-full object-cover"
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => removeMedia(item.id)}
                        aria-label="Remove media"
                        className="absolute top-2 right-2 w-8 h-8 rounded-full bg-black/70 text-white flex items-center justify-center"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Submit Footer */}
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-5 rounded-xl text-sm font-medium text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-white/5"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[44px] px-6 rounded-xl text-sm font-semibold bg-[#4F46E5] hover:bg-indigo-700 text-white transition-colors"
            >
              {mode === 'spark' ? 'Publish Spark' : 'Publish'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// ============================================================================
// 9. MAIN ORBIT APPLICATION
// ============================================================================

export default function App() {
  // Theme State (Light Alabaster / Dark Deep Space Charcoal)
  const [darkMode, setDarkMode] = useState<boolean>(false);

  // Navigation State (5 Clean Bottom Tabs + Optional Orbit Room sub-route)
  const [activeTab, setActiveTab] = useState<'home' | 'sparks' | 'orbits' | 'profile'>('home');
  const [selectedOrbitSlug, setSelectedOrbitSlug] = useState<string | null>(null);

  // Real Human User & Social State
  const [currentUser, setCurrentUser] = useState<SocialUser | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register'>('register');
  const [friendsModalOpen, setFriendsModalOpen] = useState(false);
  const [friendsModalTab, setFriendsModalTab] = useState<'friends' | 'find' | 'requests'>('friends');
  const [chatModalOpen, setChatModalOpen] = useState(false);
  const [activeChatFriend, setActiveChatFriend] = useState<SocialUser | null>(null);
  const [callModalOpen, setCallModalOpen] = useState(false);
  const [callTargetUser, setCallTargetUser] = useState<SocialUser | null>(null);
  const [callType, setCallType] = useState<CallType>('audio');
  const [callInitialStatus, setCallInitialStatus] = useState<CallStatus>('outgoing');
  const [incomingCallOffer, setIncomingCallOffer] = useState<RTCSessionDescriptionInit | null>(null);
  const [viewingProfileUser, setViewingProfileUser] = useState<SocialUser | null>(null);
  const [userProfileModalOpen, setUserProfileModalOpen] = useState(false);
  const [pendingRequestsCount, setPendingRequestsCount] = useState(0);
  const [unreadMessagesCount, setUnreadMessagesCount] = useState(0);
  const [userMenuOpen, setUserMenuOpen] = useState(false);

  // Feed & App Data State
  const [user, setUser] = useState<UserProfile>(INITIAL_USER);
  const [orbits, setOrbits] = useState<OrbitCommunity[]>(INITIAL_ORBITS);
  const [pulses, setPulses] = useState<PulseSprint[]>(INITIAL_PULSES);
  const [posts, setPosts] = useState<Post[]>(INITIAL_POSTS);
  const [feedFilter, setFeedFilter] = useState<'all' | 'loops' | 'media' | 'polls'>('all');
  const [profileTab, setProfileTab] = useState<'posts' | 'sparks' | 'loops' | 'saved'>('posts');
  const [globalMuted, setGlobalMuted] = useState<boolean>(true);

  // Overlays & Drawers State
  const [composerOpen, setComposerOpen] = useState<boolean>(false);
  const [remixTarget, setRemixTarget] = useState<Post | null>(null);
  const [activeCommentPostId, setActiveCommentPostId] = useState<string | null>(null);
  const [newCommentText, setNewCommentText] = useState<string>('');
  const [lightboxItem, setLightboxItem] = useState<MediaItem | null>(null);
  const [notificationsOpen, setNotificationsOpen] = useState<boolean>(false);
  const [editProfileOpen, setEditProfileOpen] = useState<boolean>(false);
  const [schemaModalOpen, setSchemaModalOpen] = useState<boolean>(false);
  const [orbitCapsuleExpanded, setOrbitCapsuleExpanded] = useState<boolean>(false);
  const [newPulseTitle, setNewPulseTitle] = useState<string>('');
  const [showStartPulseInput, setShowStartPulseInput] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Edit profile form state
  const [editName, setEditName] = useState(user.name);
  const [editBio, setEditBio] = useState(user.bio);
  const [editSkills, setEditSkills] = useState(user.skills.join(', '));

  // Sync dark mode class on root wrapper
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
  }, [darkMode]);

  // Authenticate from stored token on mount
  useEffect(() => {
    const token = getStoredToken();
    if (token) {
      api.getMe()
        .then((res) => {
          setCurrentUser(res.user);
          socket.connect();
        })
        .catch(() => {
          clearStoredToken();
        });
    }
  }, []);

  // Update social counters & Socket event listeners
  useEffect(() => {
    if (!currentUser) {
      socket.disconnect();
      setPendingRequestsCount(0);
      setUnreadMessagesCount(0);
      return;
    }

    // Refresh friends requests & unread counts
    const refreshSocialCounters = () => {
      api.getFriendRequests()
        .then((r) => setPendingRequestsCount(r.incoming.length))
        .catch(() => {});
      api.getConversations()
        .then((c) => {
          const totalUnread = c.conversations.reduce((acc, conv) => acc + conv.unreadCount, 0);
          setUnreadMessagesCount(totalUnread);
        })
        .catch(() => {});
    };

    refreshSocialCounters();

    // Listeners
    const cleanReq = socket.on('friend:request', (data: any) => {
      setPendingRequestsCount((c) => c + 1);
      const senderName = data.payload?.sender?.displayName || data.payload?.sender?.username || 'Someone';
      showToast(`New friend request from ${senderName}`);
    });

    const cleanAcc = socket.on('friend:accepted', (data: any) => {
      const friendName = data.payload?.friend?.displayName || data.payload?.friend?.username || 'A friend';
      showToast(`${friendName} accepted your friend request!`);
    });

    const cleanMsg = socket.on('message:new', (data: any) => {
      const msg = data.payload;
      if (!chatModalOpen || activeChatFriend?.username.toLowerCase() !== msg.from.toLowerCase()) {
        setUnreadMessagesCount((c) => c + 1);
        showToast(`New message from @${msg.from}`);
      }
    });

    const cleanCall = socket.on('call:initiate', (data: any) => {
      api.getUserProfile(data.from)
        .then((res) => {
          setCallTargetUser(res.user);
          setCallType(data.callType || 'audio');
          setCallInitialStatus('incoming');
          setIncomingCallOffer(data.offer);
          setCallModalOpen(true);
        })
        .catch(() => {
          setCallTargetUser({
            id: data.from,
            username: data.from,
            displayName: data.from,
            avatarColor: 'bg-indigo-600',
            bio: '',
            skills: [],
            createdAt: '',
            lastActive: '',
            isOnline: true,
          });
          setCallType(data.callType || 'audio');
          setCallInitialStatus('incoming');
          setIncomingCallOffer(data.offer);
          setCallModalOpen(true);
        });
    });

    return () => {
      cleanReq();
      cleanAcc();
      cleanMsg();
      cleanCall();
    };
  }, [currentUser, chatModalOpen, activeChatFriend?.username]);

  // Live Ticking Countdown for Active Pulse Sprints
  useEffect(() => {
    const timer = setInterval(() => {
      setPulses((prev) =>
        prev.map((p) => ({
          ...p,
          remainingSeconds: p.remainingSeconds > 0 ? p.remainingSeconds - 1 : 1500,
        }))
      );
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
    }, 2600);
  };

  const formatTimer = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  // Interactive Handlers
  const handleTogglePulseJoin = (pulseId: string) => {
    setPulses((prev) =>
      prev.map((p) => {
        if (p.id !== pulseId) return p;
        const joining = !p.isJoined;
        showToast(joining ? `Joined "${p.title}" focus sprint` : `Left "${p.title}"`);
        return {
          ...p,
          isJoined: joining,
          participantsCount: p.participantsCount + (joining ? 1 : -1),
        };
      })
    );
  };

  const handleStartNewPulse = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newPulseTitle.trim() || '25m Deep Focus Sprint';
    const created: PulseSprint = {
      id: `pulse-${Date.now()}`,
      title,
      hostHandle: user.handle,
      participantsCount: 1,
      remainingSeconds: 1500,
      isJoined: true,
    };
    setPulses((prev) => [created, ...prev]);
    setNewPulseTitle('');
    setShowStartPulseInput(false);
    showToast('Started 25-minute Pulse sprint');
  };

  const handleToggleLike = (postId: string) => {
    setPosts((prev) =>
      prev.map((p) =>
        p.id === postId
          ? {
              ...p,
              isLiked: !p.isLiked,
              likes: p.likes + (p.isLiked ? -1 : 1),
            }
          : p
      )
    );
  };

  const handleToggleBookmark = (postId: string) => {
    setPosts((prev) =>
      prev.map((p) => {
        if (p.id !== postId) return p;
        const next = !p.isBookmarked;
        showToast(next ? 'Saved to bookmarks' : 'Removed from bookmarks');
        return { ...p, isBookmarked: next };
      })
    );
  };

  const handleJoinLoop = (postId: string) => {
    setPosts((prev) =>
      prev.map((p) => {
        if (p.id !== postId || !p.openLoop) return p;
        const joining = !p.openLoop.isJoined;
        const updatedParticipants = joining
          ? [...p.openLoop.participants, user.handle]
          : p.openLoop.participants.filter((h) => h !== user.handle);
        showToast(
          joining
            ? 'You joined this Open Loop! Collaboration channel unlocked.'
            : 'Left Open Loop'
        );
        return {
          ...p,
          openLoop: {
            ...p.openLoop,
            isJoined: joining,
            participants: updatedParticipants,
          },
        };
      })
    );
  };

  const handleVotePoll = (postId: string, optionId: string) => {
    setPosts((prev) =>
      prev.map((p) => {
        if (p.id !== postId || !p.poll) return p;
        const prevVote = p.poll.votedOptionId;
        if (prevVote === optionId) return p;
        return {
          ...p,
          poll: {
            ...p.poll,
            votedOptionId: optionId,
            options: p.poll.options.map((opt) => {
              if (opt.id === optionId) return { ...opt, votes: opt.votes + 1 };
              if (opt.id === prevVote) return { ...opt, votes: Math.max(0, opt.votes - 1) };
              return opt;
            }),
          },
        };
      })
    );
  };

  const handleAddComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCommentPostId || !newCommentText.trim()) return;
    const commentObj: CommentItem = {
      id: `c-${Date.now()}`,
      author: {
        name: user.name,
        handle: user.handle,
        initials: user.initials,
        avatarColor: user.avatarColor,
      },
      text: newCommentText.trim(),
      createdAt: 'Just now',
    };
    setPosts((prev) =>
      prev.map((p) =>
        p.id === activeCommentPostId
          ? { ...p, comments: [...p.comments, commentObj] }
          : p
      )
    );
    setNewCommentText('');
  };

  const handlePublishNewPost = (
    draft: Omit<
      Post,
      'id' | 'author' | 'createdAt' | 'likes' | 'isLiked' | 'isBookmarked' | 'comments'
    >
  ) => {
    const authorId = currentUser ? currentUser.id : user.id;
    const authorName = currentUser ? (currentUser.displayName || currentUser.username) : user.name;
    const authorHandle = currentUser ? `@${currentUser.username}` : user.handle;
    const authorInitials = (currentUser ? (currentUser.displayName || currentUser.username) : user.name)
      .substring(0, 2)
      .toUpperCase();
    const authorAvatarColor = currentUser ? (currentUser.avatarColor || 'bg-indigo-600') : user.avatarColor;

    const newPost: Post = {
      ...draft,
      id: `post-${Date.now()}`,
      author: {
        id: authorId,
        name: authorName,
        handle: authorHandle,
        initials: authorInitials,
        avatarColor: authorAvatarColor,
      },
      createdAt: 'Just now',
      likes: 1,
      isLiked: true,
      isBookmarked: false,
      comments: [],
    };
    setPosts((prev) => [newPost, ...prev]);
    setRemixTarget(null);
    if (draft.type === 'spark') {
      setActiveTab('sparks');
      showToast('Spark published to vertical feed');
    } else {
      setActiveTab('home');
      setSelectedOrbitSlug(null);
      showToast('Published to your Orbit feed');
    }
  };

  // Social Action Handlers
  const handleLogOut = () => {
    clearStoredToken();
    setCurrentUser(null);
    socket.disconnect();
    setUserMenuOpen(false);
    showToast('Signed out of ORBIT');
  };

  const handleStartCallWithFriend = (target: SocialUser, type: 'audio' | 'video') => {
    if (!currentUser) {
      setAuthModalMode('login');
      setAuthModalOpen(true);
      return;
    }
    setCallTargetUser(target);
    setCallType(type);
    setCallInitialStatus('outgoing');
    setIncomingCallOffer(null);
    setCallModalOpen(true);
  };

  const handleOpenChatWithFriend = (friend: SocialUser) => {
    if (!currentUser) {
      setAuthModalMode('login');
      setAuthModalOpen(true);
      return;
    }
    setActiveChatFriend(friend);
    setChatModalOpen(true);
  };

  const handleOpenUserProfile = async (userOrUsername: SocialUser | string) => {
    if (typeof userOrUsername === 'string') {
      try {
        const clean = userOrUsername.replace(/^@/, '');
        const res = await api.getUserProfile(clean);
        setViewingProfileUser(res.user);
        setUserProfileModalOpen(true);
      } catch {
        showToast(`User ${userOrUsername} not found`);
      }
    } else {
      setViewingProfileUser(userOrUsername);
      setUserProfileModalOpen(true);
    }
  };

  const handleSendFriendRequest = async (targetUsername: string) => {
    if (!currentUser) {
      setAuthModalMode('login');
      setAuthModalOpen(true);
      return;
    }
    try {
      await api.sendFriendRequest(targetUsername);
      showToast(`Friend request sent to @${targetUsername}`);
      if (viewingProfileUser) {
        setViewingProfileUser({
          ...viewingProfileUser,
          relationship: 'request_sent',
        });
      }
    } catch (err: any) {
      showToast(err.message || 'Failed to send request');
    }
  };

  const handleAcceptFriendRequest = async (requestId: string) => {
    try {
      await api.respondFriendRequest(requestId, 'accept');
      showToast('Friend request accepted!');
      setPendingRequestsCount((c) => Math.max(0, c - 1));
      if (viewingProfileUser) {
        setViewingProfileUser({
          ...viewingProfileUser,
          relationship: 'friends',
          friendsCount: (viewingProfileUser.friendsCount || 0) + 1,
        });
      }
    } catch (err: any) {
      showToast(err.message || 'Failed to accept request');
    }
  };

  const handleRemoveFriend = async (friendUsername: string) => {
    try {
      await api.removeFriend(friendUsername);
      showToast(`Removed @${friendUsername} from friends`);
      if (viewingProfileUser) {
        setViewingProfileUser({
          ...viewingProfileUser,
          relationship: 'none',
          friendsCount: Math.max(0, (viewingProfileUser.friendsCount || 1) - 1),
        });
      }
    } catch (err: any) {
      showToast(err.message || 'Failed to remove friend');
    }
  };

  const handleToggleJoinOrbit = (orbitId: string) => {
    setOrbits((prev) =>
      prev.map((o) => {
        if (o.id !== orbitId) return o;
        const joining = !o.isJoined;
        showToast(joining ? `Joined ${o.name}` : `Left ${o.name}`);
        return {
          ...o,
          isJoined: joining,
          memberCount: o.memberCount + (joining ? 1 : -1),
        };
      })
    );
  };

  const handleOpenOrbitRoom = (slug: string) => {
    setSelectedOrbitSlug(slug);
    setActiveTab('orbits');
    setOrbitCapsuleExpanded(false);
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const updatedSkills = editSkills
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    setUser((prev) => ({
      ...prev,
      name: editName.trim() || prev.name,
      bio: editBio.trim(),
      skills: updatedSkills.length > 0 ? updatedSkills : prev.skills,
    }));
    setEditProfileOpen(false);
    showToast('Profile updated');
  };

  // Filtered Feed Posts
  const filteredFeedPosts = useMemo(() => {
    const nonSparkPosts = posts.filter((p) => p.type !== 'spark');
    if (feedFilter === 'loops') return nonSparkPosts.filter((p) => Boolean(p.openLoop));
    if (feedFilter === 'media')
      return nonSparkPosts.filter((p) => p.media && p.media.length > 0);
    if (feedFilter === 'polls') return nonSparkPosts.filter((p) => Boolean(p.poll));
    return nonSparkPosts;
  }, [posts, feedFilter]);

  const activeOrbit = useMemo(
    () => orbits.find((o) => o.slug === selectedOrbitSlug) || null,
    [orbits, selectedOrbitSlug]
  );

  const activeCommentPost = useMemo(
    () => posts.find((p) => p.id === activeCommentPostId) || null,
    [posts, activeCommentPostId]
  );

  return (
    <div className={darkMode ? 'dark' : ''}>
      <div className="min-h-dvh bg-[#F8F9FA] dark:bg-[#0A0C10] text-[#111827] dark:text-[#F3F4F6] transition-colors flex flex-col">
        {/* ==================================================================
            MINIMAL TOP BAR (Only Logo, Theme Toggle, Notifications Bell)
        ================================================================== */}
        <header className="sticky top-0 z-30 h-16 bg-[#F8F9FA]/90 dark:bg-[#0A0C10]/90 backdrop-blur-md border-b border-[#EAECEF] dark:border-[#1F2430]">
          <div className="max-w-3xl mx-auto h-full px-4 flex items-center justify-between">
            <button
              type="button"
              onClick={() => {
                setActiveTab('home');
                setSelectedOrbitSlug(null);
              }}
              className="flex items-center gap-2.5 min-h-[44px]"
            >
              <div className="w-8 h-8 rounded-full bg-[#4F46E5] flex items-center justify-center text-white font-bold text-sm tracking-tight">
                O
              </div>
              <span className="font-bold tracking-tight text-lg text-[#111827] dark:text-[#F3F4F6]">
                ORBIT
              </span>
            </button>

            <div className="flex items-center gap-1.5 sm:gap-2">
              {/* Friends & Connections Button */}
              <button
                type="button"
                onClick={() => {
                  if (!currentUser) {
                    setAuthModalMode('login');
                    setAuthModalOpen(true);
                  } else {
                    setFriendsModalTab('friends');
                    setFriendsModalOpen(true);
                  }
                }}
                aria-label="Friends & Connections"
                title="Friends & Connections"
                className="relative w-11 h-11 rounded-full flex items-center justify-center text-gray-600 dark:text-gray-300 hover:bg-gray-200/60 dark:hover:bg-white/5 transition-colors"
              >
                <Users className="w-5 h-5" />
                {pendingRequestsCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center shadow-xs">
                    {pendingRequestsCount}
                  </span>
                )}
              </button>

              {/* Direct Messages Button */}
              <button
                type="button"
                onClick={() => {
                  if (!currentUser) {
                    setAuthModalMode('login');
                    setAuthModalOpen(true);
                  } else {
                    setFriendsModalTab('friends');
                    setFriendsModalOpen(true);
                  }
                }}
                aria-label="Direct Messages"
                title="Direct Messages"
                className="relative w-11 h-11 rounded-full flex items-center justify-center text-gray-600 dark:text-gray-300 hover:bg-gray-200/60 dark:hover:bg-white/5 transition-colors"
              >
                <MessageCircle className="w-5 h-5" />
                {unreadMessagesCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-[#4F46E5] text-white text-[10px] font-bold flex items-center justify-center shadow-xs">
                    {unreadMessagesCount}
                  </span>
                )}
              </button>

              {/* Light / Dark Mode Toggle */}
              <button
                type="button"
                onClick={() => setDarkMode((d) => !d)}
                aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
                className="w-11 h-11 rounded-full flex items-center justify-center text-gray-600 dark:text-gray-300 hover:bg-gray-200/60 dark:hover:bg-white/5 transition-colors"
              >
                {darkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
              </button>

              {/* User Account Pill or Sign In Button */}
              {currentUser ? (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setUserMenuOpen((o) => !o)}
                    className="min-h-[40px] pl-1.5 pr-3 py-1 rounded-full bg-white dark:bg-[#13161E] border border-[#EAECEF] dark:border-[#1F2430] flex items-center gap-2 hover:border-[#4F46E5] transition-colors"
                  >
                    <div
                      className={`w-7 h-7 rounded-full ${
                        currentUser.avatarColor || 'bg-indigo-600'
                      } text-white font-bold text-xs flex items-center justify-center`}
                    >
                      {(currentUser.displayName || currentUser.username)
                        .substring(0, 2)
                        .toUpperCase()}
                    </div>
                    <span className="text-xs font-semibold max-w-[80px] sm:max-w-[110px] truncate text-[#111827] dark:text-[#F3F4F6]">
                      @{currentUser.username}
                    </span>
                    <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  </button>

                  {userMenuOpen && (
                    <>
                      <div
                        className="fixed inset-0 z-10"
                        onClick={() => setUserMenuOpen(false)}
                      />
                      <div className="absolute right-0 top-12 z-20 w-56 rounded-2xl bg-white dark:bg-[#1A1E29] border border-[#EAECEF] dark:border-[#262C3A] py-1.5 shadow-xl space-y-1">
                        <div className="px-4 py-2 border-b border-[#EAECEF] dark:border-[#262C3A]">
                          <span className="text-xs font-bold block truncate">
                            {currentUser.displayName || currentUser.username}
                          </span>
                          <span className="text-[11px] text-gray-500 dark:text-gray-400 font-mono">
                            @{currentUser.username}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setUserMenuOpen(false);
                            setActiveTab('profile');
                          }}
                          className="w-full px-4 py-2 text-left text-xs font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-white/5 flex items-center gap-2"
                        >
                          <User className="w-3.5 h-3.5" />
                          <span>My Profile</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setUserMenuOpen(false);
                            setFriendsModalOpen(true);
                          }}
                          className="w-full px-4 py-2 text-left text-xs font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-white/5 flex items-center gap-2"
                        >
                          <Users className="w-3.5 h-3.5" />
                          <span>Friends & Discovery</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleLogOut}
                          className="w-full px-4 py-2 text-left text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-gray-50 dark:hover:bg-white/5 flex items-center gap-2 border-t border-[#EAECEF] dark:border-[#262C3A]"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          <span>Sign Out</span>
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setAuthModalMode('login');
                    setAuthModalOpen(true);
                  }}
                  className="min-h-[40px] px-3.5 rounded-full bg-[#4F46E5] hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-xs"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Sign In</span>
                </button>
              )}
            </div>
          </div>
        </header>

        {/* ==================================================================
            MAIN CONTENT VIEWPORT
        ================================================================== */}
        <main className="flex-1 pb-24">
          {/* ----------------------------------------------------------------
              VIEW A: HOME (/) — Calm, Mixed-Media Collaborative Feed
          ---------------------------------------------------------------- */}
          {activeTab === 'home' && (
            <div className="max-w-2xl mx-auto px-4 pt-4 space-y-5">
              {/* Real Human Social Welcome Banner for Guests */}
              {!currentUser && (
                <div className="p-4 rounded-3xl bg-gradient-to-r from-indigo-500/10 via-purple-500/10 to-transparent border border-indigo-500/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-bold text-[#4F46E5] dark:text-indigo-400">
                      <ShieldCheck className="w-4 h-4" />
                      <span>Real Human Social Network</span>
                    </div>
                    <p className="text-xs text-gray-600 dark:text-gray-300 mt-1">
                      No bots or fake accounts. Register with just a unique username and password to connect with real friends, chat in real-time, and make WebRTC voice & video calls.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setAuthModalMode('register');
                        setAuthModalOpen(true);
                      }}
                      className="min-h-[38px] px-4 rounded-xl bg-[#4F46E5] text-white text-xs font-semibold hover:bg-indigo-700 transition-colors shadow-xs"
                    >
                      Create Account
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthModalMode('login');
                        setAuthModalOpen(true);
                      }}
                      className="min-h-[38px] px-3.5 rounded-xl border border-gray-300 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/5 transition-colors"
                    >
                      Sign In
                    </button>
                  </div>
                </div>
              )}
              {/* Compact Single-Row Live Pulse Strip */}
              <section aria-label="Live Pulse Sprints" className="space-y-2.5">
                <div className="flex items-center gap-2.5 overflow-x-auto pb-1 no-scrollbar">
                  <button
                    type="button"
                    onClick={() => setShowStartPulseInput((s) => !s)}
                    className="min-h-[44px] px-3.5 rounded-full bg-[#F43F5E] text-white text-xs font-semibold flex items-center gap-1.5 shrink-0 transition-transform active:scale-95"
                  >
                    <Flame className="w-4 h-4 fill-current" />
                    <span>Start Pulse</span>
                  </button>

                  {pulses.map((pulse) => (
                    <div
                      key={pulse.id}
                      className="min-h-[44px] pl-3.5 pr-1.5 py-1 rounded-full bg-white dark:bg-[#13161E] border border-[#EAECEF] dark:border-[#1F2430] flex items-center gap-2.5 shrink-0"
                    >
                      <span className="w-2 h-2 rounded-full bg-[#F43F5E] animate-pulse" />
                      <span className="text-xs font-medium text-[#111827] dark:text-[#F3F4F6] max-w-[140px] truncate">
                        {pulse.title}
                      </span>
                      <span className="text-xs font-mono font-semibold text-[#F43F5E]">
                        {formatTimer(pulse.remainingSeconds)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleTogglePulseJoin(pulse.id)}
                        className={`min-h-[34px] px-3 rounded-full text-xs font-semibold transition-colors ${
                          pulse.isJoined
                            ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                            : 'bg-[#F8F9FA] dark:bg-[#0A0C10] text-[#111827] dark:text-[#F3F4F6] border border-[#EAECEF] dark:border-[#1F2430]'
                        }`}
                      >
                        {pulse.isJoined ? `In (${pulse.participantsCount})` : 'Join'}
                      </button>
                    </div>
                  ))}
                </div>

                {showStartPulseInput && (
                  <form
                    onSubmit={handleStartNewPulse}
                    className="flex items-center gap-2 p-2 rounded-2xl bg-white dark:bg-[#13161E] border border-[#EAECEF] dark:border-[#1F2430]"
                  >
                    <input
                      type="text"
                      value={newPulseTitle}
                      onChange={(e) => setNewPulseTitle(e.target.value)}
                      placeholder="What are you focusing on for 25m?"
                      className="flex-1 min-h-[40px] px-3 bg-transparent text-sm focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="min-h-[40px] px-4 rounded-xl bg-[#F43F5E] text-white text-xs font-semibold"
                    >
                      Go Live
                    </button>
                  </form>
                )}
              </section>

              {/* Simple 4-Tab Filter Pill Bar */}
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'loops', label: 'Open Loops' },
                  { id: 'media', label: 'Media' },
                  { id: 'polls', label: 'Polls' },
                ].map((tab) => {
                  const active = feedFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setFeedFilter(tab.id as typeof feedFilter)}
                      className={`min-h-[44px] px-4 rounded-full text-sm font-medium transition-colors shrink-0 ${
                        active
                          ? 'bg-[#4F46E5] text-white'
                          : 'bg-white dark:bg-[#13161E] text-gray-600 dark:text-gray-300 border border-[#EAECEF] dark:border-[#1F2430] hover:border-gray-300 dark:hover:border-gray-700'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {/* Mixed-Media Collaborative Feed Stream */}
              <div className="space-y-4">
                {filteredFeedPosts.map((post) => (
                  <FeedCard
                    key={post.id}
                    post={post}
                    onToggleLike={handleToggleLike}
                    onToggleBookmark={handleToggleBookmark}
                    onJoinLoop={handleJoinLoop}
                    onVotePoll={handleVotePoll}
                    onOpenComments={(p) => setActiveCommentPostId(p.id)}
                    onRemix={(p) => {
                      setRemixTarget(p);
                      setComposerOpen(true);
                    }}
                    onSelectOrbit={handleOpenOrbitRoom}
                    onOpenLightbox={(item) => setLightboxItem(item)}
                    onToast={showToast}
                    globalMuted={globalMuted}
                    onToggleGlobalMute={() => setGlobalMuted((m) => !m)}
                    onViewProfile={handleOpenUserProfile}
                  />
                ))}
              </div>
            </div>
          )}

          {/* ----------------------------------------------------------------
              VIEW B: SPARKS & EXPLORE (/sparks)
          ---------------------------------------------------------------- */}
          {activeTab === 'sparks' && (
            <SparksExploreView
              posts={posts}
              orbits={orbits}
              onToggleLike={handleToggleLike}
              onJoinLoop={handleJoinLoop}
              onOpenComments={(p) => setActiveCommentPostId(p.id)}
              onRemix={(p) => {
                setRemixTarget(p);
                setComposerOpen(true);
              }}
              onSelectOrbit={handleOpenOrbitRoom}
              onToggleJoinOrbit={handleToggleJoinOrbit}
              globalMuted={globalMuted}
              onToggleGlobalMute={() => setGlobalMuted((m) => !m)}
              onViewProfile={handleOpenUserProfile}
            />
          )}

          {/* ----------------------------------------------------------------
              VIEW D: ORBITS — Focused Communities (/orbits & /orbits/[slug])
          ---------------------------------------------------------------- */}
          {activeTab === 'orbits' && !activeOrbit && (
            <div className="max-w-2xl mx-auto px-4 pt-5 space-y-5">
              <div>
                <h1 className="text-xl font-bold text-[#111827] dark:text-[#F3F4F6]">
                  Orbits
                </h1>
                <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                  Focused spaces for shared craft, open loops, and quiet momentum.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {orbits.map((orbit) => (
                  <div
                    key={orbit.id}
                    className="p-5 rounded-2xl bg-white dark:bg-[#13161E] border border-[#EAECEF] dark:border-[#1F2430] flex flex-col justify-between gap-4"
                  >
                    <button
                      type="button"
                      onClick={() => handleOpenOrbitRoom(orbit.slug)}
                      className="text-left space-y-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="w-11 h-11 rounded-2xl bg-[#F8F9FA] dark:bg-[#0A0C10] border border-[#EAECEF] dark:border-[#1F2430] flex items-center justify-center text-xl">
                          {orbit.icon}
                        </span>
                        <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                          {orbit.activeNow} online
                        </span>
                      </div>
                      <div>
                        <h2 className="text-base font-bold text-[#111827] dark:text-[#F3F4F6]">
                          {orbit.name}
                        </h2>
                        <p className="text-sm text-gray-600 dark:text-gray-400 mt-1 line-clamp-2">
                          {orbit.description}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center justify-between pt-3 border-t border-[#EAECEF] dark:border-[#1F2430]">
                      <span className="text-xs text-gray-500 dark:text-gray-400 flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5" />
                        {orbit.memberCount.toLocaleString()} members
                      </span>
                      <button
                        type="button"
                        onClick={() => handleToggleJoinOrbit(orbit.id)}
                        className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold transition-colors ${
                          orbit.isJoined
                            ? 'bg-gray-100 dark:bg-white/10 text-gray-700 dark:text-gray-200'
                            : 'bg-[#4F46E5] text-white'
                        }`}
                      >
                        {orbit.isJoined ? 'Joined' : 'Join'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Orbit Room (/orbits/[slug]) */}
          {activeTab === 'orbits' && activeOrbit && (
            <div className="max-w-2xl mx-auto px-4 pt-4 space-y-5">
              {/* Back + Room Header */}
              <div className="p-5 rounded-2xl bg-white dark:bg-[#13161E] border border-[#EAECEF] dark:border-[#1F2430] space-y-4">
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setSelectedOrbitSlug(null)}
                    className="min-h-[44px] px-3 -ml-2 rounded-xl inline-flex items-center gap-1.5 text-sm font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/5"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>All Orbits</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleToggleJoinOrbit(activeOrbit.id)}
                    className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold ${
                      activeOrbit.isJoined
                        ? 'bg-gray-100 dark:bg-white/10 text-gray-700 dark:text-gray-200'
                        : 'bg-[#4F46E5] text-white'
                    }`}
                  >
                    {activeOrbit.isJoined ? 'Joined' : 'Join Orbit'}
                  </button>
                </div>

                <div className="flex items-start gap-3.5">
                  <div className="w-12 h-12 rounded-2xl bg-[#F8F9FA] dark:bg-[#0A0C10] border border-[#EAECEF] dark:border-[#1F2430] flex items-center justify-center text-2xl shrink-0">
                    {activeOrbit.icon}
                  </div>
                  <div>
                    <h1 className="text-xl font-bold">{activeOrbit.name}</h1>
                    <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
                      {activeOrbit.description}
                    </p>
                  </div>
                </div>

                {/* Collapsible Pinned Orbit Capsule */}
                <div className="rounded-xl bg-[#F8F9FA] dark:bg-[#0A0C10] border border-[#EAECEF] dark:border-[#1F2430] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setOrbitCapsuleExpanded((e) => !e)}
                    className="w-full min-h-[44px] px-4 flex items-center justify-between text-xs font-semibold text-gray-700 dark:text-gray-300"
                  >
                    <span className="flex items-center gap-2">
                      <Layers className="w-4 h-4 text-[#4F46E5]" />
                      <span>
                        Pinned Orbit Capsule ({activeOrbit.pinnedResources.length})
                      </span>
                    </span>
                    {orbitCapsuleExpanded ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>

                  {orbitCapsuleExpanded && (
                    <div className="px-4 pb-3.5 pt-1 space-y-2 border-t border-[#EAECEF] dark:border-[#1F2430]">
                      {activeOrbit.pinnedResources.map((res, i) => (
                        <div
                          key={i}
                          onClick={() => showToast(`Opened "${res.title}"`)}
                          className="min-h-[40px] px-3 py-2 rounded-lg bg-white dark:bg-[#13161E] border border-[#EAECEF] dark:border-[#1F2430] flex items-center justify-between text-xs cursor-pointer"
                        >
                          <span className="font-medium">{res.title}</span>
                          <span className="inline-flex items-center gap-1 text-[#4F46E5] dark:text-indigo-400">
                            {res.tag}
                            <ExternalLink className="w-3 h-3" />
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Filtered Orbit Feed */}
              <div className="space-y-4">
                {posts
                  .filter((p) => p.orbitSlug === activeOrbit.slug && p.type !== 'spark')
                  .map((post) => (
                    <FeedCard
                      key={post.id}
                      post={post}
                      onToggleLike={handleToggleLike}
                      onToggleBookmark={handleToggleBookmark}
                      onJoinLoop={handleJoinLoop}
                      onVotePoll={handleVotePoll}
                      onOpenComments={(p) => setActiveCommentPostId(p.id)}
                      onRemix={(p) => {
                        setRemixTarget(p);
                        setComposerOpen(true);
                      }}
                      onSelectOrbit={handleOpenOrbitRoom}
                      onOpenLightbox={(item) => setLightboxItem(item)}
                      onToast={showToast}
                      globalMuted={globalMuted}
                      onToggleGlobalMute={() => setGlobalMuted((m) => !m)}
                      onViewProfile={handleOpenUserProfile}
                    />
                  ))}
              </div>
            </div>
          )}

          {/* ----------------------------------------------------------------
              VIEW E: PROFILE & PROOF-OF-WORK (/profile)
          ---------------------------------------------------------------- */}
          {activeTab === 'profile' && (
            <div className="max-w-2xl mx-auto px-4 pt-5 space-y-5">
              {currentUser ? (
                /* Authenticated Real User Profile Card */
                <div className="p-5 rounded-3xl bg-white dark:bg-[#13161E] border border-[#EAECEF] dark:border-[#1F2430] space-y-4 shadow-xs">
                  <div className="flex items-start justify-between gap-4 flex-wrap">
                    <div className="flex items-center gap-3.5">
                      <div className="relative">
                        <div
                          className={`w-16 h-16 rounded-2xl ${
                            currentUser.avatarColor || 'bg-indigo-600'
                          } text-white font-bold text-xl flex items-center justify-center shrink-0 shadow-md`}
                        >
                          {(currentUser.displayName || currentUser.username)
                            .substring(0, 2)
                            .toUpperCase()}
                        </div>
                        <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full border-2 border-white dark:border-[#13161E] bg-emerald-500" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h1 className="text-lg font-bold text-[#111827] dark:text-[#F3F4F6]">
                            {currentUser.displayName || currentUser.username}
                          </h1>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                            <ShieldCheck className="w-3 h-3" />
                            <span>Real Human</span>
                          </span>
                        </div>
                        <p className="text-sm text-gray-500 dark:text-gray-400 font-mono mt-0.5">
                          @{currentUser.username}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditName(currentUser.displayName || currentUser.username);
                          setEditBio(currentUser.bio || '');
                          setEditSkills(currentUser.skills?.join(', ') || 'TypeScript, UI Design');
                          setEditProfileOpen(true);
                        }}
                        className="min-h-[40px] px-3.5 rounded-xl border border-[#EAECEF] dark:border-[#1F2430] text-xs font-semibold flex items-center gap-1.5 hover:bg-gray-50 dark:hover:bg-white/5 transition-colors"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit Profile</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleLogOut}
                        className="min-h-[40px] px-3 rounded-xl border border-rose-200 dark:border-rose-950/60 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors flex items-center gap-1.5"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>Sign Out</span>
                      </button>
                    </div>
                  </div>

                  <p className="text-sm text-gray-700 dark:text-gray-300 leading-relaxed">
                    {currentUser.bio || 'Product engineer & spatial interface explorer.'}
                  </p>

                  {/* Real Social Action Bar */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setFriendsModalTab('friends');
                        setFriendsModalOpen(true);
                      }}
                      className="p-3 rounded-2xl bg-[#F8F9FA] dark:bg-[#0A0C10] border border-[#EAECEF] dark:border-[#1F2430] text-left hover:border-[#4F46E5] transition-colors"
                    >
                      <span className="text-[11px] font-semibold text-gray-500 dark:text-gray-400 block">
                        Friends & Network
                      </span>
                      <span className="text-base font-bold text-[#111827] dark:text-[#F3F4F6] flex items-center gap-1.5 mt-0.5">
                        <Users className="w-4 h-4 text-[#4F46E5]" />
                        <span>Manage Friends</span>
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setFriendsModalTab('find');
                        setFriendsModalOpen(true);
                      }}
                      className="p-3 rounded-2xl bg-[#F8F9FA] dark:bg-[#0A0C10] border border-[#EAECEF] dark:border-[#1F2430] text-left hover:border-[#4F46E5] transition-colors"
                    >
                      <span className="text-[11px] font-semibold text-gray-500 dark:text-gray-400 block">
                        Discover Humans
                      </span>
                      <span className="text-base font-bold text-[#111827] dark:text-[#F3F4F6] flex items-center gap-1.5 mt-0.5">
                        <Search className="w-4 h-4 text-emerald-500" />
                        <span>Find Users</span>
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setFriendsModalTab('requests');
                        setFriendsModalOpen(true);
                      }}
                      className="p-3 rounded-2xl bg-[#F8F9FA] dark:bg-[#0A0C10] border border-[#EAECEF] dark:border-[#1F2430] text-left hover:border-[#4F46E5] transition-colors col-span-2 sm:col-span-1"
                    >
                      <span className="text-[11px] font-semibold text-gray-500 dark:text-gray-400 block">
                        Pending Requests
                      </span>
                      <span className="text-base font-bold text-[#111827] dark:text-[#F3F4F6] flex items-center gap-1.5 mt-0.5">
                        <Clock className="w-4 h-4 text-[#F43F5E]" />
                        <span>{pendingRequestsCount} Pending</span>
                      </span>
                    </button>
                  </div>
                </div>
              ) : (
                /* Guest Sign-In Prompt Card */
                <div className="p-8 rounded-3xl bg-white dark:bg-[#13161E] border border-[#EAECEF] dark:border-[#1F2430] text-center space-y-4 shadow-sm">
                  <div className="w-16 h-16 rounded-3xl bg-indigo-50 dark:bg-indigo-950/40 text-[#4F46E5] flex items-center justify-center mx-auto text-2xl font-bold">
                    <User className="w-8 h-8" />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold text-[#111827] dark:text-[#F3F4F6]">
                      Claim Your Unique ORBIT Account
                    </h2>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 max-w-sm mx-auto leading-relaxed">
                      Only real people. No bots, fake accounts, or pre-populated profiles. Register with just a unique username and password.
                    </p>
                  </div>
                  <div className="flex items-center justify-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setAuthModalMode('register');
                        setAuthModalOpen(true);
                      }}
                      className="min-h-[44px] px-6 rounded-xl bg-[#4F46E5] hover:bg-indigo-700 text-white text-xs font-semibold transition-colors shadow-sm"
                    >
                      Create Account
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthModalMode('login');
                        setAuthModalOpen(true);
                      }}
                      className="min-h-[44px] px-5 rounded-xl border border-gray-300 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/5 transition-colors"
                    >
                      Sign In
                    </button>
                  </div>
                </div>
              )}

              {/* Minimalist Profile Stats & Heatmap */}
              <div className="p-5 rounded-3xl bg-white dark:bg-[#13161E] border border-[#EAECEF] dark:border-[#1F2430] space-y-4 shadow-xs">
                  <div className="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400 mb-2">
                    <span className="font-medium">12-Week Ship Log</span>
                    <span>Consistent momentum</span>
                  </div>
                  <div className="grid grid-flow-col grid-rows-7 gap-1 overflow-x-auto py-1">
                    {user.streakWeeks.map((level, i) => {
                      const bg =
                        level === 0
                          ? 'bg-gray-100 dark:bg-white/5'
                          : level === 1
                          ? 'bg-indigo-200 dark:bg-indigo-950'
                          : level === 2
                          ? 'bg-indigo-400 dark:bg-indigo-800'
                          : level === 3
                          ? 'bg-indigo-500 dark:bg-indigo-600'
                          : 'bg-[#4F46E5] dark:bg-indigo-400';
                      return (
                        <div
                          key={i}
                          className={`w-3 h-3 rounded-[3px] ${bg}`}
                          title={`Activity level ${level}`}
                        />
                      );
                    })}
                  </div>
                </div>

              {/* Clean Profile Content Tabs */}
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                {[
                  { id: 'posts', label: 'Posts & Media' },
                  { id: 'sparks', label: 'Sparks' },
                  { id: 'loops', label: 'Open Loops' },
                  { id: 'saved', label: 'Saved' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setProfileTab(tab.id as typeof profileTab)}
                    className={`min-h-[44px] px-4 rounded-full text-sm font-medium shrink-0 transition-colors ${
                      profileTab === tab.id
                        ? 'bg-[#4F46E5] text-white'
                        : 'bg-white dark:bg-[#13161E] border border-[#EAECEF] dark:border-[#1F2430] text-gray-600 dark:text-gray-300'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Filtered Profile Items */}
              <div className="space-y-4">
                {(() => {
                  const list = posts.filter((p) => {
                    if (profileTab === 'saved') return p.isBookmarked;
                    if (profileTab === 'sparks') return p.type === 'spark';
                    if (profileTab === 'loops')
                      return Boolean(p.openLoop && p.openLoop.isJoined);
                    return p.author.id === user.id || p.isLiked;
                  });

                  if (list.length === 0) {
                    return (
                      <div className="p-8 rounded-2xl bg-white dark:bg-[#13161E] border border-[#EAECEF] dark:border-[#1F2430] text-center text-sm text-gray-500 dark:text-gray-400">
                        Nothing here yet. Tap <span className="font-semibold">+</span> below
                        to share your first artifact.
                      </div>
                    );
                  }

                  return list.map((post) => (
                    <FeedCard
                      key={post.id}
                      post={post}
                      onToggleLike={handleToggleLike}
                      onToggleBookmark={handleToggleBookmark}
                      onJoinLoop={handleJoinLoop}
                      onVotePoll={handleVotePoll}
                      onOpenComments={(p) => setActiveCommentPostId(p.id)}
                      onRemix={(p) => {
                        setRemixTarget(p);
                        setComposerOpen(true);
                      }}
                      onSelectOrbit={handleOpenOrbitRoom}
                      onOpenLightbox={(item) => setLightboxItem(item)}
                      onToast={showToast}
                      globalMuted={globalMuted}
                      onToggleGlobalMute={() => setGlobalMuted((m) => !m)}
                      onViewProfile={handleOpenUserProfile}
                    />
                  ));
                })()}
              </div>
            </div>
          )}
        </main>

        {/* ==================================================================
            5-ICON THUMB-FRIENDLY BOTTOM NAVIGATION BAR
        ================================================================== */}
        <nav
          aria-label="Primary Navigation"
          className="fixed bottom-0 inset-x-0 z-30 h-18 bg-white/95 dark:bg-[#13161E]/95 backdrop-blur-md border-t border-[#EAECEF] dark:border-[#1F2430]"
        >
          <div className="max-w-lg mx-auto h-full px-3 flex items-center justify-around">
            <button
              type="button"
              onClick={() => {
                setActiveTab('home');
                setSelectedOrbitSlug(null);
              }}
              aria-label="Home"
              className={`min-w-[56px] min-h-[48px] rounded-2xl flex flex-col items-center justify-center gap-0.5 transition-colors ${
                activeTab === 'home'
                  ? 'text-[#4F46E5] dark:text-indigo-400'
                  : 'text-gray-500 dark:text-gray-400'
              }`}
            >
              <Home className="w-5 h-5" />
              <span className="text-[11px] font-medium">Home</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('sparks')}
              aria-label="Sparks"
              className={`min-w-[56px] min-h-[48px] rounded-2xl flex flex-col items-center justify-center gap-0.5 transition-colors ${
                activeTab === 'sparks'
                  ? 'text-[#4F46E5] dark:text-indigo-400'
                  : 'text-gray-500 dark:text-gray-400'
              }`}
            >
              <Flame className="w-5 h-5" />
              <span className="text-[11px] font-medium">Sparks</span>
            </button>

            {/* Center + Create Action */}
            <button
              type="button"
              onClick={() => {
                setRemixTarget(null);
                setComposerOpen(true);
              }}
              aria-label="Create post, Spark, or Open Loop"
              className="w-12 h-12 rounded-2xl bg-[#4F46E5] hover:bg-indigo-700 text-white flex items-center justify-center transition-transform active:scale-95"
            >
              <Plus className="w-6 h-6" />
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('orbits');
                setSelectedOrbitSlug(null);
              }}
              aria-label="Orbits"
              className={`min-w-[56px] min-h-[48px] rounded-2xl flex flex-col items-center justify-center gap-0.5 transition-colors ${
                activeTab === 'orbits'
                  ? 'text-[#4F46E5] dark:text-indigo-400'
                  : 'text-gray-500 dark:text-gray-400'
              }`}
            >
              <Compass className="w-5 h-5" />
              <span className="text-[11px] font-medium">Orbits</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              aria-label="Profile"
              className={`min-w-[56px] min-h-[48px] rounded-2xl flex flex-col items-center justify-center gap-0.5 transition-colors ${
                activeTab === 'profile'
                  ? 'text-[#4F46E5] dark:text-indigo-400'
                  : 'text-gray-500 dark:text-gray-400'
              }`}
            >
              <User className="w-5 h-5" />
              <span className="text-[11px] font-medium">Profile</span>
            </button>
          </div>
        </nav>

        {/* ==================================================================
            MODALS, DRAWERS & LIGHTBOXES
        ================================================================== */}

        {/* Universal Composer Modal / Bottom Sheet */}
        <UniversalComposerModal
          isOpen={composerOpen}
          onClose={() => {
            setComposerOpen(false);
            setRemixTarget(null);
          }}
          orbits={orbits}
          remixTarget={remixTarget}
          onPublish={handlePublishNewPost}
        />

        {/* Comments Bottom Sheet / Drawer */}
        {activeCommentPost && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4">
            <div className="w-full max-w-lg bg-white dark:bg-[#13161E] border-t sm:border border-[#EAECEF] dark:border-[#1F2430] rounded-t-3xl sm:rounded-3xl p-5 max-h-[82dvh] flex flex-col">
              <div className="flex items-center justify-between pb-3 border-b border-[#EAECEF] dark:border-[#1F2430]">
                <h3 className="text-base font-bold">
                  Discussion ({activeCommentPost.comments.length})
                </h3>
                <button
                  type="button"
                  onClick={() => setActiveCommentPostId(null)}
                  className="w-10 h-10 rounded-full flex items-center justify-center text-gray-500"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto py-4 space-y-3">
                {activeCommentPost.comments.length === 0 ? (
                  <p className="text-sm text-gray-500 dark:text-gray-400 text-center py-6">
                    Start a thoughtful reply with {activeCommentPost.author.handle}.
                  </p>
                ) : (
                  activeCommentPost.comments.map((c) => (
                    <div
                      key={c.id}
                      className="p-3.5 rounded-2xl bg-[#F8F9FA] dark:bg-[#0A0C10] space-y-1"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold">{c.author.name}</span>
                        <span className="text-gray-500">{c.createdAt}</span>
                      </div>
                      <p className="text-sm text-gray-700 dark:text-gray-300">{c.text}</p>
                    </div>
                  ))
                )}
              </div>

              <form onSubmit={handleAddComment} className="pt-3 flex items-center gap-2">
                <input
                  type="text"
                  value={newCommentText}
                  onChange={(e) => setNewCommentText(e.target.value)}
                  placeholder="Write a constructive note..."
                  className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#F8F9FA] dark:bg-[#0A0C10] border border-[#EAECEF] dark:border-[#1F2430] text-sm focus:outline-none focus:border-[#4F46E5]"
                />
                <button
                  type="submit"
                  aria-label="Send comment"
                  className="w-11 h-11 rounded-xl bg-[#4F46E5] text-white flex items-center justify-center shrink-0"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          </div>
        )}

        {/* Full-Screen Lightbox Preview */}
        {lightboxItem && (
          <div
            onClick={() => setLightboxItem(null)}
            className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4"
          >
            <button
              type="button"
              onClick={() => setLightboxItem(null)}
              aria-label="Close lightbox"
              className="absolute top-4 right-4 w-12 h-12 rounded-full bg-white/15 text-white flex items-center justify-center"
            >
              <X className="w-6 h-6" />
            </button>

            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-4xl max-h-[85dvh] rounded-2xl overflow-hidden"
            >
              {lightboxItem.type === 'image' && (
                <img
                  src={lightboxItem.url}
                  alt={lightboxItem.caption || 'Full preview'}
                  className="w-full max-h-[82dvh] object-contain mx-auto"
                />
              )}
              {lightboxItem.type === 'video' && (
                <video
                  src={lightboxItem.url}
                  controls
                  autoPlay
                  className="w-full max-h-[82dvh] mx-auto"
                />
              )}
              {lightboxItem.type === 'canvas-loop' && (
                <div className="aspect-video w-full">
                  <GenerativeCanvas
                    preset={lightboxItem.canvasPreset}
                    isPlaying={true}
                  />
                </div>
              )}
            </div>
          </div>
        )}

        {/* Edit Profile Drawer */}
        {editProfileOpen && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4">
            <form
              onSubmit={handleSaveProfile}
              className="w-full max-w-md bg-white dark:bg-[#13161E] border-t sm:border border-[#EAECEF] dark:border-[#1F2430] rounded-t-3xl sm:rounded-3xl p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold">Edit Profile</h3>
                <button
                  type="button"
                  onClick={() => setEditProfileOpen(false)}
                  className="w-10 h-10 rounded-full flex items-center justify-center text-gray-500"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-500 mb-1">
                  Display Name
                </label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#F8F9FA] dark:bg-[#0A0C10] border border-[#EAECEF] dark:border-[#1F2430] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-500 mb-1">
                  Bio
                </label>
                <textarea
                  rows={3}
                  value={editBio}
                  onChange={(e) => setEditBio(e.target.value)}
                  className="w-full p-3.5 rounded-xl bg-[#F8F9FA] dark:bg-[#0A0C10] border border-[#EAECEF] dark:border-[#1F2430] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-500 mb-1">
                  Skills (comma separated)
                </label>
                <input
                  type="text"
                  value={editSkills}
                  onChange={(e) => setEditSkills(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#F8F9FA] dark:bg-[#0A0C10] border border-[#EAECEF] dark:border-[#1F2430] text-sm"
                />
              </div>

              <button
                type="submit"
                className="w-full min-h-[44px] rounded-xl bg-[#4F46E5] text-white text-sm font-semibold"
              >
                Save Changes
              </button>
            </form>
          </div>
        )}

        {/* Phase 2 Supabase Architecture & Schema Blueprint Modal */}
        {schemaModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4">
            <div className="w-full max-w-2xl bg-white dark:bg-[#13161E] border border-[#EAECEF] dark:border-[#1F2430] rounded-3xl p-5 sm:p-6 max-h-[85dvh] flex flex-col">
              <div className="flex items-center justify-between pb-3 border-b border-[#EAECEF] dark:border-[#1F2430]">
                <div className="flex items-center gap-2">
                  <Code2 className="w-5 h-5 text-[#4F46E5]" />
                  <h3 className="text-base font-bold">
                    Phase 2 Ready: Supabase Schema & Storage
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSchemaModalOpen(false)}
                  className="w-10 h-10 rounded-full flex items-center justify-center text-gray-500"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="py-3 text-xs text-gray-600 dark:text-gray-300 space-y-2">
                <p>
                  Storage buckets configured for Phase 2:{' '}
                  <code className="px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-500">
                    orbit-images
                  </code>
                  ,{' '}
                  <code className="px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-500">
                    orbit-videos
                  </code>
                  , and{' '}
                  <code className="px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-500">
                    orbit-sparks
                  </code>
                  .
                </p>
                <div className="p-2.5 rounded-xl bg-[#F8F9FA] dark:bg-[#0A0C10] border border-[#EAECEF] dark:border-[#1F2430] font-mono text-[11px]">
                  NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
                  <br />
                  NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
                </div>
              </div>

              <pre className="flex-1 overflow-auto p-4 rounded-2xl bg-[#0A0C10] text-gray-200 font-mono text-xs leading-relaxed">
                {SUPABASE_SCHEMA_SQL}
              </pre>

              <div className="pt-3 flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(SUPABASE_SCHEMA_SQL).catch(() => {});
                    showToast('Copied supabase/schema.sql');
                  }}
                  className="min-h-[44px] px-4 rounded-xl bg-[#4F46E5] text-white text-xs font-semibold flex items-center gap-2"
                >
                  <Copy className="w-4 h-4" />
                  <span>Copy SQL Schema</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Real User Authentication Modal */}
        <AuthModal
          isOpen={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          initialMode={authModalMode}
          onSuccess={(loggedInUser) => {
            setCurrentUser(loggedInUser);
            showToast(`Welcome to ORBIT, @${loggedInUser.username}!`);
          }}
        />

        {/* Real Friends & User Discovery Modal */}
        <FriendsModal
          isOpen={friendsModalOpen}
          onClose={() => setFriendsModalOpen(false)}
          currentUser={currentUser}
          initialTab={friendsModalTab}
          onOpenChat={handleOpenChatWithFriend}
          onStartCall={handleStartCallWithFriend}
          onViewProfile={handleOpenUserProfile}
          onToast={showToast}
        />

        {/* Real-Time Private 1-on-1 Messaging Modal */}
        <ChatModal
          isOpen={chatModalOpen}
          onClose={() => {
            setChatModalOpen(false);
            setActiveChatFriend(null);
          }}
          friend={activeChatFriend}
          currentUser={currentUser}
          onStartCall={handleStartCallWithFriend}
        />

        {/* Real WebRTC Voice & Video Call Modal */}
        <CallModal
          isOpen={callModalOpen}
          onClose={() => {
            setCallModalOpen(false);
            setCallTargetUser(null);
            setIncomingCallOffer(null);
          }}
          currentUser={currentUser}
          targetUser={callTargetUser}
          callType={callType}
          initialStatus={callInitialStatus}
          incomingOffer={incomingCallOffer}
        />

        {/* User Public Profile & Action Modal */}
        <UserProfileModal
          isOpen={userProfileModalOpen}
          onClose={() => {
            setUserProfileModalOpen(false);
            setViewingProfileUser(null);
          }}
          user={viewingProfileUser}
          currentUser={currentUser}
          onSendFriendRequest={handleSendFriendRequest}
          onAcceptFriendRequest={handleAcceptFriendRequest}
          onRemoveFriend={handleRemoveFriend}
          onOpenChat={handleOpenChatWithFriend}
          onStartCall={handleStartCallWithFriend}
        />

        {/* Calm Non-Intrusive Toast Notification */}
        {toastMessage && (
          <div className="fixed bottom-22 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-full bg-[#111827] dark:bg-[#F3F4F6] text-white dark:text-[#111827] text-xs font-semibold shadow-lg pointer-events-none">
            {toastMessage}
          </div>
        )}
      </div>
    </div>
  );
}
