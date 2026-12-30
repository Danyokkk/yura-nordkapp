// The preview of the road ahead: while it runs, his figure on the map does what the preview says, not what his phone told last.
export type Shown = 'car' | 'walk' | 'goal';
let as: Shown | null = null; const all = new Set<() => unknown>();
export const shown = (): Shown | null => as;
/** Resolves when he is there as wanted: a car, for example, has to be loaded first. */
export function show(v: Shown | null): Promise<unknown> { if (v === as) return Promise.resolve(); as = v; return Promise.all([...all].map((f) => f())); }
/** f: called at every change; it may return a promise for the moment when all of it is there */
export const onShow = (f: () => unknown): void => { all.add(f); };
