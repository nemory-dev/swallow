import { useEffect, useRef, useState } from 'react';
import type { PdfFigure, StudyNote, SwallowBridge } from '../shared/types.js';
import { useLanguage } from './LanguageContext.js';
import { createPageQueue } from './pdf-page-queue.js';

export function usePdfFigures(bridge: SwallowBridge | undefined, documentId?: string) {
  const [result, setResult] = useState<{ id: string; figures: PdfFigure[]; failed?: boolean }>();
  useEffect(() => {
    if (!documentId || !bridge?.pdfFigures) return;
    let live = true;
    void bridge.pdfFigures(documentId).then(figures => {
      if (live) setResult({ id: documentId, figures });
    }, () => { if (live) setResult({ id: documentId, figures: [], failed: true }); });
    return () => { live = false; };
  }, [documentId, bridge]);
  return result?.id === documentId ? result : undefined;
}

// Coalesce multiple equations from the same page. Keep the original bitmap only
// while an extraction is in flight, never in the database.
const pages = createPageQueue<HTMLImageElement>();
function load(bridge: SwallowBridge, id: string, page: number) {
  return pages(id + ':' + page, async () => {
    const img = new Image();
    img.src = await bridge.renderPdfPage(id, page);
    await img.decode();
    return img;
  });
}

export function InlineFigure({ bridge, id, figure }: { bridge: SwallowBridge; id: string; figure: PdfFigure }) {
  const { t } = useLanguage();
  const [image, setImage] = useState<string>();
  const [failed, setFailed] = useState(false);
  const zoom = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    let live = true;
    setImage(undefined); setFailed(false);
    const page = load(bridge, id, figure.page);
    void page.promise.then(img => {
      if (!live) return;
      const [x,y,w,h] = figure.box;
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(w * img.naturalWidth));
      canvas.height = Math.max(1, Math.round(h * img.naturalHeight));
      const g = canvas.getContext('2d');
      if (!g) throw new Error();
      g.drawImage(img, -Math.round(x * img.naturalWidth), -Math.round(y * img.naturalHeight));
      setImage(canvas.toDataURL());
    }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; page.release(); };
  }, [bridge, id, figure]);
  const label = figure.alt.replace(/^\[(.+)\]$/, '$1') || t('pdf.page', { page: figure.page });
  return <figure className="inline-figure">
    {figure.scanKind && <figcaption>{t('concept.range', { page: figure.page })} · {label}</figcaption>}
    {failed ? <p role="alert">{label} · {t('concept.pageFailed')}</p> : image ?
      <button type="button" title={t('concept.zoom')} onClick={() => zoom.current?.showModal()}>
        <img src={image} alt={label} />
      </button> : <span role="status">{t('pdf.loading')}</span>}
    <dialog className="pdf-dialog" ref={zoom}>
      <div className="pdf-toolbar"><strong>{label}</strong><button className="secondary-button" onClick={() => zoom.current?.close()}>{t('common.close')}</button></div>
      <div className="pdf-zoom-scroll"><img src={image} alt={label} /></div>
    </dialog>
  </figure>;
}

export function CardFigure({ bridge, note }: { bridge: SwallowBridge; note: StudyNote }) {
  const offset = note.selection?.figureOffset;
  const id = note.source.documentId;
  const result = usePdfFigures(bridge, offset === undefined ? undefined : id);
  const figure = result?.figures.find(f => f.page === note.page && f.offset === offset);
  return figure ? <InlineFigure bridge={bridge} id={id} figure={figure} /> : null;
}
