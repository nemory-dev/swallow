import { speechParts } from '../src/learning/speech.js';
import type { SpeechCommand, SpeechState } from '../src/shared/types.js';

export interface SpeechEngine {
  readonly state: SpeechState;
  subscribe(listener: (state: SpeechState) => void): () => void;
  speak(source: string, voiceId: string, rate: number): Promise<void>;
  control(command: SpeechCommand): void;
}
interface Run { parts: string[]; index: number; voiceId: string; rate: number; starting: boolean; paused: boolean }

/** Plays text longer than one engine request as a single playback, part by part. */
export class SpeechQueue implements SpeechEngine {
  #state: SpeechState = { status: 'idle', error: null };
  #listeners = new Set<(state: SpeechState) => void>();
  #run: Run | undefined;
  constructor(private engine: SpeechEngine) { engine.subscribe(state => this.receive(state)); }
  get state(): SpeechState { return { ...this.#state }; }
  subscribe(listener: (state: SpeechState) => void) { this.#listeners.add(listener); return () => { this.#listeners.delete(listener); }; }
  private publish(status: SpeechState['status'], error: string | null = null) {
    this.#state = { status, error };
    for (const listener of this.#listeners) listener(this.state);
  }
  async speak(source: string, voiceId: string, rate: number): Promise<void> {
    this.control('stop');
    const parts = speechParts(source);
    // The engine reports empty input in its own words.
    const run: Run = { parts: parts.length ? parts : [source], index: 0, voiceId, rate, starting: false, paused: false };
    this.#run = run;
    await this.start(run);
  }
  private async start(run: Run): Promise<void> {
    run.starting = true;
    try { await this.engine.speak(run.parts[run.index]!, run.voiceId, run.rate); }
    catch (cause) {
      if (this.#run === run) {
        this.#run = undefined;
        this.publish('idle', this.engine.state.error ?? (cause instanceof Error ? cause.message : null));
      }
      throw cause;
    }
    if (this.#run !== run) return;
    run.starting = false;
    // A very short part can end before its start is confirmed.
    if (this.engine.state.status === 'idle') this.finish(run, this.engine.state.error);
    else if (run.paused) this.engine.control('pause');
  }
  private receive(state: SpeechState) {
    const run = this.#run;
    if (!run) return;
    if (run.starting) {
      // Engines report idle while replacing a request; listeners should not see that gap.
      if (state.status === 'speaking' && !run.paused) this.publish('speaking');
    } else if (state.status === 'idle') this.finish(run, state.error);
    else this.publish(state.status);
  }
  private finish(run: Run, error: string | null) {
    if (error || run.index + 1 >= run.parts.length) {
      this.#run = undefined; this.publish('idle', error); return;
    }
    run.index++; run.paused = false;
    void this.start(run).catch(() => undefined); // start() already published the failure.
  }
  control(command: SpeechCommand): void {
    const run = this.#run;
    if (command === 'stop') {
      this.#run = undefined; this.engine.control('stop'); this.publish('idle');
    } else if (run?.starting && this.#state.status !== 'idle') {
      if (command !== 'pause' && command !== 'resume') throw new Error('지원하지 않는 음성 동작입니다.');
      run.paused = command === 'pause';
      this.publish(run.paused ? 'paused' : 'speaking');
    } else this.engine.control(command);
  }
}
