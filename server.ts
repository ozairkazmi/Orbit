import express, { Request, Response, NextFunction } from 'express';
import { createServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import cors from 'cors';

const JWT_SECRET = process.env.JWT_SECRET || 'orbit_secure_jwt_secret_key_2026';
const PORT = 3000;
const HOST = '0.0.0.0';
const DATA_DIR = path.resolve('data');
const DB_FILE = path.join(DATA_DIR, 'orbit_db.json');

// Ensure data directory exists
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

export interface DbUser {
  id: string;
  username: string; // unique lowercase
  displayName: string;
  passwordHash: string;
  bio: string;
  avatarColor: string;
  avatarUrl?: string;
  skills: string[];
  createdAt: string;
  lastActive: string;
}

export interface DbFriendship {
  id: string;
  user1: string; // username
  user2: string; // username
  status: 'pending' | 'accepted' | 'declined';
  sender: string; // who initiated
  createdAt: string;
  updatedAt: string;
}

export interface DbMessage {
  id: string;
  from: string;
  to: string;
  text: string;
  createdAt: string;
  read: boolean;
}

interface DatabaseSchema {
  users: DbUser[];
  friendships: DbFriendship[];
  messages: DbMessage[];
}

// In-memory cache + file sync
function getInitialDb(): DatabaseSchema {
  return {
    users: [],
    friendships: [],
    messages: [],
  };
}

let dbCache: DatabaseSchema | null = null;

function loadDb(): DatabaseSchema {
  if (dbCache) return dbCache;
  if (!fs.existsSync(DB_FILE)) {
    const initial = getInitialDb();
    saveDb(initial);
    dbCache = initial;
    return initial;
  }
  try {
    const data = fs.readFileSync(DB_FILE, 'utf-8');
    dbCache = JSON.parse(data);
    return dbCache!;
  } catch (err) {
    console.error('Error reading database file, resetting:', err);
    const initial = getInitialDb();
    saveDb(initial);
    dbCache = initial;
    return initial;
  }
}

function saveDb(data: DatabaseSchema): void {
  dbCache = data;
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to write database file:', err);
  }
}

// Map username -> Set<WebSocket> for active connections across tabs/devices
const userSockets = new Map<string, Set<WebSocket>>();

function isUserOnline(username: string): boolean {
  const set = userSockets.get(username.toLowerCase());
  return Boolean(set && set.size > 0);
}

function broadcastToUser(targetUsername: string, event: object): boolean {
  const sockets = userSockets.get(targetUsername.toLowerCase());
  if (!sockets || sockets.size === 0) return false;
  const payload = JSON.stringify(event);
  for (const ws of sockets) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    }
  }
  return true;
}

function broadcastPresence(username: string, online: boolean) {
  const db = loadDb();
  // Find all accepted friends of this user to notify them
  const uname = username.toLowerCase();
  const friends = db.friendships
    .filter(
      (f) =>
        f.status === 'accepted' &&
        (f.user1.toLowerCase() === uname || f.user2.toLowerCase() === uname)
    )
    .map((f) => (f.user1.toLowerCase() === uname ? f.user2 : f.user1));

  const event = {
    type: 'presence:update',
    payload: {
      username,
      online,
      lastActive: new Date().toISOString(),
    },
  };

  for (const friend of friends) {
    broadcastToUser(friend, event);
  }
}

// Express App
const app = express();
app.use(cors());
app.use(express.json());

// Auth Middleware
interface AuthRequest extends Request {
  user?: {
    id: string;
    username: string;
  };
}

function authMiddleware(req: AuthRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing or invalid token' });
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as { id: string; username: string };
    req.user = decoded;
    next();
  } catch {
    return res.status(401).json({ error: 'Unauthorized: Invalid token' });
  }
}

function sanitizeUser(user: DbUser) {
  const { passwordHash, ...safe } = user;
  return {
    ...safe,
    isOnline: isUserOnline(user.username),
  };
}

// ==========================================
// 1. AUTH API ROUTES
// ==========================================

// Register
app.post('/api/auth/register', (req: Request, res: Response) => {
  try {
    const { username, password, displayName, bio, avatarColor } = req.body;

    if (!username || typeof username !== 'string') {
      return res.status(400).json({ error: 'Username is required' });
    }

    const cleanUsername = username.trim().toLowerCase();
    if (cleanUsername.length < 3 || cleanUsername.length > 20) {
      return res.status(400).json({ error: 'Username must be between 3 and 20 characters' });
    }

    if (!/^[a-zA-Z0-9_.]+$/.test(cleanUsername)) {
      return res.status(400).json({
        error: 'Username can only contain letters, numbers, underscores and periods',
      });
    }

    if (!password || typeof password !== 'string' || password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }

    const db = loadDb();
    const existing = db.users.find(
      (u) => u.username.toLowerCase() === cleanUsername
    );
    if (existing) {
      return res.status(400).json({ error: 'Username is already taken' });
    }

    const salt = bcrypt.genSaltSync(10);
    const passwordHash = bcrypt.hashSync(password, salt);

    const newUser: DbUser = {
      id: `u-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`,
      username: cleanUsername,
      displayName: displayName?.trim() || cleanUsername,
      passwordHash,
      bio: bio?.trim() || 'New ORBIT explorer & builder.',
      avatarColor: avatarColor || 'bg-indigo-600',
      skills: ['Explorer'],
      createdAt: new Date().toISOString(),
      lastActive: new Date().toISOString(),
    };

    db.users.push(newUser);
    saveDb(db);

    const token = jwt.sign(
      { id: newUser.id, username: newUser.username },
      JWT_SECRET,
      { expiresIn: '30d' }
    );

    return res.status(201).json({
      token,
      user: sanitizeUser(newUser),
    });
  } catch (err: any) {
    console.error('Registration error:', err);
    return res.status(500).json({ error: 'Server error during registration' });
  }
});

// Login
app.post('/api/auth/login', (req: Request, res: Response) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required' });
    }

    const cleanUsername = username.trim().toLowerCase();
    const db = loadDb();
    const user = db.users.find((u) => u.username.toLowerCase() === cleanUsername);

    if (!user) {
      return res.status(401).json({ error: 'Invalid username or password' });
    }

    const validPassword = bcrypt.compareSync(password, user.passwordHash);
    if (!validPassword) {
      return res.status(401).json({ error: 'Invalid username or password' });
    }

    user.lastActive = new Date().toISOString();
    saveDb(db);

    const token = jwt.sign(
      { id: user.id, username: user.username },
      JWT_SECRET,
      { expiresIn: '30d' }
    );

    return res.json({
      token,
      user: sanitizeUser(user),
    });
  } catch (err: any) {
    console.error('Login error:', err);
    return res.status(500).json({ error: 'Server error during login' });
  }
});

// Me (Session Verification)
app.get('/api/auth/me', authMiddleware, (req: AuthRequest, res: Response) => {
  const db = loadDb();
  const user = db.users.find((u) => u.id === req.user?.id);
  if (!user) {
    return res.status(404).json({ error: 'User account not found' });
  }
  user.lastActive = new Date().toISOString();
  saveDb(db);
  return res.json({ user: sanitizeUser(user) });
});

// Update Profile
app.put('/api/auth/profile', authMiddleware, (req: AuthRequest, res: Response) => {
  const db = loadDb();
  const user = db.users.find((u) => u.id === req.user?.id);
  if (!user) {
    return res.status(404).json({ error: 'User not found' });
  }

  const { displayName, bio, avatarColor, skills } = req.body;
  if (displayName && typeof displayName === 'string') user.displayName = displayName.trim();
  if (bio !== undefined && typeof bio === 'string') user.bio = bio.trim();
  if (avatarColor && typeof avatarColor === 'string') user.avatarColor = avatarColor;
  if (Array.isArray(skills)) user.skills = skills.map((s) => String(s).trim()).filter(Boolean);

  saveDb(db);
  return res.json({ user: sanitizeUser(user) });
});

// ==========================================
// 2. USERS DISCOVERY & PROFILES
// ==========================================

// Search users
app.get('/api/users/search', authMiddleware, (req: AuthRequest, res: Response) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const db = loadDb();
  const currentUsername = req.user!.username.toLowerCase();

  // If query is empty, return up to 20 other real users
  const filtered = db.users
    .filter((u) => u.username.toLowerCase() !== currentUsername)
    .filter(
      (u) =>
        !q ||
        u.username.toLowerCase().includes(q) ||
        u.displayName.toLowerCase().includes(q)
    )
    .slice(0, 30);

  // Attach relationship status with current user
  const results = filtered.map((u) => {
    const uname = u.username.toLowerCase();
    const friendship = db.friendships.find(
      (f) =>
        (f.user1.toLowerCase() === currentUsername && f.user2.toLowerCase() === uname) ||
        (f.user2.toLowerCase() === currentUsername && f.user1.toLowerCase() === uname)
    );

    let relationship = 'none';
    let requestId: string | undefined = undefined;

    if (friendship) {
      if (friendship.status === 'accepted') {
        relationship = 'friends';
      } else if (friendship.status === 'pending') {
        if (friendship.sender.toLowerCase() === currentUsername) {
          relationship = 'request_sent';
        } else {
          relationship = 'request_received';
        }
        requestId = friendship.id;
      }
    }

    return {
      ...sanitizeUser(u),
      relationship,
      requestId,
    };
  });

  return res.json({ users: results });
});

// Get user public profile
app.get('/api/users/:username', authMiddleware, (req: AuthRequest, res: Response) => {
  const targetUsername = req.params.username.toLowerCase();
  const currentUsername = req.user!.username.toLowerCase();
  const db = loadDb();

  const user = db.users.find((u) => u.username.toLowerCase() === targetUsername);
  if (!user) {
    return res.status(404).json({ error: 'User not found' });
  }

  // Count friends
  const friendsCount = db.friendships.filter(
    (f) =>
      f.status === 'accepted' &&
      (f.user1.toLowerCase() === targetUsername || f.user2.toLowerCase() === targetUsername)
  ).length;

  const friendship = db.friendships.find(
    (f) =>
      (f.user1.toLowerCase() === currentUsername && f.user2.toLowerCase() === targetUsername) ||
      (f.user2.toLowerCase() === currentUsername && f.user1.toLowerCase() === targetUsername)
  );

  let relationship = 'none';
  let requestId: string | undefined = undefined;
  if (friendship) {
    if (friendship.status === 'accepted') {
      relationship = 'friends';
    } else if (friendship.status === 'pending') {
      relationship =
        friendship.sender.toLowerCase() === currentUsername
          ? 'request_sent'
          : 'request_received';
      requestId = friendship.id;
    }
  }

  return res.json({
    user: {
      ...sanitizeUser(user),
      friendsCount,
      relationship,
      requestId,
    },
  });
});

// ==========================================
// 3. FRIEND REQUEST SYSTEM
// ==========================================

// Get friends list
app.get('/api/friends', authMiddleware, (req: AuthRequest, res: Response) => {
  const currentUsername = req.user!.username.toLowerCase();
  const db = loadDb();

  const friendUsernames = db.friendships
    .filter(
      (f) =>
        f.status === 'accepted' &&
        (f.user1.toLowerCase() === currentUsername || f.user2.toLowerCase() === currentUsername)
    )
    .map((f) => (f.user1.toLowerCase() === currentUsername ? f.user2 : f.user1));

  const friends = db.users
    .filter((u) => friendUsernames.some((fn) => fn.toLowerCase() === u.username.toLowerCase()))
    .map((u) => {
      // Find last message between them
      const uname = u.username.toLowerCase();
      const lastMsg = db.messages
        .filter(
          (m) =>
            (m.from.toLowerCase() === currentUsername && m.to.toLowerCase() === uname) ||
            (m.from.toLowerCase() === uname && m.to.toLowerCase() === currentUsername)
        )
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0];

      // Unread count
      const unreadCount = db.messages.filter(
        (m) => m.from.toLowerCase() === uname && m.to.toLowerCase() === currentUsername && !m.read
      ).length;

      return {
        ...sanitizeUser(u),
        lastMessage: lastMsg ? lastMsg.text : null,
        lastMessageTime: lastMsg ? lastMsg.createdAt : null,
        unreadCount,
      };
    });

  return res.json({ friends });
});

// Get pending friend requests
app.get('/api/friends/requests', authMiddleware, (req: AuthRequest, res: Response) => {
  const currentUsername = req.user!.username.toLowerCase();
  const db = loadDb();

  const incomingRequests = db.friendships
    .filter(
      (f) =>
        f.status === 'pending' &&
        f.sender.toLowerCase() !== currentUsername &&
        (f.user1.toLowerCase() === currentUsername || f.user2.toLowerCase() === currentUsername)
    )
    .map((f) => {
      const senderUser = db.users.find(
        (u) => u.username.toLowerCase() === f.sender.toLowerCase()
      );
      return {
        id: f.id,
        createdAt: f.createdAt,
        sender: senderUser ? sanitizeUser(senderUser) : null,
      };
    })
    .filter((r) => r.sender !== null);

  const outgoingRequests = db.friendships
    .filter(
      (f) => f.status === 'pending' && f.sender.toLowerCase() === currentUsername
    )
    .map((f) => {
      const targetName =
        f.user1.toLowerCase() === currentUsername ? f.user2 : f.user1;
      const targetUser = db.users.find(
        (u) => u.username.toLowerCase() === targetName.toLowerCase()
      );
      return {
        id: f.id,
        createdAt: f.createdAt,
        recipient: targetUser ? sanitizeUser(targetUser) : null,
      };
    })
    .filter((r) => r.recipient !== null);

  return res.json({
    incoming: incomingRequests,
    outgoing: outgoingRequests,
    count: incomingRequests.length,
  });
});

// Send a friend request
app.post('/api/friends/request', authMiddleware, (req: AuthRequest, res: Response) => {
  const { targetUsername } = req.body;
  if (!targetUsername || typeof targetUsername !== 'string') {
    return res.status(400).json({ error: 'targetUsername is required' });
  }

  const currentUsername = req.user!.username.toLowerCase();
  const cleanTarget = targetUsername.trim().toLowerCase();

  if (currentUsername === cleanTarget) {
    return res.status(400).json({ error: 'You cannot send a friend request to yourself' });
  }

  const db = loadDb();
  const targetUser = db.users.find((u) => u.username.toLowerCase() === cleanTarget);
  if (!targetUser) {
    return res.status(404).json({ error: 'Target user does not exist' });
  }

  // Check if friendship already exists
  const existing = db.friendships.find(
    (f) =>
      (f.user1.toLowerCase() === currentUsername && f.user2.toLowerCase() === cleanTarget) ||
      (f.user2.toLowerCase() === currentUsername && f.user1.toLowerCase() === cleanTarget)
  );

  if (existing) {
    if (existing.status === 'accepted') {
      return res.status(400).json({ error: 'You are already friends' });
    }
    if (existing.status === 'pending') {
      return res.status(400).json({
        error:
          existing.sender.toLowerCase() === currentUsername
            ? 'Friend request already sent'
            : 'This user already sent you a friend request. Check pending requests!',
      });
    }
  }

  const newFriendship: DbFriendship = {
    id: `fr-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    user1: currentUsername,
    user2: cleanTarget,
    status: 'pending',
    sender: currentUsername,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  db.friendships.push(newFriendship);
  saveDb(db);

  // Notify recipient via WebSocket
  const senderUser = db.users.find((u) => u.username.toLowerCase() === currentUsername);
  broadcastToUser(cleanTarget, {
    type: 'friend:request',
    payload: {
      id: newFriendship.id,
      sender: senderUser ? sanitizeUser(senderUser) : null,
      createdAt: newFriendship.createdAt,
    },
  });

  return res.status(201).json({
    message: 'Friend request sent',
    friendship: newFriendship,
  });
});

// Respond to friend request (accept or reject)
app.post('/api/friends/respond', authMiddleware, (req: AuthRequest, res: Response) => {
  const { requestId, action } = req.body;
  if (!requestId || !['accept', 'reject'].includes(action)) {
    return res.status(400).json({ error: 'requestId and valid action (accept/reject) required' });
  }

  const currentUsername = req.user!.username.toLowerCase();
  const db = loadDb();
  const friendship = db.friendships.find((f) => f.id === requestId);

  if (!friendship) {
    return res.status(404).json({ error: 'Friend request not found' });
  }

  // Ensure current user is the recipient (not the sender)
  const isParticipant =
    friendship.user1.toLowerCase() === currentUsername ||
    friendship.user2.toLowerCase() === currentUsername;

  if (!isParticipant || friendship.sender.toLowerCase() === currentUsername) {
    return res.status(403).json({ error: 'You can only respond to incoming friend requests' });
  }

  if (action === 'accept') {
    friendship.status = 'accepted';
    friendship.updatedAt = new Date().toISOString();
    saveDb(db);

    // Notify sender that request was accepted
    const responderUser = db.users.find((u) => u.username.toLowerCase() === currentUsername);
    broadcastToUser(friendship.sender, {
      type: 'friend:accepted',
      payload: {
        friend: responderUser ? sanitizeUser(responderUser) : null,
      },
    });

    return res.json({ message: 'Friend request accepted', friendship });
  } else {
    // Remove rejected request
    db.friendships = db.friendships.filter((f) => f.id !== requestId);
    saveDb(db);
    return res.json({ message: 'Friend request declined' });
  }
});

// Remove a friend
app.post('/api/friends/remove', authMiddleware, (req: AuthRequest, res: Response) => {
  const { friendUsername } = req.body;
  if (!friendUsername) {
    return res.status(400).json({ error: 'friendUsername is required' });
  }

  const currentUsername = req.user!.username.toLowerCase();
  const cleanFriend = String(friendUsername).trim().toLowerCase();
  const db = loadDb();

  const initialCount = db.friendships.length;
  db.friendships = db.friendships.filter(
    (f) =>
      !(
        (f.user1.toLowerCase() === currentUsername && f.user2.toLowerCase() === cleanFriend) ||
        (f.user2.toLowerCase() === currentUsername && f.user1.toLowerCase() === cleanFriend)
      )
  );

  if (db.friendships.length === initialCount) {
    return res.status(404).json({ error: 'Friendship not found' });
  }

  saveDb(db);
  broadcastToUser(cleanFriend, {
    type: 'friend:removed',
    payload: { username: currentUsername },
  });

  return res.json({ message: 'Friend removed successfully' });
});

// ==========================================
// 4. REAL-TIME MESSAGING API
// ==========================================

// Get conversations list
app.get('/api/messages/conversations', authMiddleware, (req: AuthRequest, res: Response) => {
  const currentUsername = req.user!.username.toLowerCase();
  const db = loadDb();

  // Find all friends
  const friendUsernames = db.friendships
    .filter(
      (f) =>
        f.status === 'accepted' &&
        (f.user1.toLowerCase() === currentUsername || f.user2.toLowerCase() === currentUsername)
    )
    .map((f) => (f.user1.toLowerCase() === currentUsername ? f.user2 : f.user1));

  const conversations = friendUsernames
    .map((fname) => {
      const u = db.users.find((user) => user.username.toLowerCase() === fname.toLowerCase());
      if (!u) return null;

      const msgs = db.messages.filter(
        (m) =>
          (m.from.toLowerCase() === currentUsername && m.to.toLowerCase() === fname.toLowerCase()) ||
          (m.from.toLowerCase() === fname.toLowerCase() && m.to.toLowerCase() === currentUsername)
      );

      msgs.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      const last = msgs[0] || null;

      const unreadCount = msgs.filter(
        (m) => m.from.toLowerCase() === fname.toLowerCase() && !m.read
      ).length;

      return {
        friend: sanitizeUser(u),
        lastMessage: last,
        unreadCount,
      };
    })
    .filter(Boolean);

  // Sort conversations by last message timestamp
  conversations.sort((a: any, b: any) => {
    const timeA = a.lastMessage ? new Date(a.lastMessage.createdAt).getTime() : 0;
    const timeB = b.lastMessage ? new Date(b.lastMessage.createdAt).getTime() : 0;
    return timeB - timeA;
  });

  return res.json({ conversations });
});

// Get message history with a friend
app.get('/api/messages/:friendUsername', authMiddleware, (req: AuthRequest, res: Response) => {
  const currentUsername = req.user!.username.toLowerCase();
  const friendUsername = req.params.friendUsername.toLowerCase();
  const db = loadDb();

  // Check friendship
  const isFriend = db.friendships.some(
    (f) =>
      f.status === 'accepted' &&
      ((f.user1.toLowerCase() === currentUsername && f.user2.toLowerCase() === friendUsername) ||
        (f.user2.toLowerCase() === currentUsername && f.user1.toLowerCase() === friendUsername))
  );

  if (!isFriend) {
    return res.status(403).json({ error: 'You can only message confirmed friends' });
  }

  // Mark all unread messages from this friend as read
  let updated = false;
  for (const m of db.messages) {
    if (
      m.from.toLowerCase() === friendUsername &&
      m.to.toLowerCase() === currentUsername &&
      !m.read
    ) {
      m.read = true;
      updated = true;
    }
  }
  if (updated) saveDb(db);

  const history = db.messages.filter(
    (m) =>
      (m.from.toLowerCase() === currentUsername && m.to.toLowerCase() === friendUsername) ||
      (m.from.toLowerCase() === friendUsername && m.to.toLowerCase() === currentUsername)
  );

  history.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  return res.json({ messages: history });
});

// Send a message
app.post('/api/messages/send', authMiddleware, (req: AuthRequest, res: Response) => {
  const { to, text } = req.body;
  if (!to || !text || typeof text !== 'string' || !text.trim()) {
    return res.status(400).json({ error: 'Recipient and non-empty text required' });
  }

  const currentUsername = req.user!.username.toLowerCase();
  const targetUsername = String(to).trim().toLowerCase();

  const db = loadDb();

  // Validate friendship
  const isFriend = db.friendships.some(
    (f) =>
      f.status === 'accepted' &&
      ((f.user1.toLowerCase() === currentUsername && f.user2.toLowerCase() === targetUsername) ||
        (f.user2.toLowerCase() === currentUsername && f.user1.toLowerCase() === targetUsername))
  );

  if (!isFriend) {
    return res.status(403).json({ error: 'You can only exchange messages with confirmed friends' });
  }

  const newMsg: DbMessage = {
    id: `msg-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    from: currentUsername,
    to: targetUsername,
    text: text.trim(),
    createdAt: new Date().toISOString(),
    read: false,
  };

  db.messages.push(newMsg);
  saveDb(db);

  // Instantly push to recipient via WebSocket if online
  broadcastToUser(targetUsername, {
    type: 'message:new',
    payload: newMsg,
  });

  return res.status(201).json({ message: newMsg });
});

// Mark messages as read
app.post('/api/messages/read', authMiddleware, (req: AuthRequest, res: Response) => {
  const { from } = req.body;
  if (!from) return res.status(400).json({ error: 'from is required' });

  const currentUsername = req.user!.username.toLowerCase();
  const friendUsername = String(from).trim().toLowerCase();
  const db = loadDb();

  let modified = false;
  for (const m of db.messages) {
    if (
      m.from.toLowerCase() === friendUsername &&
      m.to.toLowerCase() === currentUsername &&
      !m.read
    ) {
      m.read = true;
      modified = true;
    }
  }
  if (modified) saveDb(db);

  return res.json({ success: true });
});

// ==========================================
// 5. SERVER CREATION & WEBSOCKET SETUP
// ==========================================

const server = createServer(app);
const wss = new WebSocketServer({ server });

wss.on('connection', (ws: WebSocket) => {
  let authenticatedUsername: string | null = null;

  ws.on('message', (raw: string) => {
    try {
      const data = JSON.parse(raw.toString());

      // 1. Authentication Handshake
      if (data.type === 'auth') {
        const token = data.token;
        if (!token) return;
        try {
          const decoded = jwt.verify(token, JWT_SECRET) as { username: string };
          authenticatedUsername = decoded.username.toLowerCase();

          if (!userSockets.has(authenticatedUsername)) {
            userSockets.set(authenticatedUsername, new Set());
          }
          userSockets.get(authenticatedUsername)!.add(ws);

          ws.send(JSON.stringify({ type: 'auth:success', username: authenticatedUsername }));
          broadcastPresence(authenticatedUsername, true);
        } catch {
          ws.send(JSON.stringify({ type: 'auth:error', error: 'Invalid token' }));
        }
        return;
      }

      if (!authenticatedUsername) {
        ws.send(JSON.stringify({ type: 'error', error: 'Unauthenticated socket message' }));
        return;
      }

      // 2. Real-Time WebRTC Call Signaling
      // Types: call:initiate, call:accept, call:decline, call:ice-candidate, call:end
      if (data.type.startsWith('call:')) {
        const { target, ...rest } = data;
        if (!target) return;
        const targetClean = String(target).toLowerCase();

        // Forward signaling directly to target peer
        const delivered = broadcastToUser(targetClean, {
          type: data.type,
          from: authenticatedUsername,
          ...rest,
        });

        if (!delivered && data.type === 'call:initiate') {
          // If target is offline or not connected, notify caller
          ws.send(
            JSON.stringify({
              type: 'call:unavailable',
              target: targetClean,
              reason: 'User is currently offline or unreachable',
            })
          );
        }
      }
    } catch (err) {
      console.error('Error handling WebSocket message:', err);
    }
  });

  ws.on('close', () => {
    if (authenticatedUsername) {
      const set = userSockets.get(authenticatedUsername);
      if (set) {
        set.delete(ws);
        if (set.size === 0) {
          userSockets.delete(authenticatedUsername);
          broadcastPresence(authenticatedUsername, false);
        }
      }
    }
  });
});

// ==========================================
// 6. VITE MIDDLEWARE / STATIC ASSETS & LISTEN
// ==========================================

async function start() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve('dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, HOST, () => {
    console.log(`[ORBIT Server] Real-User Full-Stack running at http://${HOST}:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start ORBIT server:', err);
  process.exit(1);
});
