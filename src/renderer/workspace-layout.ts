export type PanelSide = 'left' | 'right';
export interface Panels { left: number; right: number; leftClosed: boolean; rightClosed: boolean }
export const panelLimits = { left: [190, 360], right: [300, 560] } as const;
export const defaultPanels: Panels = { left: 224, right: 350, leftClosed: false, rightClosed: false };
export function resizedPanel(side: PanelSide, width: number): number {
  return Math.round(Math.min(panelLimits[side][1], Math.max(panelLimits[side][0], width)));
}
export function parsePanels(raw: string | null): Panels {
  try {
    const value = JSON.parse(raw ?? 'null') as Panels;
    if (!value || typeof value.leftClosed !== 'boolean' || typeof value.rightClosed !== 'boolean'
      || !Number.isFinite(value.left) || !Number.isFinite(value.right)
      || resizedPanel('left', value.left) !== value.left || resizedPanel('right', value.right) !== value.right) return { ...defaultPanels };
    return { left: value.left, right: value.right, leftClosed: value.leftClosed, rightClosed: value.rightClosed };
  } catch { return { ...defaultPanels }; }
}
export function visiblePanels(saved: Panels, width: number): Panels {
  const visible = { ...saved, leftClosed: saved.leftClosed || width < 800, rightClosed: saved.rightClosed || width < 1200 };
  if (!visible.leftClosed && !visible.rightClosed) {
    visible.right = Math.min(visible.right, Math.max(300, width - visible.left - 440));
    visible.left = Math.min(visible.left, Math.max(190, width - visible.right - 440));
  }
  return visible;
}
