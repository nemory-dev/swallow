import { useEffect, useMemo, useRef, useState } from 'react';
import { conceptBlocks, type ReadingConcept } from '../learning/pdf-concepts.js';
import { MAX_SOURCE_SELECTION } from '../learning/source-question.js';
import { unitPage } from '../learning/pdf.js';
import { useLanguage } from './LanguageContext.js';
import { useSourceQuestions } from './SourceQuestions.js';
import { InlineFigure, usePdfFigures } from './PdfFigure.js';
import { NoteExcerpt, PdfStudyTable } from './PdfStudyText.js';
import { SourceExcerpt } from './SourceExcerpt.js';
import { PdfOriginal, PdfPassageSource } from './PdfReader.js';
import type { PdfCardInput, PdfFigure, SourceSelection, StudyDocument, StudyNote, SwallowBridge } from '../shared/types.js';

type Focus = SourceSelection & { label: string; figure?: PdfFigure };

function CardEditor({ focus, save, close }: { focus: Focus; save: (input: PdfCardInput) => Promise<void>; close: () => void }) {
  const { t, errorText } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { dialog.current?.showModal(); }, []);
  async function submit() {
    if (busy || !question.trim() || !answer.trim()) return;
    setBusy(true); setError('');
    const { documentId, unitId, start, end, quote, figure } = focus;
    try {
      await save({ documentId, unitId, start, end, quote, question, answer, figureOffset: figure?.offset });
      close();
    } catch (cause) { setError(errorText(cause)); setBusy(false); }
  }
  return <dialog ref={dialog} className="document-dialog pdf-card" aria-label={t('concept.card')}
    onCancel={event => { event.preventDefault(); if (!busy) close(); }}>
    <h3>{t('concept.card')}</h3>
    <details><summary>{focus.label}</summary>{focus.figure?.alt && <p>{focus.figure.alt}</p>}<NoteExcerpt pdf text={focus.quote} /></details>
    <label className="field-label">{t('concept.prompt')}<textarea value={question} maxLength={1500} disabled={busy} onChange={e => setQuestion(e.target.value)} /></label>
    <label className="field-label">{t('concept.answer')}<textarea value={answer} maxLength={10000} disabled={busy} onChange={e => setAnswer(e.target.value)} /></label>
    {error && <p role="alert">{error}</p>}
    <div className="study-actions"><button type="button" className="secondary-button" disabled={busy} onClick={close}>{t('common.cancel')}</button>
      <button type="button" className="primary-button" disabled={busy || !question.trim() || !answer.trim()} onClick={() => void submit()}>{t('concept.save')}</button></div>
  </dialog>;
}

export function PdfConceptReader({ group, doc, bridge, disabled, onSaved }: {
  group: ReadingConcept; doc: StudyDocument; bridge: SwallowBridge; disabled: boolean; onSaved: (note: StudyNote) => void;
}) {
  const { t } = useLanguage();
  const questions = useSourceQuestions();
  const result = usePdfFigures(bridge, doc.id);
  const blocks = useMemo(() => conceptBlocks(doc, group, result?.figures ?? []), [doc, group, result]);
  const [selected, setSelected] = useState('all');
  const [editor, setEditor] = useState<Focus>();
  const [captured, setCaptured] = useState(false);
  const start = group.units[0]!.start, end = group.units.at(-1)!.end;
  const choices = new Map<string, Focus>();
  function add(key: string, from: number, to: number, label: string, figure?: PdfFigure) {
    const unit = group.units.find(u => from >= u.start && from < u.end);
    if (!unit || to - from > MAX_SOURCE_SELECTION || !doc.source.slice(from, to).trim()) return;
    choices.set(key, { documentId: doc.id, unitId: unit.id, start: from, end: to, quote: doc.source.slice(from,to), label, figure });
  }
  add('all', start, end, t('concept.whole'));
  for (const block of blocks) {
    if (block.kind === 'figure') {
      const u = group.units.find(u => block.start >= u.start && block.start < u.end)!;
      add('f'+block.start, u.start, u.end, t('concept.figure') + ' · ' + block.figure.alt.replace(/^\[(.+)\]$/, '$1').slice(0,64), block.figure);
    } else if (block.kind === 'text') {
      add('p'+block.start, block.start, block.end, t('concept.paragraph') + ' · ' + block.text.replace(/\s+/g,' ').slice(0,48));
    } else if (block.kind === 'table') {
      add('t'+block.start, block.start, block.end, t('concept.table') + ' · ' + block.rows[0]!.join(' · ').slice(0,50));
    }
  }
  const active = choices.get(selected) ?? choices.values().next().value;
  const candidate = captured && questions.candidate && questions.candidate.start >= start && questions.candidate.end <= end ? questions.candidate : null;
  const ask = (item: Focus) => {
    // A scanned region's label is its own source text; sending it again would only repeat the quote.
    const alt = item.figure && !item.figure.scanKind ? item.figure.alt.slice(0, 2000).trim() : '';
    questions.selectRange?.(item.start, item.end, alt || undefined, item.figure);
  };
  const scanned = group.units.some(u => unitPage(doc, u)?.scan);
  const originals = group.units.filter((u,i,all) => !blocks.some(b => b.kind === 'original' && b.page === unitPage(doc,u)?.page) && (i===0 || unitPage(doc,all[i-1]!)?.page !== unitPage(doc,u)?.page));
  return <>
    <article className="study-source concept-text" tabIndex={0}
      onMouseUp={event => setCaptured(questions.capture(event.currentTarget,start,end))}
      onKeyUp={event => { if (event.key === 'Shift' || event.shiftKey) setCaptured(questions.capture(event.currentTarget,start,end)); }}
      onContextMenu={event => { if (questions.capture(event.currentTarget,start,end,true)) event.preventDefault(); }}>
      {candidate && <div className="source-selection-action">
        <button className="primary-button" onPointerDown={e => e.preventDefault()} onClick={questions.select}>{t('ux.askSelection')}</button>
        {bridge.savePdfCard && <button className="secondary-button" disabled={disabled} onPointerDown={e => e.preventDefault()} onClick={() => setEditor({ ...candidate, label: t('concept.selection') })}>{t('concept.selectedCard')}</button>}
      </div>}
      {scanned && <p className="small-copy concept-note" role="note">{t('concept.scan')}</p>}
      {result?.failed && <p role="alert">{t('concept.failed')}</p>}
      {blocks.map((block,i) => {
        const key = block.kind + block.start + '-' + i;
        if (block.kind === 'original') return <PdfPassageSource key={key} bridge={bridge} doc={doc} unit={block.unit} count={block.unit.text.length} pending={disabled}>
          <SourceExcerpt doc={doc} start={block.start} text={block.unit.text} className="study-source" />
        </PdfPassageSource>;
        if (block.kind === 'figure') return <InlineFigure key={key} bridge={bridge} id={doc.id} figure={block.figure} />;
        if (block.kind === 'table') {
          const duplicate = blocks.slice(0, i).some(b => b.kind === 'text' && b.text.startsWith(block.title + '\n'));
          const title = duplicate ? '' : block.title;
          return <PdfStudyTable key={key} table={{ rows: block.rows, title }} starts={block.starts} start={block.start} practice />;
        }
        const lines = block.text.split('\n');
        return <div className="concept-paragraph" key={key} data-plain-start={block.start}>
          {lines.length > 1 ? <><strong>{lines.slice(0,-1).join('\n')}</strong>{'\n'}{lines.at(-1)}</> : block.text}
        </div>;
      })}
    </article>
    {active && <div className="concept-tools">
      <label>{t('concept.scope')}<select value={choices.has(selected) ? selected : choices.keys().next().value} onChange={e => setSelected(e.target.value)}>
        {[...choices].map(([id,value]) => <option key={id} value={id}>{value.label}</option>)}
      </select></label>
      {active.figure && <p className="small-copy">{t('concept.privacy')}</p>}
      <div className="study-actions">
        <button className="text-button" disabled={disabled || questions.selectingDisabled} onClick={() => ask(active)}>{t('concept.ask')}</button>
        {bridge.savePdfCard && <button className="secondary-button" disabled={disabled} onClick={() => setEditor(active)}>{t('concept.card')}</button>}
      </div>
      <p className="small-copy">{t('concept.help')}</p>
    </div>}
    {editor && <CardEditor focus={editor} close={() => { setEditor(undefined); setCaptured(false); }} save={async input => onSaved(await bridge.savePdfCard!(input))} />}
    {originals.map(unit => <PdfOriginal collapsed key={unit.id} bridge={bridge} doc={doc} unit={unit} pending={disabled} requestedPage={null} />)}
  </>;
}
