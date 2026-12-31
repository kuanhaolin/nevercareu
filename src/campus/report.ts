/**
 * Where reports about a rental and suggestions for the site go: a Google form of the site's owner, filled in from our own dialog.
 * `id` is the long part of the form's address; the others are the numbers of its questions (entry.<number>).
 */
export const FORM = {
  id: '1FAIpQLSejcxpMW9lD9BivtZFlzpB08JgZqce_L4YUQUPCeROUWNCeww',
  place: '2049395086', kind: '14958961', room: '1029078297', rent: '2097686114', note: '1677742595',
};

/** The kind of what comes in from the menu; it is also the name of that dialog. */
export const SUGGESTION = '建議/問題';

export interface Report { place: string; kind: string; room: string; per: string; rent: string; note: string }

/** Digits of an amount, however it was typed: 5,500 元 is 5500. */
export const amount = (s: string) => s.normalize('NFKC').replace(/[,\s$元]/g, '');

/** Rents that can be true, and an example of each; a monthly rent given as half a year or a year is refused. */
export const RENT: Record<string, { from: number; to: number; like: number }> = {
  每月: { from: 1000, to: 60000, like: 5500 }, 半年: { from: 10000, to: 360000, like: 33000 }, 每年: { from: 20000, to: 720000, like: 66000 },
};

/** What is still missing, in words for the visitor; empty when the report can go. */
export function missing(r: Report): string {
  if (r.kind === SUGGESTION) return r.note ? '' : '請寫下建議或問題';
  if (!r.place) return '請填地址';
  if (r.kind === '租金') {
    if (!r.rent) return '請填租金';
    const { from, to, like } = RENT[r.per];
    return /^\d+$/.test(r.rent) && +r.rent >= from && +r.rent <= to ? '' : `租金請填${r.per}多少元，例如 ${like}`;
  }
  return r.note ? '' : '請寫一下要改什麼';
}

/** Only the questions that belong to the chosen kind are sent. */
export function body(r: Report, form = FORM): URLSearchParams {
  const q = new URLSearchParams(), put = (id: string, v: string) => { if (v) q.set(`entry.${id}`, v); };
  put(form.place, r.place); put(form.kind, r.kind); put(form.note, r.note);
  if (r.kind === '租金') { put(form.room, r.room); put(form.rent, `${r.per} ${r.rent} 元`); }
  return q;
}

/** Hints for the note, by kind of report. */
const HINT: Record<string, string> = { 租金: '水電、網路頻寬、住起來的心得', 資料有錯: '例如租金有調整、已無出租', 我是房東: '想修改或下架的內容', [SUGGESTION]: '想要什麼功能、哪裡不好用' };

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
let place = '', suggesting = false, wired = false, refresh = () => {};

function wire() {
  wired = true;
  const box = $<HTMLDialogElement>('report'), form = box.querySelector('form')!, done = $('report-done'), error = $('report-error'), send = $<HTMLButtonElement>('report-send');
  const value = (n: string) => String(new FormData(form).get(n) ?? '').trim();
  const kindOf = () => suggesting ? SUGGESTION : value('kind');
  refresh = () => {
    const kind = kindOf();
    for (const e of form.querySelectorAll<HTMLElement>('[data-for]')) e.hidden = !e.dataset.for!.split(' ').includes(kind);
    const note = form.querySelector('textarea')!;
    note.placeholder = HINT[kind];
    note.required = kind !== '租金';
    $<HTMLInputElement>('report-rent').placeholder = String(RENT[value('per')].like);
    error.textContent = '';
  };
  form.addEventListener('change', (e) => { if (['kind', 'per'].includes((e.target as HTMLInputElement).name)) refresh(); });
  form.addEventListener('input', () => { error.textContent = ''; });
  // Typing here must not walk the map or jump to the search box.
  box.addEventListener('keydown', (e) => e.stopPropagation());
  box.addEventListener('click', (e) => { if (e.target === box || (e.target as HTMLElement).closest('[data-close]')) box.close(); });
  form.onsubmit = async (e) => {
    e.preventDefault();
    const r: Report = { place: place || value('where'), kind: kindOf(), room: value('room'), per: value('per'), rent: amount(value('rent')), note: value('note') };
    error.textContent = missing(r);
    if (error.textContent || send.disabled) return;
    send.disabled = true;
    try {
      // The answer of Google cannot be read from here; without a network the call itself fails.
      if (!value('website')) await fetch(`https://docs.google.com/forms/d/e/${FORM.id}/formResponse`, { method: 'POST', mode: 'no-cors', body: body(r) });
      form.hidden = true;
      done.hidden = false;
      done.querySelector('button')!.focus();
    } catch {
      error.textContent = '沒有送出去，請確認網路後再試一次';
    } finally {
      send.disabled = false;
    }
  };
}

/** Opens the dialog for one house: `about` is what the visitor sees, `sent` what the owner gets. Without a house it asks for the address. */
export function openReport(about = '', sent = '') { open(false, about, sent); }

/** The same dialog with nothing but a box to write in, for the menu. */
export function openSuggestion() { open(true); }

function open(suggest: boolean, about = '', sent = '') {
  if (!wired) wire();
  const box = $<HTMLDialogElement>('report'), form = box.querySelector('form')!;
  if (suggest !== suggesting || sent !== place || form.hidden) form.reset();
  suggesting = suggest;
  place = sent;
  $('report-title').textContent = suggest ? SUGGESTION : '回報';
  $('report-note').textContent = suggest ? SUGGESTION : '補充';
  form.querySelector('textarea')!.rows = suggest ? 5 : 2;
  $('report-place').textContent = about;
  $('report-where').hidden = suggest || !!sent;
  form.hidden = false;
  $('report-done').hidden = true;
  refresh();
  box.showModal();
}
export const closeReport = () => $<HTMLDialogElement>('report').close();
