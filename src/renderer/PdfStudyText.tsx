import { unitPage } from '../learning/pdf.js';
import type { StudyDocument } from '../shared/types.js';
import { useMemo, useState } from 'react';
import { tableCells } from '../learning/pdf-study.js';
import { useLanguage } from './LanguageContext.js';

type Table = NonNullable<ReturnType<typeof tableCells>>;

export function PdfStudyTable({ table, start = 0, practice = false }: {
  table: Table; start?: number; practice?: boolean;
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

export function NoteExcerpt({ text, page }: { text: string; page?: number }) {
  const table = page && tableCells(text);
  return table ? <PdfStudyTable table={table} /> : <p className="preserve-text" lang="">{text}</p>;
}

export function PdfContents({ doc, selected, disabled, jump }: {
  doc: StudyDocument; selected: string; disabled: boolean; jump: (id: string) => void;
}) {
  const { t } = useLanguage();
  const options = useMemo(() => doc.units.map((unit, index) => {
    const page = unitPage(doc, unit);
    const table = page?.segments && tableCells(unit.text);
    const first = table?.rows[1]?.[0];
    const last = table?.rows.at(-1)?.[0];
    const detail = first ? [first, last !== first && last].filter(Boolean).join(' – ')
      : unit.text.replace(/^# PDF \d+쪽\s*/, '').replace(/\s+/g, ' ').trim().slice(0, 32);
    const section = page?.segments && !detail.startsWith(unit.section) && unit.section;
    return <option value={unit.id} key={unit.id}>
      {[index + 1, page && t('pdf.page', { page: page.page }), section, detail].filter(Boolean).join(' · ')}
    </option>;
  }), [doc, t]);
  return <select className="pdf-contents" aria-label={t('pdf.contents')} disabled={disabled} value={selected}
    onChange={event => jump(event.target.value)}>{options}</select>;
}
