import React, { useState, useEffect, useRef } from 'react';
import {
  Phone,
  PhoneOff,
  Video,
  VideoOff,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2
} from 'lucide-react';
import { SocialUser, CallType, CallStatus } from '../../types/social';
import { socket } from '../../services/socket';
import {
  ICE_SERVERS,
  startRinging,
  stopRinging,
  playCallEndSound
} from '../../services/webrtc';

interface CallModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: SocialUser | null;
  targetUser: SocialUser | null;
  callType: CallType;
  initialStatus: CallStatus;
  incomingOffer?: RTCSessionDescriptionInit | null;
}

export const CallModal: React.FC<CallModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  targetUser,
  callType,
  initialStatus,
  incomingOffer,
}) => {
  const [status, setStatus] = useState<CallStatus>(initialStatus);
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoMuted, setIsVideoMuted] = useState(false);
  const [isSpeakerMuted, setIsSpeakerMuted] = useState(false);
  const [duration, setDuration] = useState(0);
  const [callError, setCallError] = useState<string | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const durationTimerRef = useRef<any>(null);

  // Initialize or handle status changes
  useEffect(() => {
    if (!isOpen || !targetUser || !currentUser) return;

    setStatus(initialStatus);

    if (initialStatus === 'incoming') {
      startRinging(true);
    } else if (initialStatus === 'outgoing') {
      startRinging(false);
      startOutgoingCall();
    }

    return () => {
      cleanupCall();
    };
  }, [isOpen, targetUser?.username, initialStatus]);

  // Duration timer when connected
  useEffect(() => {
    if (status === 'connected') {
      stopRinging();
      setDuration(0);
      durationTimerRef.current = setInterval(() => {
        setDuration((d) => d + 1);
      }, 1000);
    } else {
      clearInterval(durationTimerRef.current);
    }
  }, [status]);

  // Socket signaling listener
  useEffect(() => {
    if (!isOpen || !targetUser) return;

    const cleanupAccepted = socket.on('call:accepted', async (data: any) => {
      if (data.from?.toLowerCase() !== targetUser.username.toLowerCase()) return;
      stopRinging();
      setStatus('connected');
      if (pcRef.current && data.answer) {
        try {
          await pcRef.current.setRemoteDescription(new RTCSessionDescription(data.answer));
        } catch (err) {
          console.error('Failed to set remote answer:', err);
        }
      }
    });

    const cleanupDeclined = socket.on('call:declined', (data: any) => {
      if (data.from?.toLowerCase() !== targetUser.username.toLowerCase()) return;
      cleanupCall();
      playCallEndSound();
      setCallError('Call declined by user');
      setTimeout(onClose, 2000);
    });

    const cleanupEnded = socket.on('call:ended', (data: any) => {
      if (data.from?.toLowerCase() !== targetUser.username.toLowerCase()) return;
      cleanupCall();
      playCallEndSound();
      setStatus('ended');
      setTimeout(onClose, 1500);
    });

    const cleanupIce = socket.on('call:ice-candidate', async (data: any) => {
      if (data.from?.toLowerCase() !== targetUser.username.toLowerCase()) return;
      if (pcRef.current && data.candidate) {
        try {
          await pcRef.current.addIceCandidate(new RTCIceCandidate(data.candidate));
        } catch (err) {
          console.warn('Failed to add remote ICE candidate:', err);
        }
      }
    });

    const cleanupUnavailable = socket.on('call:unavailable', () => {
      cleanupCall();
      playCallEndSound();
      setCallError('User is currently offline or unavailable');
      setTimeout(onClose, 2500);
    });

    return () => {
      cleanupAccepted();
      cleanupDeclined();
      cleanupEnded();
      cleanupIce();
      cleanupUnavailable();
    };
  }, [isOpen, targetUser?.username]);

  const initPeerConnection = () => {
    const pc = new RTCPeerConnection(ICE_SERVERS);
    pcRef.current = pc;

    pc.onicecandidate = (event) => {
      if (event.candidate && targetUser) {
        socket.send({
          type: 'call:ice-candidate',
          target: targetUser.username,
          candidate: event.candidate,
        });
      }
    };

    pc.ontrack = (event) => {
      if (remoteVideoRef.current && event.streams[0]) {
        remoteVideoRef.current.srcObject = event.streams[0];
      }
    };

    return pc;
  };

  const getMedia = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: callType === 'video' ? { facingMode: 'user', width: { ideal: 640 } } : false,
      });
      localStreamRef.current = stream;
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }
      return stream;
    } catch (err: any) {
      console.warn('getUserMedia error (camera/mic permissions or unavailable):', err);
      // Graceful fallback to audio-only if camera is blocked/absent
      if (callType === 'video') {
        try {
          const audioStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
          localStreamRef.current = audioStream;
          return audioStream;
        } catch (e) {
          setCallError('Microphone or Camera access was denied in browser permissions.');
          throw e;
        }
      }
      setCallError('Microphone permission required for calls.');
      throw err;
    }
  };

  const startOutgoingCall = async () => {
    if (!targetUser) return;
    try {
      const stream = await getMedia();
      const pc = initPeerConnection();

      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      socket.send({
        type: 'call:initiate',
        target: targetUser.username,
        callType,
        offer,
      });
    } catch (err) {
      console.error('Failed to initiate call:', err);
    }
  };

  const handleAcceptCall = async () => {
    stopRinging();
    if (!targetUser || !incomingOffer) return;
    setStatus('connected');

    try {
      const stream = await getMedia();
      const pc = initPeerConnection();

      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      await pc.setRemoteDescription(new RTCSessionDescription(incomingOffer));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      socket.send({
        type: 'call:accept',
        target: targetUser.username,
        answer,
      });
    } catch (err) {
      console.error('Failed to accept call:', err);
      handleEndCall();
    }
  };

  const handleDeclineCall = () => {
    stopRinging();
    if (targetUser) {
      socket.send({
        type: 'call:decline',
        target: targetUser.username,
      });
    }
    cleanupCall();
    onClose();
  };

  const handleEndCall = () => {
    stopRinging();
    playCallEndSound();
    if (targetUser) {
      socket.send({
        type: 'call:end',
        target: targetUser.username,
      });
    }
    cleanupCall();
    setStatus('ended');
    setTimeout(onClose, 800);
  };

  const cleanupCall = () => {
    stopRinging();
    clearInterval(durationTimerRef.current);
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
  };

  const toggleMute = () => {
    if (localStreamRef.current) {
      const audioTracks = localStreamRef.current.getAudioTracks();
      audioTracks.forEach((t) => (t.enabled = !t.enabled));
      setIsMuted(!isMuted);
    }
  };

  const toggleVideo = () => {
    if (localStreamRef.current) {
      const videoTracks = localStreamRef.current.getVideoTracks();
      videoTracks.forEach((t) => (t.enabled = !t.enabled));
      setIsVideoMuted(!isVideoMuted);
    }
  };

  const toggleSpeaker = () => {
    if (remoteVideoRef.current) {
      remoteVideoRef.current.muted = !isSpeakerMuted;
      setIsSpeakerMuted(!isSpeakerMuted);
    }
  };

  const formatDuration = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  if (!isOpen || !targetUser) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4">
      <div className="relative w-full max-w-lg h-[80dvh] max-h-[640px] rounded-3xl overflow-hidden bg-[#0A0C10] border border-white/10 flex flex-col justify-between shadow-2xl">
        {/* Remote Video Track */}
        <video
          ref={remoteVideoRef}
          autoPlay
          playsInline
          className={`absolute inset-0 w-full h-full object-cover ${
            callType === 'video' && status === 'connected' ? 'block' : 'hidden'
          }`}
        />

        {/* Local Pip Video Preview */}
        <div
          className={`absolute top-4 right-4 z-20 w-32 h-44 rounded-2xl overflow-hidden border border-white/20 shadow-xl bg-black ${
            callType === 'video' && status === 'connected' && !isVideoMuted ? 'block' : 'hidden'
          }`}
        >
          <video
            ref={localVideoRef}
            autoPlay
            playsInline
            muted
            className="w-full h-full object-cover mirror"
          />
        </div>

        {/* Dark Scrim overlay for controls and status */}
        <div className="relative z-10 p-6 flex items-center justify-between text-white">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-indigo-400">
              {callType === 'video' ? 'WebRTC Video Call' : 'WebRTC Voice Call'}
            </span>
            <h3 className="text-lg font-bold">{targetUser.displayName || targetUser.username}</h3>
            <span className="text-xs text-gray-400 font-mono">@{targetUser.username}</span>
          </div>

          {status === 'connected' && (
            <div className="px-3 py-1 rounded-full bg-white/15 backdrop-blur-md font-mono text-xs font-semibold">
              {formatDuration(duration)}
            </div>
          )}
        </div>

        {/* Center Calling Avatar & Ringing State */}
        {(status !== 'connected' || callType === 'audio') && (
          <div className="relative z-10 flex flex-col items-center justify-center text-center px-4 space-y-4">
            <div className="relative">
              <div
                className={`w-28 h-28 rounded-3xl ${
                  targetUser.avatarColor || 'bg-indigo-600'
                } text-white font-bold text-4xl flex items-center justify-center shadow-2xl ${
                  status === 'incoming' || status === 'outgoing' ? 'animate-pulse' : ''
                }`}
              >
                {(targetUser.displayName || targetUser.username).substring(0, 2).toUpperCase()}
              </div>

              {(status === 'incoming' || status === 'outgoing') && (
                <div className="absolute inset-0 rounded-3xl ring-4 ring-indigo-400/40 animate-ping pointer-events-none" />
              )}
            </div>

            <div>
              <p className="text-sm font-semibold text-white">
                {status === 'incoming' && 'Incoming Call...'}
                {status === 'outgoing' && 'Calling...'}
                {status === 'connected' && 'Call in progress'}
                {status === 'ended' && 'Call Ended'}
              </p>

              {callError && (
                <p className="text-xs text-rose-400 mt-2 max-w-xs">{callError}</p>
              )}
            </div>
          </div>
        )}

        {/* Bottom Control Bar */}
        <div className="relative z-10 p-6 pb-8 flex items-center justify-center gap-4 bg-gradient-to-t from-black/90 via-black/50 to-transparent">
          {/* INCOMING CALL ACTIONS */}
          {status === 'incoming' ? (
            <div className="flex items-center gap-6">
              <button
                type="button"
                onClick={handleDeclineCall}
                className="w-16 h-16 rounded-full bg-rose-600 text-white flex items-center justify-center hover:bg-rose-700 transition-transform active:scale-95 shadow-lg"
                title="Decline"
              >
                <PhoneOff className="w-6 h-6" />
              </button>

              <button
                type="button"
                onClick={handleAcceptCall}
                className="w-16 h-16 rounded-full bg-emerald-600 text-white flex items-center justify-center hover:bg-emerald-700 transition-transform active:scale-95 shadow-lg animate-bounce"
                title="Accept"
              >
                <Phone className="w-6 h-6" />
              </button>
            </div>
          ) : (
            /* ACTIVE / OUTGOING CONTROLS */
            <div className="flex items-center gap-3.5">
              {status === 'connected' && (
                <>
                  <button
                    type="button"
                    onClick={toggleMute}
                    aria-label={isMuted ? 'Unmute' : 'Mute'}
                    className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors ${
                      isMuted ? 'bg-rose-500 text-white' : 'bg-white/20 text-white hover:bg-white/30'
                    }`}
                  >
                    {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                  </button>

                  {callType === 'video' && (
                    <button
                      type="button"
                      onClick={toggleVideo}
                      aria-label={isVideoMuted ? 'Start video' : 'Stop video'}
                      className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors ${
                        isVideoMuted ? 'bg-rose-500 text-white' : 'bg-white/20 text-white hover:bg-white/30'
                      }`}
                    >
                      {isVideoMuted ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={toggleSpeaker}
                    aria-label={isSpeakerMuted ? 'Unmute speaker' : 'Mute speaker'}
                    className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors ${
                      isSpeakerMuted ? 'bg-rose-500 text-white' : 'bg-white/20 text-white hover:bg-white/30'
                    }`}
                  >
                    {isSpeakerMuted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={handleEndCall}
                className="w-16 h-16 rounded-full bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center transition-transform active:scale-95 shadow-xl"
                title="End Call"
              >
                <PhoneOff className="w-7 h-7" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
