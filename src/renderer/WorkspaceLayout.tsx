import { createContext, useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useLanguage } from './LanguageContext.js';
import { defaultPanels, panelLimits, parsePanels, resizedPanel, visiblePanels, type Panels, type PanelSide } from './workspace-layout.js';
import './workspace.css';

export type WorkspaceMode = 'study' | 'translate';
const DENSITY_KEY = 'swallow.reading-density.v1';
const densities = ['compact', 'normal', 'large'] as const;
type Density = typeof densities[number];

function loadDensity(): Density {
  try {
    const value = localStorage.getItem(DENSITY_KEY);
    return densities.find(item => item === value) ?? 'normal';
  } catch { return 'normal'; }
}

const KEY = 'swallow.panels.v1';
const Context = createContext({ mode: 'study' as WorkspaceMode, panels: defaultPanels, setPractice: (_view: ReactNode) => {}, rightOverlay: false, change: (_value: Partial<Panels>) => {}, openRight: () => {}, closeRight: () => {} });
export const useWorkspace = () => useContext(Context);

export function WorkspaceLayout({ mode, onMode, documentId, compactReview, children }: { compactReview?: ReactNode; mode: WorkspaceMode; onMode: (mode: WorkspaceMode) => void; documentId?: string; children: ReactNode }) {
  const { t } = useLanguage();
  const [saved, setSaved] = useState(() => { try { return parsePanels(localStorage.getItem(KEY)); } catch { return { ...defaultPanels }; } });
  const savedRef = useRef(saved);
  const [width, setWidth] = useState(window.innerWidth);
  const [practice, setPractice] = useState<ReactNode>(null);
  const [overlay, setOverlay] = useState<PanelSide | null>(null);
  const [error, setError] = useState(false);
  const [density, setDensity] = useState(loadDensity);
  const [densityError, setDensityError] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => { setOverlay(null); setPractice(null); }, [documentId]);
  useEffect(() => {
    const resize = () => { setWidth(window.innerWidth); setOverlay(null); };
    window.addEventListener('resize', resize); return () => window.removeEventListener('resize', resize);
  }, []);
  const panels = visiblePanels(saved, width);
  if (overlay) panels[overlay === 'left' ? 'leftClosed' : 'rightClosed'] = false;
  const change = (value: Partial<Panels>) => {
    const next = { ...savedRef.current, ...value }; savedRef.current = next; setSaved(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); setError(false); } catch { setError(true); }
  };
  const changeDensity = (next: Density) => {
    const reader = container.current?.querySelector<HTMLElement>('.study-pane, .reading-pane');
    const anchor = reader && Array.from(reader.querySelectorAll<HTMLElement>('.study-source, .source-text, .study-pdf, .study-actions, .study-question'))
      .find(el => el.checkVisibility() && el.getBoundingClientRect().bottom >= reader.getBoundingClientRect().top);
    const top = anchor?.getBoundingClientRect().top;
    setDensity(next);
    try { localStorage.setItem(DENSITY_KEY, next); setDensityError(false); }
    catch { setDensityError(true); }
    if (reader && anchor && top !== undefined) requestAnimationFrame(() => {
      if (anchor.isConnected) reader.scrollTop += anchor.getBoundingClientRect().top - top;
    });
  };
  const toggle = (side: PanelSide) => {
    const field = side === 'left' ? 'leftClosed' : 'rightClosed';
    if (width < (side === 'left' ? 800 : 1200)) setOverlay(panels[field] ? side : null);
    else change({ [field]: !panels[field] });
  };
  const openRight = () => { if (width < 1200) setOverlay('right'); else change({ rightClosed: false }); };
  const restoreToggle = (side: PanelSide) => requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(`.workspace-toolbar [aria-controls="${side === 'left' ? 'library-panel' : 'auxiliary-panel'}"]`)?.focus());
  const closeRight = () => { setOverlay(null); if (width >= 1200) change({ rightClosed: true }); restoreToggle('right'); };
  useEffect(() => {
    if (!overlay || practice) return;
    const panel = container.current?.querySelector<HTMLElement>(overlay === 'left' ? '.library-pane' : '.auxiliary-pane');
    if (!panel) return;
    const background = [...(container.current?.children ?? [])].filter((element): element is HTMLElement => element instanceof HTMLElement && element !== panel && !element.classList.contains('panel-backdrop'));
    for (const element of background) element.inert = true;
    panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'true');
    const focusable = () => [...panel.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), summary, [tabindex="0"]')].filter(element => element.getClientRects().length > 0);
    focusable()[0]?.focus();
    const keyboard = (event: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return;
      if (event.key === 'Escape') { event.preventDefault(); setOverlay(null); restoreToggle(overlay); }
      if (event.key === 'Tab') {
        const elements = focusable(), first = elements[0], last = elements.at(-1);
        if (!first) { event.preventDefault(); return; }
        if (event.shiftKey && (document.activeElement === first || !panel.contains(document.activeElement))) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && (document.activeElement === last || !panel.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
      }
    };
    window.addEventListener('keydown', keyboard);
    return () => { window.removeEventListener('keydown', keyboard); for (const element of background) element.inert = false; panel.removeAttribute('role'); panel.removeAttribute('aria-modal'); };
  }, [overlay, practice]);
  const style = { '--left-width': `${panels.leftClosed ? 0 : panels.left}px`, '--right-width': `${panels.rightClosed ? 0 : panels.right}px` } as CSSProperties;
  return <Context.Provider value={{ mode, panels, change, openRight, closeRight, setPractice, rightOverlay: overlay === 'right' }}>
    {practice && <main data-density={density} className="practice-view">{practice}</main>}
    <div className="workspace-toolbar" hidden={!!practice}>
      <button className="secondary-button library-panel-toggle" aria-controls="library-panel" aria-expanded={!panels.leftClosed} onClick={() => toggle('left')}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" /><path d={panels.leftClosed ? 'm13 9 3 3-3 3' : 'm17 9-3 3 3 3'} /></svg>{t(panels.leftClosed ? 'ux.expandLibrary' : 'ux.collapseLibrary')}</button>
      {panels.leftClosed && compactReview}
      <div className="workspace-modes" role="group" aria-label={t('ux.activity')}>
        <button aria-pressed={mode === 'study'} onClick={() => onMode('study')}>{t('ux.study')}</button>
        <button aria-pressed={mode === 'translate'} onClick={() => { onMode('translate'); openRight(); }}>{t('ux.translate')}</button>
      </div>
      <div className="reader-settings">
        <select aria-label={t('read.display')} title={t('read.display')} value={density}
          onChange={event => changeDensity(event.target.value as Density)}>
          {densities.map(value => <option key={value} value={value}>{t(`read.${value}` as const)}</option>)}
        </select>
        <button className="secondary-button" aria-controls="auxiliary-panel" aria-expanded={!panels.rightClosed} onClick={() => toggle('right')}>{t('ux.toolsToggle')}</button>
      </div>
    </div>
    {error && <p role="status" className="small-copy panel-save-error">{t('ux.panelSaveError')}</p>}
    {densityError && <p role="alert" className="small-copy panel-save-error">{t('read.settingsError')}</p>}
    <div hidden={!!practice} data-density={density} ref={container} className={`workspace adjustable-workspace ${panels.leftClosed ? 'left-closed' : ''} ${panels.rightClosed ? 'right-closed' : ''} ${overlay ? `overlay-${overlay}` : ''}`} style={style}>
      {overlay && <button className="panel-backdrop" tabIndex={-1} aria-label={t('common.close')} onClick={() => { restoreToggle(overlay); setOverlay(null); }} />}
      {children}
    </div>
  </Context.Provider>;
}

export function PanelDivider({ side }: { side: PanelSide }) {
  const { t } = useLanguage();
  const { panels, change } = useWorkspace();
  const drag = useRef<{ x: number; width: number } | null>(null);
  const adjust = (value: number) => change({ [side]: resizedPanel(side, value) });
  return <div className={`panel-divider divider-${side}`} role="separator" tabIndex={0} aria-orientation="vertical"
    aria-label={t(side === 'left' ? 'ux.resizeLibrary' : 'ux.resizeTools')} aria-controls={side === 'left' ? 'library-panel' : 'auxiliary-panel'}
    aria-valuemin={panelLimits[side][0]} aria-valuemax={panelLimits[side][1]} aria-valuenow={panels[side]}
    onPointerDown={event => { if (event.button !== 0) return; event.preventDefault(); event.currentTarget.focus(); event.currentTarget.setPointerCapture(event.pointerId); drag.current = { x: event.clientX, width: panels[side] }; }}
    onPointerMove={event => { if (drag.current) adjust(drag.current.width + (event.clientX - drag.current.x) * (side === 'left' ? 1 : -1)); }}
    onPointerUp={event => { drag.current = null; if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }}
    onPointerCancel={() => { drag.current = null; }} onLostPointerCapture={() => { drag.current = null; }}
    onDoubleClick={() => adjust(defaultPanels[side])}
    onKeyDown={event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      adjust(event.key === 'Home' ? panelLimits[side][0] : event.key === 'End' ? panelLimits[side][1]
        : panels[side] + (event.key === 'ArrowRight' ? 1 : -1) * (side === 'left' ? 1 : -1) * (event.shiftKey ? 40 : 16));
    }} />;
}
