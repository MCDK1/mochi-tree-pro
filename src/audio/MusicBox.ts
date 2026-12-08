// 纯 Web Audio API 八音盒与交互音效合成（零外部音频依赖，兼容微信/iOS 首次触控解锁）

const MELODY_MIDI: Array<number | null> = [
  76, null, 79, 83, 81, null, 79, 76,
  74, null, 76, 79, 76, null, null, null,
  72, null, 76, 79, 84, null, 83, 81,
  79, null, 76, 74, 76, null, null, null,
  83, null, 84, 86, 84, null, 83, 81,
  79, null, 81, 79, 76, null, 74, null,
  72, 74, 76, 79, 81, null, 79, 76,
  74, null, 76, 72, 72, null, null, null
];

const BASS_MIDI: Array<number | null> = [
  48, null, null, null, 55, null, null, null,
  50, null, null, null, 55, null, null, null,
  48, null, null, null, 53, null, null, null,
  55, null, null, null, 48, null, null, null,
  52, null, null, null, 57, null, null, null,
  55, null, null, null, 52, null, null, null,
  53, null, null, null, 55, null, null, null,
  55, null, null, null, 48, null, null, null
];

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export class MusicBox {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private delayNode: DelayNode | null = null;
  private enabled = false;
  private musicBoxOn = false;
  private step = 0;
  private timer: number | null = null;
  private tempo = 68;

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.enabled ? 0.52 : 0.0001;

      // 温暖轻延迟混响，营造水晶八音盒空间感
      this.delayNode = this.ctx.createDelay(0.5);
      this.delayNode.delayTime.value = 0.24;
      const feedback = this.ctx.createGain();
      feedback.gain.value = 0.28;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 3200;

      this.delayNode.connect(filter);
      filter.connect(feedback);
      feedback.connect(this.delayNode);
      filter.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public setEnabled(on: boolean): void {
    this.enabled = on;
    if (on) {
      this.unlock();
    }
    if (this.masterGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(on ? 0.52 : 0.0001, now, 0.08);
    }
    this.syncLoop();
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setMusicBoxPlaying(playing: boolean): void {
    this.musicBoxOn = playing;
    if (playing && !this.enabled) {
      this.setEnabled(true);
      return;
    }
    this.syncLoop();
  }

  public setTempo(tempoValue: number): void {
    this.tempo = tempoValue;
    if (this.timer !== null) {
      this.restartTimer();
    }
  }

  private syncLoop(): void {
    if (this.enabled && this.musicBoxOn) {
      this.restartTimer();
    } else if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
  }

  private restartTimer(): void {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
    }
    // tempo 10..100 -> 步进间隔 440ms..190ms
    const ms = Math.round(460 - (this.tempo / 100) * 260);
    this.timer = window.setInterval(() => {
      if (!this.enabled || !this.musicBoxOn) return;
      const idx = this.step % MELODY_MIDI.length;
      const note = MELODY_MIDI[idx];
      const bass = BASS_MIDI[idx];
      if (note !== null) this.playBell(midiToFreq(note), 0.16, 1.45);
      if (bass !== null) this.playBell(midiToFreq(bass), 0.08, 1.85);
      this.step += 1;
    }, ms);
  }

  private playBell(freq: number, volume: number, duration: number): void {
    if (!this.ctx || !this.masterGain || !this.delayNode || !this.enabled) return;
    if (this.ctx.state === 'suspended') return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const overtone = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    const overEnv = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(freq * 2.002, now);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(volume, now + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    overEnv.gain.setValueAtTime(0.0001, now);
    overEnv.gain.linearRampToValueAtTime(volume * 0.25, now + 0.006);
    overEnv.gain.exponentialRampToValueAtTime(0.0001, now + duration * 0.35);

    osc.connect(env);
    overtone.connect(overEnv);
    overEnv.connect(env);

    env.connect(this.masterGain);
    env.connect(this.delayNode);

    osc.start(now);
    overtone.start(now);
    osc.stop(now + duration + 0.05);
    overtone.stop(now + duration + 0.05);
  }

  public playBoing(pitchIndex = 0): void {
    if (!this.enabled) return;
    this.unlock();
    const scale = [72, 74, 76, 79, 81, 84, 86];
    const midi = scale[Math.abs(pitchIndex) % scale.length];
    this.playBell(midiToFreq(midi), 0.14, 0.65);
  }

  public playBreezeChime(): void {
    if (!this.enabled) return;
    this.unlock();
    const chord = [72, 76, 79, 83, 86];
    chord.forEach((m, i) => {
      window.setTimeout(() => {
        this.playBell(midiToFreq(m), 0.09, 1.1);
      }, i * 55);
    });
  }

  public playDispensePop(cascade = false): void {
    if (!this.enabled) return;
    this.unlock();
    if (!cascade) {
      this.playBell(midiToFreq(79 + Math.floor(Math.random() * 6)), 0.13, 0.5);
      return;
    }
    [72, 76, 79, 84].forEach((m, i) => {
      window.setTimeout(() => this.playBell(midiToFreq(m), 0.1, 0.55), i * 65);
    });
  }

  public dispose(): void {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
