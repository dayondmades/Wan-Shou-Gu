// Web Audio API AudioManager for Wàn Shòu Gǔ
// - Mobile unlock on first tap/click
// - Missing audio files fail silently (never crash); dropping matching .ogg/.mp3 makes them play immediately
// - 1.5 s music crossfades (title, valley_explore, village, tension, combat, boss_rug_lord, emotional)
// - Stingers (victory, defeat) duck music then restore
// - Ambience layers (forest_day, positional water_spring, wind_mist)
// - Focus slow-mo low-pass filter on music & ambience
// - SFX with ±5% pitch variation & surface-aware footsteps
// - Master / Music / SFX volume + Mute persisted in localStorage

export type MusicState =
  | 'none'
  | 'title'
  | 'valley_explore'
  | 'village'
  | 'tension'
  | 'combat'
  | 'boss_rug_lord'
  | 'emotional';

export type SfxName =
  | 'footstep_stone'
  | 'footstep_grass'
  | 'footstep_wood'
  | 'jump'
  | 'land'
  | 'duck_slide'
  | 'climb'
  | 'mantle'
  | 'staff_swing'
  | 'staff_hit'
  | 'staff_slam'
  | 'focus_activate'
  | 'focus_end'
  | 'enemy_hit'
  | 'enemy_defeat_paper'
  | 'paper_throw'
  | 'blade_swing'
  | 'telegraph_red'
  | 'telegraph_yellow'
  | 'telegraph_purple'
  | 'player_hurt'
  | 'player_defeat'
  | 'respawn'
  | 'ui_click'
  | 'ui_hover'
  | 'ui_back'
  | 'quest_accept'
  | 'quest_complete'
  | 'xp_gain'
  | 'level_up'
  | 'pickup';

export interface AudioSettings {
  master: number;
  music: number;
  sfx: number;
  muted: boolean;
}

const STORAGE_KEY = 'wsg_audio_settings';
const DEFAULT_SETTINGS: AudioSettings = { master: 0.85, music: 0.50, sfx: 0.90, muted: false };

function loadSettings(): AudioSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const p = JSON.parse(raw);
    return {
      master: typeof p.master === 'number' ? p.master : DEFAULT_SETTINGS.master,
      music: typeof p.music === 'number' ? p.music : DEFAULT_SETTINGS.music,
      sfx: typeof p.sfx === 'number' ? p.sfx : DEFAULT_SETTINGS.sfx,
      muted: Boolean(p.muted),
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

class AudioManagerImpl {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private ambBus: GainNode | null = null;
  private focusFilter: BiquadFilterNode | null = null;

  private settings: AudioSettings = loadSettings();
  private unlocked = false;
  private listeners = new Set<() => void>();

  private bufferCache = new Map<string, AudioBuffer | null>();
  private loadingPromises = new Map<string, Promise<AudioBuffer | null>>();

  // Music state
  private currentMusicState: MusicState = 'none';
  private activeMusicSource: AudioBufferSourceNode | null = null;
  private activeMusicGain: GainNode | null = null;
  private titleMusicStartedAt: number | null = null;
  private gestureListenersBound = false;
  private lifecycleBound = false;

  // Ambience layers
  private ambStarted = false;
  private springGain: GainNode | null = null;
  private forestGain: GainNode | null = null;
  private windGain: GainNode | null = null;

  getSettings(): AudioSettings {
    return { ...this.settings };
  }

  isUnlocked(): boolean {
    return this.unlocked;
  }

  getTitleMusicStartedAt(): number | null {
    return this.titleMusicStartedAt;
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit() {
    this.listeners.forEach((fn) => fn());
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();

      this.masterGain = this.ctx.createGain();
      this.focusFilter = this.ctx.createBiquadFilter();
      this.focusFilter.type = 'lowpass';
      this.focusFilter.frequency.value = 18000;

      this.musicBus = this.ctx.createGain();
      this.ambBus = this.ctx.createGain();
      this.sfxBus = this.ctx.createGain();

      this.musicBus.connect(this.focusFilter);
      this.ambBus.connect(this.focusFilter);
      this.focusFilter.connect(this.masterGain);
      this.sfxBus.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.applyVolumes();
    }
    return this.ctx;
  }

  private bindLifecycleResume(): void {
    if (this.lifecycleBound || typeof window === 'undefined') return;
    this.lifecycleBound = true;
    const tryResume = () => {
      try {
        if (this.ctx && this.ctx.state === 'suspended' && this.unlocked) {
          this.ctx.resume().catch(() => {});
        }
      } catch {
        // never crash on resume
      }
    };
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') tryResume();
    });
    window.addEventListener('focus', tryResume);
    window.addEventListener('pageshow', tryResume);
  }

  unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.bindLifecycleResume();
    try {
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
    } catch {
      // ignore
    }
    if (!this.unlocked) {
      this.unlocked = true;
      this.preloadCritical();
      this.emit();
    }
  }

  /**
   * Immediately attempt to start `title` music on page load.
   * If blocked by autoplay policy (iOS Safari / Android / strict desktop), registers one-time
   * first-gesture listeners (pointerdown, touchend, click, keydown) to unlock & start `title`
   * immediately on the very first touch anywhere on the splash.
   */
  initTitleAutoplay(): void {
    if (typeof window === 'undefined') return;
    this.bindLifecycleResume();
    try {
      const ctx = this.ensureContext();
      if (ctx && ctx.state === 'running') {
        this.unlock();
        void this.setMusicState('title', 1.5);
        return;
      }
      if (ctx) {
        ctx
          .resume()
          .then(() => {
            if (ctx.state === 'running') {
              this.unlock();
              void this.setMusicState('title', 1.5);
            }
          })
          .catch(() => {});
      }
    } catch {
      // Autoplay blocked — fall through to first-gesture listeners
    }

    if (this.gestureListenersBound) return;
    this.gestureListenersBound = true;

    const events: Array<keyof WindowEventMap> = ['pointerdown', 'touchend', 'click', 'keydown'];
    const onFirstGesture = () => {
      events.forEach((ev) => window.removeEventListener(ev, onFirstGesture, true));
      this.gestureListenersBound = false;
      this.unlock();
      if (this.currentMusicState === 'none') {
        void this.setMusicState('title', 1.5);
      }
    };
    events.forEach((ev) => window.addEventListener(ev, onFirstGesture, { capture: true, passive: true }));
  }

  updateSettings(patch: Partial<AudioSettings>): void {
    this.settings = { ...this.settings, ...patch };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      // ignore storage quota errors
    }
    this.applyVolumes();
    this.emit();
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.masterGain || !this.musicBus || !this.sfxBus || !this.ambBus) return;
    const now = this.ctx.currentTime;
    const m = this.settings.muted ? 0 : this.settings.master;
    this.masterGain.gain.setTargetAtTime(m, now, 0.03);
    this.musicBus.gain.setTargetAtTime(this.settings.music, now, 0.03);
    this.ambBus.gain.setTargetAtTime(this.settings.music * 0.72, now, 0.03);
    this.sfxBus.gain.setTargetAtTime(this.settings.sfx, now, 0.03);
  }

  private async loadBuffer(basePath: string): Promise<AudioBuffer | null> {
    if (this.bufferCache.has(basePath)) return this.bufferCache.get(basePath) ?? null;
    const existing = this.loadingPromises.get(basePath);
    if (existing) return existing;

    const ctx = this.ensureContext();
    if (!ctx) return null;

    const promise = (async () => {
      // Prefer mobile-optimized .m4a first, then .mp3, then .ogg
      for (const ext of ['.m4a', '.mp3', '.ogg']) {
        try {
          const res = await fetch(`${basePath}${ext}`);
          if (!res.ok) continue;
          const ct = res.headers.get('content-type') || '';
          // Guard against Vite SPA fallback returning text/html for missing files
          if (ct.includes('text/html')) continue;
          const ab = await res.arrayBuffer();
          const decoded = await ctx.decodeAudioData(ab.slice(0));
          this.bufferCache.set(basePath, decoded);
          return decoded;
        } catch {
          // Silently try next extension
        }
      }
      this.bufferCache.set(basePath, null);
      return null;
    })();

    this.loadingPromises.set(basePath, promise);
    const result = await promise;
    this.loadingPromises.delete(basePath);
    return result;
  }

  private preloadCritical(): void {
    const critical: SfxName[] = [
      'ui_click',
      'ui_hover',
      'ui_back',
      'footstep_stone',
      'footstep_grass',
      'footstep_wood',
      'staff_swing',
      'staff_hit',
      'staff_slam',
      'jump',
      'land',
      'duck_slide',
    ];
    critical.forEach((s) => {
      void this.loadBuffer(`/audio/sfx/${s}`);
    });
  }

  async setMusicState(next: MusicState, fadeSec = 1.5): Promise<void> {
    if (this.currentMusicState === next) return;
    this.currentMusicState = next;
    if (!this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.musicBus) return;

    const now = ctx.currentTime;
    // Fade out previous track cleanly
    if (this.activeMusicGain && this.activeMusicSource) {
      const oldGain = this.activeMusicGain;
      const oldSrc = this.activeMusicSource;
      oldGain.gain.cancelScheduledValues(now);
      oldGain.gain.setValueAtTime(oldGain.gain.value, now);
      oldGain.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
      setTimeout(() => {
        try {
          oldSrc.stop();
        } catch {
          // already stopped
        }
      }, fadeSec * 1000 + 80);
      this.activeMusicGain = null;
      this.activeMusicSource = null;
    }

    if (next === 'none') return;
    const buf = await this.loadBuffer(`/audio/music/${next}`);
    // State may have changed while loading
    if (!buf || this.currentMusicState !== next) return;

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const gain = ctx.createGain();
    const startAt = ctx.currentTime;
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.linearRampToValueAtTime(1.0, startAt + fadeSec);
    src.connect(gain);
    gain.connect(this.musicBus);
    src.start(startAt);

    this.activeMusicSource = src;
    this.activeMusicGain = gain;
    if (next === 'title' && this.titleMusicStartedAt === null) {
      this.titleMusicStartedAt = Date.now();
    }
  }

  async playStinger(name: 'victory' | 'defeat'): Promise<void> {
    if (!this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.musicBus) return;
    const buf = await this.loadBuffer(`/audio/music/${name}`);
    if (!buf) return;

    const now = ctx.currentTime;
    if (this.activeMusicGain) {
      this.activeMusicGain.gain.setTargetAtTime(0.22, now, 0.15);
      this.activeMusicGain.gain.setTargetAtTime(1.0, now + Math.min(6.0, buf.duration), 0.5);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(this.musicBus);
    src.start(now);
  }

  async startAmbience(): Promise<void> {
    if (this.ambStarted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.ambBus) return;
    this.ambStarted = true;

    const startLayer = async (name: string, initVol: number) => {
      const buf = await this.loadBuffer(`/audio/ambience/${name}`);
      if (!buf || !this.ambBus) return null;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const g = ctx.createGain();
      g.gain.value = initVol;
      src.connect(g);
      g.connect(this.ambBus);
      src.start();
      return g;
    };

    this.forestGain = await startLayer('forest_day', 0.45);
    this.springGain = await startLayer('water_spring', 0.05);
    this.windGain = await startLayer('wind_mist', 0.30);
  }

  /** Update positional spring waterfall volume based on player distance to the spring. */
  updateSpringProximity(distanceMeters: number): void {
    if (!this.ctx || !this.springGain) return;
    const prox = Math.max(0, Math.min(1, 1 - distanceMeters / 20.0));
    const vol = 0.04 + prox * prox * 0.78;
    this.springGain.gain.setTargetAtTime(vol, this.ctx.currentTime, 0.12);
  }

  /** Focus slow-mo audio effect: low-pass filter on music + ambience. */
  setFocusSlowMo(active: boolean): void {
    if (!this.ctx || !this.focusFilter) return;
    const targetFreq = active ? 820 : 18000;
    this.focusFilter.frequency.setTargetAtTime(targetFreq, this.ctx.currentTime, 0.08);
    if (this.forestGain) {
      this.forestGain.gain.setTargetAtTime(active ? 0.22 : 0.45, this.ctx.currentTime, 0.1);
    }
    if (this.windGain) {
      this.windGain.gain.setTargetAtTime(active ? 0.18 : 0.30, this.ctx.currentTime, 0.1);
    }
  }

  /** Underwater / swimming audio muffle (0 = dry, 0.4 = surface swim, 1.0 = submerged). */
  setUnderwaterMuffle(amount: number): void {
    if (!this.ctx || !this.focusFilter) return;
    const clamped = Math.max(0, Math.min(1, amount));
    const targetFreq = clamped <= 0.02 ? 18000 : 18000 * Math.pow(520 / 18000, clamped);
    this.focusFilter.frequency.setTargetAtTime(targetFreq, this.ctx.currentTime, 0.12);
  }

  /** Procedural WebAudio splash / swim ripple sound (never depends on missing files). */
  playWaterSplash(volume = 0.55, heavy = false): void {
    if (!this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxBus) return;
    try {
      const dur = heavy ? 0.48 : 0.22;
      const sampleRate = ctx.sampleRate;
      const len = Math.floor(sampleRate * dur);
      const buf = ctx.createBuffer(1, len, sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        const env = Math.sin(Math.min(1, t * 7) * Math.PI * 0.5) * Math.pow(1 - t, heavy ? 1.8 : 2.3);
        data[i] = (Math.random() * 2 - 1) * env;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(heavy ? 680 : 1050, ctx.currentTime);
      bp.frequency.exponentialRampToValueAtTime(heavy ? 240 : 420, ctx.currentTime + dur);
      bp.Q.value = 1.1;

      const g = ctx.createGain();
      g.gain.setValueAtTime(volume, ctx.currentTime);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.sfxBus);
      src.start();
    } catch {
      // ignore WebAudio errors
    }
  }

  /** Soft resonant bronze temple bell (procedural WebAudio, zero external files required). */
  playTempleBell(volume = 0.42): void {
    if (!this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxBus) return;
    try {
      const now = ctx.currentTime;
      const freqs = [220, 442.5, 659.2, 884];
      const gains = [0.55, 0.28, 0.14, 0.08];
      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = idx === 0 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(f, now);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(volume * gains[idx], now + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, now + (idx === 0 ? 3.8 : 2.2));
        osc.connect(g);
        g.connect(this.sfxBus!);
        osc.start(now);
        osc.stop(now + 4.0);
      });
    } catch {
      // ignore WebAudio errors
    }
  }

  /** Subtle atmospheric musical chime/wind cue when entering a new campaign section. */
  playSectionCue(sectionIdx: number): void {
    if (!this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxBus) return;
    try {
      const now = ctx.currentTime;
      // Pentatonic wuxia notes per section (Mist, Bridge, Roost, Temple)
      const roots = [196.0, 220.0, 146.8, 293.66];
      const f = roots[sectionIdx % roots.length];
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 1.005, now + 1.8);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.14, now + 0.35);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 2.4);
      osc.connect(g);
      g.connect(this.sfxBus);
      osc.start(now);
      osc.stop(now + 2.5);
    } catch {
      // ignore
    }
  }

  playSfx(name: SfxName, volume = 1.0, pitchRange = 0.05): void {
    if (!this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxBus) return;

    void this.loadBuffer(`/audio/sfx/${name}`).then((buf) => {
      if (!buf || !this.ctx || !this.sfxBus) return;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      if (pitchRange > 0) {
        src.playbackRate.value = 1.0 + (Math.random() * 2 - 1) * pitchRange;
      }
      const g = this.ctx.createGain();
      const now = this.ctx.currentTime;
      g.gain.setValueAtTime(volume, now);
      src.connect(g);
      g.connect(this.sfxBus);

      // If a footstep recording is a long multi-step track (> 0.8s), slice a crisp single step with smooth fade-out
      if (name.startsWith('footstep_') && buf.duration > 0.8) {
        const stepDur = 0.34;
        g.gain.setValueAtTime(volume, now + stepDur - 0.08);
        g.gain.linearRampToValueAtTime(0.0001, now + stepDur);
        src.start(now, 0, stepDur + 0.02);
      } else {
        src.start(now);
      }
    });
  }
}

export const audioManager = new AudioManagerImpl();
