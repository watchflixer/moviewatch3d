import { useCallback, useEffect, useRef, useState } from 'react';
import { RoomParticipant, SeatPosition3D } from '../types/allflix';
import { cinemaAudioEngine } from '../features/cinema/utils/spatialAudio';
import { RoomSocket } from '../lib/roomRealtime';

interface PeerEntry {
  pc: RTCPeerConnection;
  stream: MediaStream | null;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
};

export function useWebRTCVoice(params: {
  socket: RoomSocket | null;
  roomId: string;
  myUserId: string;
  participants: RoomParticipant[];
  seats: SeatPosition3D[];
}) {
  const { socket, roomId, myUserId, participants, seats } = params;

  const [voiceActive, setVoiceActive] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [pushToTalk, setPushToTalk] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [peerVolumes, setPeerVolumes] = useState<Record<string, number>>({});

  const localStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<string, PeerEntry>>(new Map());
  const audioCtxRef = useRef<AudioContext | null>(null);
  const meterTimerRef = useRef<number | null>(null);

  const cleanupPeers = useCallback(() => {
    for (const [sid, entry] of peersRef.current.entries()) {
      entry.pc.close();
      cinemaAudioEngine.detachSpatialPeerStream(sid);
    }
    peersRef.current.clear();
    setRemoteStreams({});
  }, []);

  const stopVoice = useCallback(() => {
    if (meterTimerRef.current) {
      window.clearInterval(meterTimerRef.current);
      meterTimerRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    cleanupPeers();
    setVoiceActive(false);
    setCameraOn(false);
    setIsMuted(true);
    setIsSpeaking(false);
    socket?.emit('voice:state', { roomId, isMuted: true, isSpeaking: false, hasVideo: false });
  }, [cleanupPeers, roomId, socket]);

  const createPeerConnection = useCallback(
    (targetSocketId: string) => {
      const existing = peersRef.current.get(targetSocketId);
      if (existing) return existing.pc;

      const pc = new RTCPeerConnection(RTC_CONFIG);
      if (localStreamRef.current) {
        for (const track of localStreamRef.current.getTracks()) {
          pc.addTrack(track, localStreamRef.current);
        }
      }

      pc.onicecandidate = (event) => {
        if (event.candidate && socket) {
          socket.emit('webrtc:ice', { roomId, targetSocketId, candidate: event.candidate });
        }
      };

      pc.ontrack = (event) => {
        const stream = event.streams[0];
        if (!stream) return;
        const entry = peersRef.current.get(targetSocketId);
        if (entry) {
          entry.stream = stream;
          cinemaAudioEngine.attachSpatialPeerStream(
            targetSocketId,
            stream,
            peerVolumes[targetSocketId] ?? 1,
          );
          const peer = participants.find((p) => p.socketId === targetSocketId);
          const seat = peer?.seatId ? seats.find((s) => s.seatId === peer.seatId) ?? null : null;
          cinemaAudioEngine.updatePeerPosition(targetSocketId, seat);
        }
        setRemoteStreams((prev) => ({ ...prev, [targetSocketId]: stream }));
      };

      peersRef.current.set(targetSocketId, { pc, stream: null });
      return pc;
    },
    [roomId, socket],
  );

  const startVoice = useCallback(
    async (withVideo = false) => {
      setVoiceError(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        setVoiceError('Microphone/camera media API unavailable in this browser.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: withVideo ? { width: 320, height: 240 } : false,
        });
        localStreamRef.current = stream;
        setVoiceActive(true);
        setCameraOn(withVideo);
        const startMuted = pushToTalk;
        stream.getAudioTracks().forEach((t) => {
          t.enabled = !startMuted;
        });
        setIsMuted(startMuted);
        socket?.emit('voice:state', {
          roomId,
          isMuted: startMuted,
          isSpeaking: false,
          hasVideo: withVideo,
        });

        // Voice activity detection via Web Audio AnalyserNode
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          audioCtxRef.current = ctx;
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          src.connect(analyser);
          const buf = new Uint8Array(analyser.frequencyBinCount);
          let lastSpeaking = false;

          meterTimerRef.current = window.setInterval(() => {
            const audioEnabled = localStreamRef.current?.getAudioTracks().some((t) => t.enabled);
            if (!audioEnabled) {
              if (lastSpeaking) {
                lastSpeaking = false;
                setIsSpeaking(false);
                socket?.emit('voice:state', { roomId, isSpeaking: false });
              }
              return;
            }
            analyser.getByteFrequencyData(buf);
            let sum = 0;
            for (let i = 0; i < buf.length; i++) sum += buf[i];
            const avg = sum / buf.length;
            const speakingNow = avg > 18;
            if (speakingNow !== lastSpeaking) {
              lastSpeaking = speakingNow;
              setIsSpeaking(speakingNow);
              socket?.emit('voice:state', { roomId, isSpeaking: speakingNow });
            }
          }, 220);
        }

        // Initiate WebRTC offers to current room participants
        for (const p of participants) {
          if (p.userId === myUserId || p.socketId === socket?.id) continue;
          const pc = createPeerConnection(p.socketId);
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          socket?.emit('webrtc:offer', { roomId, targetSocketId: p.socketId, sdp: offer });
        }
      } catch {
        setVoiceError('Microphone permission denied or hardware unavailable — listening only.');
      }
    },
    [createPeerConnection, myUserId, participants, pushToTalk, roomId, socket],
  );

  const toggleMute = useCallback(() => {
    if (!localStreamRef.current) return;
    const nextMuted = !isMuted;
    localStreamRef.current.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });
    setIsMuted(nextMuted);
    if (nextMuted) setIsSpeaking(false);
    socket?.emit('voice:state', { roomId, isMuted: nextMuted, isSpeaking: false });
  }, [isMuted, roomId, socket]);

  const setPttHeld = useCallback(
    (held: boolean) => {
      if (!pushToTalk || !localStreamRef.current) return;
      localStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = held;
      });
      setIsMuted(!held);
      socket?.emit('voice:state', { roomId, isMuted: !held });
    },
    [pushToTalk, roomId, socket],
  );

  const setPeerVolume = useCallback((socketId: string, volume: number) => {
    setPeerVolumes((prev) => ({ ...prev, [socketId]: volume }));
    cinemaAudioEngine.setPeerGain(socketId, volume);
  }, []);

  // Keep spatial 3D PannerNode positions synced when participants move seats
  useEffect(() => {
    const me = participants.find((p) => p.userId === myUserId);
    const mySeat = me?.seatId ? seats.find((s) => s.seatId === me.seatId) ?? null : null;
    cinemaAudioEngine.updateListenerSeat(mySeat);

    for (const p of participants) {
      if (p.userId === myUserId) continue;
      const peerSeat = p.seatId ? seats.find((s) => s.seatId === p.seatId) ?? null : null;
      cinemaAudioEngine.updatePeerPosition(p.socketId, peerSeat);
    }
  }, [participants, seats, myUserId]);

  // Signaling handlers
  useEffect(() => {
    if (!socket) return;

    const onOffer = async (payload: { fromSocketId: string; sdp: RTCSessionDescriptionInit }) => {
      const pc = createPeerConnection(payload.fromSocketId);
      await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      socket.emit('webrtc:answer', { roomId, targetSocketId: payload.fromSocketId, sdp: answer });
    };

    const onAnswer = async (payload: { fromSocketId: string; sdp: RTCSessionDescriptionInit }) => {
      const entry = peersRef.current.get(payload.fromSocketId);
      if (entry) {
        await entry.pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
      }
    };

    const onIce = async (payload: { fromSocketId: string; candidate: RTCIceCandidateInit }) => {
      const entry = peersRef.current.get(payload.fromSocketId);
      if (entry && payload.candidate) {
        await entry.pc.addIceCandidate(new RTCIceCandidate(payload.candidate)).catch(() => undefined);
      }
    };

    socket.on('webrtc:offer', onOffer);
    socket.on('webrtc:answer', onAnswer);
    socket.on('webrtc:ice', onIce);
    return () => {
      socket.off('webrtc:offer', onOffer);
      socket.off('webrtc:answer', onAnswer);
      socket.off('webrtc:ice', onIce);
    };
  }, [createPeerConnection, roomId, socket]);

  useEffect(() => {
    return () => {
      stopVoice();
    };
  }, [stopVoice]);

  return {
    voiceActive,
    isMuted,
    isSpeaking,
    pushToTalk,
    setPushToTalk,
    cameraOn,
    voiceError,
    remoteStreams,
    peerVolumes,
    localStream: localStreamRef.current,
    startVoice,
    stopVoice,
    toggleMute,
    setPttHeld,
    setPeerVolume,
  };
}
