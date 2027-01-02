/**
 * Everything you hear. Music and gunfire are recordings; engines, weather and the tram bell are synthesised with Tone.js,
 * because they have to follow the simulation from moment to moment.
 */
import * as Tone from 'tone';

import { attachment } from '../../core/attachment';
import { brief, trace } from '../../core/trace';
import { clamp } from '../../logic/math';
import { another, MOODS, type Song, STATIONS } from '../../logic/music';
import { CRIES, type Cry, Screams } from '../../logic/screams';

/** What the scene calls for. Anything but `walk` drowns out the car radio. */
export type Mood = 'title' | 'walk' | 'stealth' | 'fight' | 'chase' | 'none';
const CUES = [
  'pistol-1',
  'pistol-2',
  'smg-1',
  'smg-2',
  'rifle-1',
  'rifle-2',
  'shotgun-1',
  'reload',
  'rack',
  'empty',
  'metal-1',
  'metal-2',
  'step-1',
  'step-2',
  'step-3',
  'hit',
  'blast',
  'door',
  ...CRIES.men,
  ...CRIES.women,
] as const;
export type Cue = (typeof CUES)[number] | Cry;

/** Silence is no reason to stop the game, but it belongs in the problem report. */
const mute = (fault: unknown) => {
  trace('audio', brief(fault));
};
interface Deck {
  readonly element: HTMLAudioElement;
  readonly gain: Tone.Gain;
  /** Stops it once it has faded out. */
  rest?: ReturnType<typeof setTimeout>;
  file?: string;
}
/** One recording at a time, streamed from memory and cross-faded into the next. */
class Player {
  /** Two for the whole visit, taking turns: an iPhone only plays an element that was touched during a tap. */
  private readonly decks: readonly [Deck, Deck];
  private playing: Deck | null = null;
  private turn = 0;
  private readonly links = new Map<string, Promise<string>>();
  /** Where each recording was broken off, in seconds, to go on from there. */
  private readonly left = new Map<string, number>();
  private wanted: string | null | undefined = null;
  /** Counts requests, so that a slow download can tell whether it is still the latest. */
  private asked = 0;

  constructor(
    out: Tone.ToneAudioNode,
    /** Called when a recording has run its course and nothing else was asked for. */
    private readonly onEnd: () => void,
    /** Called when a recording cannot be downloaded. */
    private readonly onLost: (file: string) => void,
  ) {
    const deck = (): Deck => {
      const element = new Audio();
      const gain = new Tone.Gain(0).connect(out);
      Tone.connect(Tone.getContext().createMediaElementSource(element), gain);
      element.addEventListener('ended', () => {
        if (this.playing?.element !== element) return;
        this.wanted = null;
        this.onEnd();
      });
      return { element, gain };
    };
    this.decks = [deck(), deck()];
  }
  /** Must be called from a user gesture, before anything plays. */
  unlock() {
    for (const { element } of this.decks) element.load();
  }

  private link(file: string) {
    // asked for again it counts as new, or the song on air could be the one let go below
    const made = this.links.get(file) ?? attachment(`audio/${file}.mp3`).then((b) => URL.createObjectURL(b));
    this.links.delete(file);
    this.links.set(file, made);
    // a few stay at hand; a phone should not hold every song it has played
    for (const [oldest, link] of [...this.links].slice(0, -4)) {
      this.links.delete(oldest);
      void link.then((url) => {
        URL.revokeObjectURL(url);
        return url;
      }, mute);
    }
    return made;
  }
  /** Fades to a recording, or to silence. Asking for the one already playing changes nothing. */
  async play(file: string | null, fade = 1.6) {
    if (file === this.wanted) return;
    this.wanted = file;
    const ask = ++this.asked;
    // the song on air goes on until the next one has arrived
    const link = file
      ? await this.link(file).catch((fault: unknown) => {
          mute(fault);
          this.links.delete(file);
          return null;
        })
      : null;
    if (this.asked !== ask) return;
    if (file && !link) {
      this.wanted = undefined;
      this.onLost(file);
      return;
    }
    const old = this.playing;
    this.playing = null;
    if (old) {
      if (old.file) this.left.set(old.file, old.element.ended ? 0 : old.element.currentTime);
      old.gain.gain.rampTo(0, fade);
      old.rest = setTimeout(
        () => {
          old.element.pause();
        },
        fade * 1000 + 60,
      );
    }
    if (!file || !link) return;
    this.turn = 1 - this.turn;
    const deck = this.decks[this.turn === 0 ? 0 : 1];
    clearTimeout(deck.rest);
    deck.element.src = link;
    deck.element.currentTime = this.left.get(file) ?? 0;
    deck.file = file;
    this.playing = deck;
    deck.gain.gain.rampTo(1, old ? fade : 0.4);
    await deck.element.play().catch(mute);
  }
  /** Lets the page go quiet while the game is paused. */
  hold(paused: boolean) {
    const e = this.playing?.element;
    if (!e || e.paused === paused || e.ended) return;
    if (paused) e.pause();
    else void e.play().catch(mute);
  }
}

export class AudioFacade {
  station = 0;
  private song = 0;
  private mood: Mood = 'title';
  /** The recording last chosen for each mood. */
  private readonly picked = new Map<Mood, string | undefined>();
  private readonly lost = new Set<string>();
  private readonly music = new Tone.Volume(-60).toDestination();
  private readonly effects = new Tone.Volume(-6).toDestination();
  private readonly muffle = new Tone.Filter(18_000, 'lowpass').connect(this.music);
  private readonly deck = new Player(
    this.muffle,
    () => {
      if (this.tuned) this.song += 1;
      else this.draw();
      this.choose();
    },
    (file) => {
      // left out until the page is opened again, also if the network comes back
      this.lost.add(file);
      if (this.mood !== 'none' && this.picked.get(this.mood) === file) this.draw();
      this.choose();
    },
  );
  private readonly cues = new Map<Cue, Tone.ToneAudioBuffer>();
  private readonly engine = new Tone.FatOscillator(55, 'sawtooth', 18);
  private readonly engineLow = new Tone.Oscillator(28, 'square');
  private readonly engineTone = new Tone.Filter(420, 'lowpass');
  private readonly engineGain = new Tone.Gain(0).connect(this.effects);
  private readonly rain = new Tone.Noise('pink');
  private readonly rainGain = new Tone.Gain(0).connect(this.effects);
  private readonly wind = new Tone.Noise('brown');
  private readonly windTone = new Tone.Filter(300, 'bandpass', -12);
  private readonly windGain = new Tone.Gain(0).connect(this.effects);
  private readonly tyres = new Tone.Noise('white');
  private readonly tyreGain = new Tone.Gain(0).connect(this.effects);
  private readonly siren = new Tone.Oscillator(700, 'triangle');
  private readonly sirenGain = new Tone.Gain(0).connect(this.effects);
  private readonly bell = new Tone.MetalSynth({
    envelope: { attack: 0.001, decay: 1.1, release: 0.4 },
    harmonicity: 5.1,
    modulationIndex: 12,
    resonance: 3200,
    octaves: 0.6,
    volume: -20,
  }).connect(this.effects);
  private readonly boom = new Tone.NoiseSynth({
    noise: { type: 'brown' },
    envelope: { attack: 0.02, decay: 2.6, sustain: 0 },
    volume: 2,
  }).connect(this.effects);
  private readonly thud = new Tone.MembraneSynth({
    octaves: 3,
    pitchDecay: 0.05,
    envelope: { attack: 0.001, decay: 0.2, sustain: 0 },
    volume: -8,
  }).connect(this.effects);
  private readonly crunch = new Tone.NoiseSynth({
    noise: { type: 'white' },
    envelope: { attack: 0.001, decay: 0.15, sustain: 0 },
    volume: -19,
  }).connect(this.effects);
  private readonly steamTone = new Tone.Filter(2200, 'highpass').connect(this.effects);
  private readonly steam = new Tone.NoiseSynth({
    noise: { type: 'white' },
    envelope: { attack: 0.02, decay: 0.55, sustain: 0 },
    volume: -14,
  }).connect(this.steamTone);
  private readonly horn = new Tone.PolySynth(Tone.Synth, {
    oscillator: { type: 'sawtooth' },
    envelope: { attack: 0.02, decay: 0.05, sustain: 0.8, release: 0.08 },
    volume: -20,
  }).connect(this.effects);
  private readonly cow = new Tone.MonoSynth({
    oscillator: { type: 'sawtooth' },
    filter: { type: 'bandpass', Q: 2 },
    filterEnvelope: { attack: 0.25, decay: 0.5, sustain: 0.4, release: 0.4, baseFrequency: 260, octaves: 1.4 },
    envelope: { attack: 0.09, decay: 0.2, sustain: 0.8, release: 0.35 },
    volume: -6,
  }).connect(this.effects);
  private readonly tick = new Tone.MembraneSynth({
    octaves: 1,
    pitchDecay: 0.008,
    envelope: { attack: 0.001, decay: 0.03, sustain: 0 },
    volume: -22,
  }).connect(this.effects);
  private readonly screams = new Screams();
  private readonly due = new Map<string, number>();
  private ready = false;
  private driving = false;
  private heard = -1;
  private hushed = false;

  /** What the browser lets the sound do: it stays suspended until a tap, and iPhones interrupt it for a call. */
  get state() {
    return Tone.getContext().state;
  }

  /** Must be called from a user gesture. */
  async start() {
    if (this.ready) return;
    this.deck.unlock();
    // a call, or a look at another app, stops the sound until the next tap
    const wake = () => {
      if (this.state !== 'running') void Tone.start().catch(mute);
      // a song the phone refused or stopped is tried again here, where the tap allows it
      this.deck.hold(this.hushed);
    };
    window.addEventListener('pointerup', wake);
    window.addEventListener('keydown', wake);
    // no frame is drawn behind another tab or app, so nothing else would turn the engine and the rain down
    document.addEventListener('visibilitychange', () => {
      Tone.getDestination().mute = document.hidden;
      this.deck.hold(document.hidden || this.hushed);
    });
    await Tone.start().catch(mute);
    this.ready = true;
    this.engine.connect(this.engineTone);
    this.engineLow.connect(this.engineTone);
    this.engineTone.connect(this.engineGain);
    this.rain.connect(new Tone.Filter(2400, 'highpass').connect(this.rainGain));
    this.wind.connect(this.windTone);
    this.windTone.connect(this.windGain);
    this.tyres.connect(new Tone.Filter(1500, 'bandpass').connect(this.tyreGain));
    this.siren.connect(this.sirenGain);
    for (const s of [this.engine, this.engineLow, this.rain, this.wind, this.tyres, this.siren]) s.start();
    await Promise.all(
      CUES.map(async (name) => {
        const sample = await Tone.getContext().decodeAudioData(
          await (await attachment(`audio/${name}.mp3`)).arrayBuffer(),
        );
        this.cues.set(name, new Tone.ToneAudioBuffer(sample));
      }),
    ).catch(mute);
    this.choose();
  }

  /** Whether this build carries a recording and it has not failed to download. */
  private readonly has = (file: string) =>
    !this.lost.has(file) && document.getElementById(`audio/${file}.mp3`) !== null;
  /** Another recording for the present mood than the one it had last. */
  private draw() {
    if (this.mood === 'none') return;
    const files = MOODS[this.mood].filter(this.has);
    this.picked.set(this.mood, another(files, this.picked.get(this.mood), Math.random()));
  }
  private songs(): Song[] {
    return STATIONS[this.station].songs.filter((s) => this.has(s.file));
  }

  /** Whether the car radio is what you hear. */
  private get tuned() {
    return this.mood === 'walk' && this.driving;
  }
  /** Picks the recording that fits the scene, or the car radio if nothing more urgent is going on. */
  private choose() {
    if (!this.ready) return;
    if (this.mood === 'none') void this.deck.play(null);
    else if (this.tuned) {
      const songs = this.songs();
      void this.deck.play(songs.length ? songs[this.song % songs.length].file : null, 0.5);
    } else {
      if (!this.picked.has(this.mood)) this.draw();
      void this.deck.play(this.picked.get(this.mood) ?? null, this.mood === 'fight' ? 0.4 : 1.6);
    }
  }
  /** Changes the mood. Each goes on with the recording it had, until that has run its course. */
  score(mood: Mood) {
    if (mood === this.mood) return;
    this.mood = mood;
    this.choose();
  }
  tune(n: number) {
    this.station = ((n % STATIONS.length) + STATIONS.length) % STATIONS.length;
    // anywhere in the programme, or nobody would ever hear the end of it
    this.song = Math.floor(Math.random() * this.songs().length);
    this.choose();
  }
  /** The song on air, if the radio is on. */
  get onAir(): Song | null {
    const songs = this.songs();
    return songs.length ? songs[this.song % songs.length] : null;
  }
  /** Plays a recorded effect. `near` runs from 0, out of earshot, to 1, in your hand, and `pan` from -1, left, to 1, right. */
  cue(name: Cue, near = 1, rate = 1, pan = 0) {
    const url = this.cues.get(name);
    if (!this.ready || near < 0.02 || !url) return;
    // a new voice each time, so shots can overlap
    // a panner makes what is in the middle quieter, so only what has a side gets one
    const side = pan ? new Tone.Panner(clamp(pan, -1, 1)).connect(this.effects) : null;
    const volume = new Tone.Gain(clamp(near) ** 1.4).connect(side ?? this.effects);
    const voice = new Tone.ToneBufferSource({
      url,
      playbackRate: rate * (0.97 + Math.random() * 0.06),
      onended: () => {
        voice.dispose();
        volume.dispose();
        side?.dispose();
      },
    }).connect(volume);
    voice.start();
  }
  /** Also before the browser lets anything sound, or the music would come in at the silence it starts from. */
  levels(music: number, effects: number) {
    this.music.volume.rampTo(music > 0.01 ? Tone.gainToDb(music) - 7 : -80, 0.2);
    this.effects.volume.rampTo(effects > 0.01 ? Tone.gainToDb(effects) - 2 : -80, 0.2);
  }

  update(s: {
    rpm: number;
    /** On a tram: electric motors and steel wheels in place of an engine. */
    rails: boolean;
    load: number;
    riding: boolean;
    slip: number;
    rain: number;
    gust: number;
    siren: number;
    t: number;
    paused: boolean;
  }) {
    if (!this.ready) return;
    // every ramp below lasts at least this long, and scheduling them costs more than the physics
    if (Math.abs(s.t - this.heard) < 0.05 && s.paused === this.hushed) return;
    this.heard = s.t;
    this.hushed = s.paused;
    this.deck.hold(s.paused);
    if (this.engineLow.mute !== s.rails) {
      this.engineLow.mute = s.rails;
      this.engine.type = s.rails ? 'triangle' : 'sawtooth';
    }
    // the gears of a tram's motors sing higher the faster it goes, and it stands in silence
    const f = s.rails ? 90 + s.rpm * 520 : 42 + s.rpm * 132;
    this.engine.frequency.rampTo(f, 0.06);
    this.engineLow.frequency.rampTo(f / 2, 0.06);
    this.engineTone.frequency.rampTo(260 + s.rpm * 900 + s.load * 700, 0.08);
    this.engineGain.gain.rampTo(
      s.riding && !s.paused
        ? s.rails
          ? clamp(s.rpm * 12) * (0.03 + s.load * 0.04)
          : 0.05 + s.load * 0.06 + s.rpm * 0.03
        : 0,
      0.1,
    );
    this.rainGain.gain.rampTo(clamp(s.rain * 1.1) * 0.15, 0.4);
    this.windGain.gain.rampTo(s.gust * 0.45, 0.3);
    this.windTone.frequency.rampTo(220 + s.gust * 420, 0.5);
    const rolling = s.rails && !s.paused ? s.rpm * 0.05 : 0;
    this.tyreGain.gain.rampTo(s.paused ? 0 : Math.max(rolling, clamp((s.slip - 3.2) / 9) * 0.16), 0.05);
    this.siren.frequency.rampTo(720 + Math.sin(s.t * 3.4) * 260, 0.05);
    this.sirenGain.gain.rampTo(s.paused ? 0 : s.siren * 0.07, 0.2);
    if (s.riding !== this.driving) {
      this.driving = s.riding;
      this.choose();
    }
  }
  /**
   * A one-voice synth rejects a note that starts no later than its last one. This returns a safe start time, or null
   * when the voice struck so recently that another note would not be heard.
   */
  private slot(voice: string, gap: number, delay = 0): number | null {
    if (!this.ready) return null;
    const at = Tone.now() + delay;
    if (at < (this.due.get(voice) ?? 0)) return null;
    this.due.set(voice, at + gap);
    return at;
  }
  thunder(power: number) {
    const at = this.slot('boom', 0.6, 0.4 + Math.random() * 1.6);
    if (at !== null) this.boom.triggerAttackRelease(1.6, at, clamp(power));
  }
  crash(power: number) {
    const at = this.slot('crash', 0.09);
    if (at === null) return;
    this.thud.triggerAttackRelease('G1', '8n', at, clamp(power));
    this.crunch.triggerAttackRelease('8n', at, clamp(power));
  }
  /** Fire meeting smoke: a short burst of steam. */
  hiss(near = 1) {
    if (near < 0.02) return;
    const at = this.slot('hiss', 0.15);
    if (at !== null) this.steam.triggerAttackRelease(0.55, at, clamp(near));
  }
  /**
   * A recorded cry from `who`. `near` and `pan` are as for `cue`, and `hurt` tells being struck from being frightened.
   */
  scream(who: object, female: boolean | undefined, near: number, hurt: boolean, pan = 0) {
    // somebody out of earshot takes up no place
    if (!this.ready || near < 0.02) return;
    const cry = this.screams.next(who, female, hurt, Tone.now(), Math.random());
    if (cry) this.cue(cry, near, 1, pan);
  }
  dingDing(near: number) {
    const at = this.slot('bell', 0.6);
    if (at === null) return;
    for (const d of [0, 0.22]) this.bell.triggerAttackRelease('C5', '16n', at + d, clamp(near));
  }
  moo(near = 1) {
    const at = this.slot('cow', 1.5);
    if (at === null) return;
    this.cow.triggerAttackRelease('D#2', 0.95, at, clamp(near));
    this.cow.frequency.exponentialRampToValueAtTime(Tone.Frequency('G2').toFrequency(), at + 0.3);
    this.cow.frequency.exponentialRampToValueAtTime(Tone.Frequency('D2').toFrequency(), at + 1.2);
  }
  honk(big: boolean) {
    if (this.ready) this.horn.triggerAttackRelease(big ? ['D3', 'F#3', 'A3'] : ['A4', 'C#5'], 0.28);
  }
  /** The tok-tok-tok of a Hong Kong pedestrian crossing. */
  crossing() {
    const at = this.slot('tick', 0.1);
    if (at !== null) this.tick.triggerAttackRelease('G5', '64n', at, 0.6);
  }
}
