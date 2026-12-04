export type PlaybackState = { playing: boolean; time: number };

/** Uniform control surface every syncable player implements (LSP). */
export interface PlayerController {
  getTime(): number;
  isPlaying(): boolean;
  seek(time: number): void;
  play(): void;
  pause(): void;
}

export type PlayerProps = {
  /** Called with a controller when ready, or null if the player can't be controlled. */
  onReady: (controller: PlayerController | null) => void;
  /** Called when the *local user* plays, pauses or seeks. */
  onLocalChange: (state: PlaybackState) => void;
  /** The video played to its end (drives the queue). */
  onEnded?: () => void;
};
