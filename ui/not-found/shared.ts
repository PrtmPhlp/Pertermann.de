export type SceneProps = {
  /** Colour of the page background, used to fade distant points. */
  background: string;
  /** Foreground colour, follows the light/dark theme. */
  color: string;
  /** True when the visitor prefers reduced motion: draw one calm frame. */
  still: boolean;
};

/** Small seeded generator so scenes are random-looking but deterministic. */
export function createRandom(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d_2b_79_f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}
