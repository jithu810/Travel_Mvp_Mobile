// The looping scene shown while a journey has no stops. Positions are dp centres inside the scene.
export const sceneWidth = 296, sceneHeight = 128;
export const sceneSpots = [38, 148, 258] as const;
// Short phones keep a smaller scene so the first-stop card stays in reach.
export function sceneScale(windowHeight: number) { return windowHeight < 720 ? 0.62 : 1; }
export type SceneStep = Readonly<{ clip: 'idle' | 'walk' | 'run' | 'wave' | 'camera'; from: number; to: number; duration: number; line?: string; photo?: boolean }>;
const [start, middle, end] = sceneSpots;
export const sceneSteps: readonly SceneStep[] = [
  { clip: 'idle', from: start, to: start, duration: 2600, line: 'Where shall we go first?' },
  { clip: 'walk', from: start, to: middle, duration: 2600 },
  { clip: 'camera', from: middle, to: middle, duration: 3200, line: 'I’ll keep your photos here.', photo: true },
  { clip: 'run', from: middle, to: end, duration: 1500, photo: true },
  { clip: 'wave', from: end, to: end, duration: 3200, line: 'Add your first stop!', photo: true },
  { clip: 'idle', from: end, to: end, duration: 1500, photo: true },
  { clip: 'run', from: end, to: start, duration: 2400 },
];
