import { useEffect, useState } from 'react';
import type { StudyDocument, SwallowBridge, WebBlock } from '../shared/types.js';
import { useLanguage } from './LanguageContext.js';
import { isRichTextBlock, RichSource } from './RichSource.js';
import { PdfStudyTable } from './PdfStudyText.js';
import { tableCells } from '../learning/pdf-study.js';
import { InlineFigure, usePdfFigures } from './PdfFigure.js';
import { useSourceQuestions } from './SourceQuestions.js';

export function SourceExcerpt({ doc, start, text, className, bridge }: {
  bridge?: SwallowBridge;
  doc: Pick<StudyDocument, 'id' | 'source' | 'webBlocks' | 'pdf'>; start: number; text: string; className: string;
}) {
  const { t } = useLanguage();
  const questions = useSourceQuestions();
  const [hasSelection, setHasSelection] = useState(false);
  useEffect(() => { setHasSelection(false); }, [doc.id, start, text]);
  const end = start + text.length;
  const blocks = doc.webBlocks?.filter(block => block.start < end && block.end > start);
  const wrap = (content: React.ReactNode) => <><div className={className} lang="" tabIndex={0}
    onMouseUp={event => setHasSelection(questions.capture(event.currentTarget, start, end))}
    onKeyUp={event => { if (event.key === 'Shift' || event.shiftKey) setHasSelection(questions.capture(event.currentTarget, start, end)); }}
    onContextMenu={event => { if (questions.capture(event.currentTarget, start, end, true)) event.preventDefault(); }}>
    {hasSelection && questions.available && <div className="source-selection-action"><button className="primary-button" onPointerDown={event => event.preventDefault()} onClick={questions.select}>{t('ux.askSelection')}</button></div>}
    {content}
  </div>{questions.selectRange && <div className="source-excerpt-actions"><button type="button" className="text-button" disabled={questions.selectingDisabled || !text.trim()} onClick={() => questions.selectRange?.(start, end)}>{t('ux.askPassage')}</button></div>}</>;
  const segment = doc.pdf?.pages.find(p => start >= p.start && end <= p.end)?.segments?.find(s => s.end === end);
  const layout = usePdfFigures(bridge, segment ? doc.id : undefined);
  if (segment) {
    const table = segment.table && tableCells(text);
    if (table) return wrap(<PdfStudyTable key={doc.id + ':' + start} table={table} start={start} practice />);
    const title = segment.section && text.startsWith(segment.section + '\n') ? segment.section : '';
    const figures = layout?.figures.filter(f => f.offset >= start && f.offset < end) ?? [];
    let cursor = start + (title ? title.length + 1 : 0);
    function body(to: number) {
      const from = cursor;
      cursor = to;
      return <span data-plain-start={from}>{doc.source.slice(from, to).trimEnd()}</span>;
    }
    return wrap(<div className="pdf-prose">{title && <strong data-plain-start={start}>{title}</strong>}
      {bridge && figures.map((figure, i) => <div key={i}>
        {body(figure.offset)}
        <InlineFigure bridge={bridge} id={doc.id} figure={figure} />
      </div>)}
      {body(end)}
    </div>);
  }
  if (!blocks?.length) return wrap(<div className="source-plain" data-plain-start={start}>{text}</div>);
  let offset = start;
  return wrap(<>
    {blocks.map(block => {
      const beforeStart = offset;
      const before = doc.source.slice(offset, Math.max(offset, block.start));
      offset = Math.min(end, block.end);
      const partialText = block.kind === 'rich' && isRichTextBlock(block) && (block.start < start || block.end > end);
      return <div className="web-source-block" key={block.start} data-source-start={Math.min(beforeStart, block.start)} data-source-end={block.end}>
        {before.trim() && <div className="source-plain" data-plain-start={beforeStart}>{before.trimEnd()}</div>}
        {partialText ? <div className="source-plain" data-plain-start={Math.max(start, block.start)}>{doc.source.slice(Math.max(start, block.start), Math.min(end, block.end))}</div>
          : block.kind === 'rich' ? <RichSource key={doc.id + ':' + block.start} block={block} />
          : block.kind === 'image' ? <WebImage key={doc.id + ':' + block.start} block={block} unavailable={t('document.webImageUnavailable')} /> : <div className="web-source-table"><table>
          {block.caption && <caption>{block.caption}</caption>}
          <tbody>{block.rows.map((row, index) => <tr key={index}>{row.map((cell, column) => {
            const Cell = cell.header ? 'th' : 'td';
            return <Cell key={column} rowSpan={cell.rowSpan} colSpan={cell.colSpan}>{cell.text}</Cell>;
          })}</tr>)}</tbody>
        </table></div>}
      </div>;
    })}
    <span className="source-plain" data-plain-start={offset + doc.source.slice(offset, end).length - doc.source.slice(offset, end).trimStart().length}>{doc.source.slice(offset, end).trimStart()}</span>
  </>);
}

function WebImage({ block, unavailable }: { block: Extract<WebBlock, { kind: 'image' }>; unavailable: string }) {
  const [failed, setFailed] = useState(false);
  return <figure className="web-source-image">
    {block.dataUrl && !failed ? <img src={block.dataUrl} alt={block.alt} loading="lazy" onError={() => setFailed(true)} />
      : <figcaption>{unavailable}{block.alt && ` · ${block.alt}`}</figcaption>}
  </figure>;
}
