import type { ReadingConcept } from '../learning/pdf-concepts.js';
import { useState } from 'react';
import { tableCells } from '../learning/pdf-study.js';
import { useLanguage } from './LanguageContext.js';

type Table = NonNullable<ReturnType<typeof tableCells>>;

export function PdfStudyTable({ table, start = 0, practice = false, starts }: {
  table: Table; starts?: number[]; start?: number; practice?: boolean;
}) {
  const { t } = useLanguage();
  const [column, setColumn] = useState(1);
  const [hidden, setHidden] = useState(false);
  const [visible, setVisible] = useState<number[]>([]);
  const { title, rows } = table;
  const labels = rows[0]!;
  // Both a tab and a row separator occupy one UTF-16 position, including after a blank cell.
  let offset = start + (title ? title.length + 1 : 0);
  const lines = rows.map((row, i) => <tr key={i}>{row.map((text, j) => {
    if (j === 0 && starts) offset = starts[i]!;
    const from = offset;
    offset += text.length + 1;
    const Cell = i && j ? 'td' : 'th';
    const masked = i > 0 && j === column && hidden && text && !visible.includes(i);
    return <Cell key={j} scope={!i ? 'col' : !j ? 'row' : undefined}>
      {masked ? <button className="secondary-button" onClick={() => setVisible(ids => [...ids, i])}>{t('pdf.reveal')}</button>
        : <span data-plain-start={from}>{text}</span>}
    </Cell>;
  })}</tr>);
  return <div className="pdf-study-table">
    <div className="pdf-table-heading">
    {title && <strong data-plain-start={start}>{title}</strong>}
    {practice && <div className="pdf-practice">
      <select aria-label={t('pdf.chooseColumn')} value={column} onChange={e => { setColumn(Number(e.target.value)); setVisible([]); }}>
        {labels.map((label, j) => <option key={j} value={j}>{label || j + 1}</option>)}
      </select>
      <button type="button" className="text-button" onClick={() => { setHidden(!hidden); setVisible([]); }}>
        {t(hidden ? 'pdf.showAll' : 'pdf.hideColumn')}
      </button>
    </div>}
    </div>
    <div className="pdf-table-scroll" tabIndex={0}>
      <table aria-label={title || undefined} className={labels.length > 4 ? 'wide' : ''}>
        <thead>{lines[0]}</thead>
        <tbody>{lines.slice(1)}</tbody>
      </table>
    </div>
  </div>;
}

export function NoteExcerpt({ text, page, pdf = !!page }: { text: string; page?: number; pdf?: boolean }) {
  if (!pdf || !text.includes('\t')) return <p className="preserve-text" lang="">{text}</p>;
  const blocks: (string | Table)[] = [];
  for (const part of text.split(/\n\n/)) {
    if (!part) continue;
    const table = tableCells(part);
    const prev = blocks.at(-1);
    if (table && prev && typeof prev !== 'string' && prev.title === table.title &&
        prev.rows[0]!.join('\t') === table.rows[0]!.join('\t')) {
      prev.rows.push(...table.rows.slice(1));
    } else blocks.push(table ?? part);
  }
  return <>{blocks.map((block, i) => typeof block === 'string'
    ? <p key={i} className="preserve-text" lang="">{block}</p>
    : <PdfStudyTable key={i} table={block} />)}</>;
}

export function PdfContents({ groups, selected, disabled, jump }: {
  groups: ReadingConcept[]; selected: ReadingConcept; disabled: boolean; jump: (id: string) => void;
}) {
  const { t } = useLanguage();
  const options = groups.map(({ firstPage, lastPage, title, units, number }) => {
    const page = t('pdf.page', { page: firstPage }) + (firstPage === lastPage ? '' : ' – ' + t('pdf.page', { page: lastPage }));
    return <option value={units[0]!.id} key={units[0]!.id}>{number ?? t('concept.reference')} · {page} · {title}</option>;
  });
  const first = groups.find(g => !g.reference);
  return <><select className="pdf-contents"  aria-label={t('pdf.contents')} disabled={disabled} value={selected.units[0]!.id}
    onChange={event => jump(event.target.value)}>{options}</select>
    {selected.reference && first && <button className="text-button" disabled={disabled} onClick={() => jump(first.units[0]!.id)}>{t('concept.read')}</button>}
    {groups.at(-1)!.lastPage > 40 && <input className="concept-page" type="number" min={1} max={groups.at(-1)!.lastPage}
      aria-label={t('concept.page')} placeholder={t('concept.page')} disabled={disabled} onKeyDown={event => {
        if (event.key !== 'Enter') return;
        const n = event.currentTarget.valueAsNumber;
        const target = groups.find(g => g.firstPage <= n && g.lastPage >= n);
        if (target) { jump(target.units[0]!.id); event.currentTarget.value = ''; }
      }} />}</>;
}
