import { SeatPosition3D } from '../../../types/allflix';

interface PeerAudioChain {
  source: MediaStreamAudioSourceNode;
  gain: GainNode;
  panner: PannerNode;
}

/**
 * Procedural Web Audio API spatial cinema soundscape, UI foley, and HRTF positional voice engine.
 */
class CinemaAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private hvacGain: GainNode | null = null;
  private murmurGain: GainNode | null = null;
  private ambientStarted = false;
  private peerChains = new Map<string, PeerAudioChain>();

  private masterVolume = 0.72;
  private muted = false;
  private ambientEnabled = true;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.masterVolume;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  public unlockAndStartAmbient(isPlayingMovie: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    if (!this.ambientStarted) {
      this.ambientStarted = true;
      // Generate filtered brown/pink noise buffer for soft HVAC hum + cinema room tone
      const bufferSize = ctx.sampleRate * 3;
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        output[i] = (lastOut + 0.025 * white) / 1.025;
        lastOut = output[i];
      }

      const hvacSrc = ctx.createBufferSource();
      hvacSrc.buffer = noiseBuffer;
      hvacSrc.loop = true;

      const hvacFilter = ctx.createBiquadFilter();
      hvacFilter.type = 'lowpass';
      hvacFilter.frequency.value = 140;

      this.hvacGain = ctx.createGain();
      this.hvacGain.gain.value = this.ambientEnabled ? 0.09 : 0;

      hvacSrc.connect(hvacFilter);
      hvacFilter.connect(this.hvacGain);
      this.hvacGain.connect(this.masterGain);
      hvacSrc.start();

      // Subtle pre-show crowd murmur band-pass layer
      const murmurSrc = ctx.createBufferSource();
      murmurSrc.buffer = noiseBuffer;
      murmurSrc.loop = true;

      const murmurFilter = ctx.createBiquadFilter();
      murmurFilter.type = 'bandpass';
      murmurFilter.frequency.value = 420;
      murmurFilter.Q.value = 1.6;

      this.murmurGain = ctx.createGain();
      this.murmurGain.gain.value = this.ambientEnabled && !isPlayingMovie ? 0.045 : 0;

      murmurSrc.connect(murmurFilter);
      murmurFilter.connect(this.murmurGain);
      this.murmurGain.connect(this.masterGain);
      murmurSrc.start();
    }

    this.setPlaybackState(isPlayingMovie);
  }

  public setPlaybackState(isPlayingMovie: boolean): void {
    const ctx = this.ctx;
    if (!ctx || !this.murmurGain || !this.hvacGain) return;
    const now = ctx.currentTime;
    const hvacTarget = this.ambientEnabled ? 0.08 : 0;
    const murmurTarget = this.ambientEnabled && !isPlayingMovie ? 0.04 : 0;
    this.hvacGain.gain.setTargetAtTime(hvacTarget, now, 0.45);
    this.murmurGain.gain.setTargetAtTime(murmurTarget, now, 0.55);
  }

  public setMasterControls(volume: number, muted: boolean, ambientEnabled: boolean, isPlayingMovie: boolean): void {
    this.masterVolume = Math.max(0, Math.min(1, volume));
    this.muted = muted;
    this.ambientEnabled = ambientEnabled;
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.masterVolume, this.ctx.currentTime, 0.08);
    }
    this.setPlaybackState(isPlayingMovie);
  }

  public playSeatSelectSound(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.09);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playLightSwitchClick(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.045);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  public playCameraWhoosh(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(210, now + 0.35);
    osc.frequency.exponentialRampToValueAtTime(85, now + 0.9);

    filter.type = 'lowpass';
    filter.frequency.value = 320;

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.05, now + 0.2);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.95);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 1.0);
  }

  public updateListenerSeat(seat: SeatPosition3D | null): void {
    const ctx = this.ctx;
    if (!ctx || !ctx.listener) return;
    const x = seat ? seat.x : 0;
    const y = seat ? seat.y + 1.32 : 9.0;
    const z = seat ? seat.z - 0.14 : 11.0;

    if (typeof ctx.listener.positionX !== 'undefined') {
      ctx.listener.positionX.setTargetAtTime(x, ctx.currentTime, 0.12);
      ctx.listener.positionY.setTargetAtTime(y, ctx.currentTime, 0.12);
      ctx.listener.positionZ.setTargetAtTime(z, ctx.currentTime, 0.12);
      ctx.listener.forwardZ.setTargetAtTime(-1, ctx.currentTime, 0.12);
      ctx.listener.upY.setTargetAtTime(1, ctx.currentTime, 0.12);
    }
  }

  public attachSpatialPeerStream(socketId: string, stream: MediaStream, volume = 1): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    if (!stream.getAudioTracks().length) return;

    this.detachSpatialPeerStream(socketId);

    const source = ctx.createMediaStreamSource(stream);
    const gain = ctx.createGain();
    gain.gain.value = Math.max(0, Math.min(1, volume));

    const panner = ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 2.5;
    panner.maxDistance = 28;
    panner.rolloffFactor = 1.0;

    source.connect(panner);
    panner.connect(gain);
    gain.connect(this.masterGain);
    this.peerChains.set(socketId, { source, gain, panner });
  }

  public updatePeerPosition(socketId: string, seat: SeatPosition3D | null): void {
    const chain = this.peerChains.get(socketId);
    const ctx = this.ctx;
    if (!chain || !ctx) return;
    const x = seat ? seat.x : 0;
    const y = seat ? seat.y + 1.3 : 2.0;
    const z = seat ? seat.z : 2.0;
    chain.panner.positionX.setTargetAtTime(x, ctx.currentTime, 0.1);
    chain.panner.positionY.setTargetAtTime(y, ctx.currentTime, 0.1);
    chain.panner.positionZ.setTargetAtTime(z, ctx.currentTime, 0.1);
  }

  public setPeerGain(socketId: string, volume: number): void {
    const chain = this.peerChains.get(socketId);
    if (chain && this.ctx) {
      chain.gain.gain.setTargetAtTime(Math.max(0, Math.min(1, volume)), this.ctx.currentTime, 0.05);
    }
  }

  public detachSpatialPeerStream(socketId: string): void {
    const existing = this.peerChains.get(socketId);
    if (existing) {
      try {
        existing.source.disconnect();
        existing.panner.disconnect();
        existing.gain.disconnect();
      } catch {
        // ignore
      }
      this.peerChains.delete(socketId);
    }
  }

  public disposeAll(): void {
    for (const sid of Array.from(this.peerChains.keys())) {
      this.detachSpatialPeerStream(sid);
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
    this.ambientStarted = false;
  }
}

export const cinemaAudioEngine = new CinemaAudioEngine();
