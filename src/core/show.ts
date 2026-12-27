// The preview of the road ahead: while it runs, his figure on the map does what the preview says, not what his phone told last.
export type Shown = 'car' | 'walk' | 'goal';
let as: Shown | null = null; const all = new Set<() => void>();
export const shown = (): Shown | null => as;
export function show(v: Shown | null): void { if (v === as) return; as = v; for (const f of all) f(); }
export const onShow = (f: () => void): void => { all.add(f); };
