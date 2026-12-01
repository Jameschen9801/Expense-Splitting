import { recordDescription } from '../lib/ui';
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Inbox, ChevronRight } from 'lucide-react';
import type { BankDraft, Expense, Group, SharedDraft } from '../types';
import { possibleSharedMatches } from '../lib/sharedExpenses';
import { bankDraftExpense, bankDraftOwner, pendingDescription } from '../lib/bankInbox';
import { Drafts, type ExpenseForm, type RecordDraft } from '../lib/drafts';
import { fingerprint } from '../lib/audit';
import { currentDeviceUid, subscribeToBankGemini, subscribeToLinePayIndex } from '../lib/firebase';
import { linePaySuggestions, type LinePayIndex } from '../lib/linePay';
import { sync } from '../lib/sync';
import { storage, utils } from '../lib/utils';
import { Modal } from './Modal';
import { RecordEditor } from './RecordEditor';
import { SharedRouteFlow } from './SharedRouteFlow';
import { completeReview, nextReviewId, reviewProgress, startReviewSession, type ReviewSession } from '../lib/pendingReview';
import { bankNoticeMerchant, savedBankSuggestion, suggestionMerchant, type BankGeminiSuggestion } from '../lib/merchantSuggestions';
import { categories } from '../lib/categories';

export function BankInboxCard({ drafts, sharedDrafts = [], onOpen, compact = false, updating = false }: { drafts: BankDraft[]; sharedDrafts?: SharedDraft[]; onOpen: () => void; compact?: boolean; updating?: boolean }) {
  const latest = [...drafts, ...sharedDrafts].sort((a,b) => b.createdAt - a.createdAt)[0];
  const count = drafts.length + sharedDrafts.length;
  if (compact) return <button type="button" className="pending-inbox-compact" onClick={onOpen} aria-label={count ? `繼續確認 ${count} 筆記帳` : '查看待確認記帳'}><Inbox size={20} aria-hidden="true"/><span><strong>待確認記帳{count > 0 && <b>{count}</b>}</strong><small>{updating ? '待確認資料尚待更新' : count ? '銀行通知與共用分攤，確認後才入帳' : '目前已全部處理完成'}</small></span><ChevronRight size={17} aria-hidden="true"/></button>;
  return <section className="bank-inbox-card">
    <div className="bank-inbox-label"><Inbox size={19} aria-hidden="true" /><span>待確認記帳</span></div>
    <div className="bank-inbox-count"><strong>{count}</strong><span>筆等你確認</span></div>
    <p>{latest ? 'bank' in latest ? `${drafts.length} 筆銀行通知 · ${sharedDrafts.length} 筆共用分攤` : `來自 ${latest.sharedSource.groupName} · 共用分攤` : '銀行通知與共用分攤會先放在這裡'}</p>
    <div className="bank-inbox-footer"><span>確認後才計入帳本與統計</span><button type="button" className="btn btn-primary btn-sm" onClick={onOpen}>{count ? '繼續確認' : '查看待確認'}<ChevronRight size={16} aria-hidden="true" /></button></div>
  </section>;
}

export function BankInbox({ group, myName, onClose, onSaved, navigation }: { group: Group; myName: string; onClose: () => void; onSaved: (message: string, date?: string, continued?:boolean) => void; navigation?: ReactNode }) {
  const drafts = [...(group.bankInbox || [])].sort((a,b) => a.createdAt - b.createdAt);
  const owner = group.security?.ownerUid;
  const [linePay, setLinePay] = useState<{ uid: string; index: LinePayIndex | null } | null>(null);
  const [gemini, setGemini] = useState<{ uid: string; book: string; rows: Record<string, BankGeminiSuggestion> } | null>(null);
  const rows = gemini?.uid === owner && gemini?.book === group.code ? gemini.rows : {};
  const shopNames = linePaySuggestions(linePay?.uid === owner ? linePay?.index || null : null, group.code, drafts);
  const merchantFor = (draft: BankDraft) => suggestionMerchant(shopNames[draft.id]) || bankNoticeMerchant(draft.desc);
  useEffect(() => {
    if (!owner) return;
    let stopped = false;
    let unsubscribe: (() => void) | undefined;
    void subscribeToLinePayIndex(owner, index => { if (!stopped) setLinePay({ uid: owner, index }); })
      .then(stop => { if (stopped) stop(); else unsubscribe = stop; }).catch(() => {});
    return () => { stopped = true; unsubscribe?.(); };
  }, [owner]);
  useEffect(() => {
    if (!owner) return;
    let stopped = false;
    let unsubscribe: (() => void) | undefined;
    void subscribeToBankGemini(owner, group.code, rows => { if (!stopped) setGemini({ uid: owner, book: group.code, rows }); })
      .then(stop => { if (stopped) stop(); else unsubscribe = stop; }).catch(() => {});
    return () => { stopped = true; unsubscribe?.(); };
  }, [owner, group.code]);
  const [editing, setEditing] = useState<{ draft: BankDraft; initial: RecordDraft } | null>(null);
  const merchant = editing ? merchantFor(editing.draft) : '';
  const backgroundSuggestion = editing && rows[editing.draft.id]?.merchant === merchant ? rows[editing.draft.id] : undefined;
  const [routing,setRouting]=useState<{draft:BankDraft;form:ExpenseForm}|null>(null);
  const [review, setReview] = useState<ReviewSession|null>(null);
  const [ignoring, setIgnoring] = useState<BankDraft | null>(null);
  const [linking, setLinking] = useState<{ draft: BankDraft; expense: Expense } | null>(null);
  const [separateExpense, setSeparateExpense] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  useEffect(() => {
    if (saving) return;
    if (editing && !drafts.some(item => item.id === editing.draft.id)) { setEditing(null); setError('這則通知已在另一個畫面處理'); }
    if (ignoring && !drafts.some(item => item.id === ignoring.id)) setIgnoring(null);
    if (routing && !drafts.some(item=>item.id===routing.draft.id)) {setRouting(null);setError('這則通知已處理，請核對最新記錄');}
  }, [group.bankInbox, editing, ignoring, routing, saving]);
  const [overrides, setOverrides] = useState<Record<string, ExpenseForm['category']>>({});
  const [onlyOnce, setOnlyOnce] = useState<Record<string, boolean>>({});
  const preferenceKey = (shop: string) => JSON.stringify(['merchant-category-v1', group.code, owner, shop.toLocaleLowerCase()]);
  const remembered = (shop: string) => {
    try { return shop ? categories.find(c => c.id === localStorage.getItem(preferenceKey(shop)))?.id : undefined; }
    catch { return undefined; }
  };
  const initialFor = (draft: BankDraft) => {
    const cached = new Drafts(localStorage).read(group.code, bankDraftOwner(myName, draft.id));
    const suggested = savedBankSuggestion(rows[draft.id], merchantFor(draft));
    const initial: RecordDraft = cached?.expenseId === draft.id ? cached : { recordType: 'expense', expenseId: draft.id,
      expense: { amount: String(draft.amount), desc: suggested?.desc || shopNames[draft.id]?.slice(0,30) || (pendingDescription(draft.desc) ? '' : draft.desc), category: suggested?.category ?? undefined, date: draft.date, payer: myName, participants: [myName], splitMode: 'equal', customShares: {} },
      transfer: { amount: '', from: myName, to: '', date: draft.date, note: '' } };
    const category = overrides[draft.id] || (cached?.expenseId === draft.id ? cached.expense.category : undefined) || remembered(merchantFor(draft)) || initial.expense.category;
    return { ...initial, expense: { ...initial.expense, category } };
  };
  const open = (draft: BankDraft, session = startReviewSession(drafts.map(item => item.id), draft.id)) => {
    setReview(session);
    const initial = initialFor(draft);
    setError(''); setSeparateExpense(false); setEditing({ draft, initial });
  };
  const confirm = async (form: ExpenseForm, keepOpen=false, reviewed=editing?.draft) => {
    if (!reviewed || lock.current) return false;
    lock.current = true; setSaving(true); setError('');
    try {
      const live = sync.merge(storage.getGroup(group.code) || group);
      const draft = live.bankInbox?.find(item => item.id === reviewed.id);
      if (!draft || fingerprint(draft) !== fingerprint(reviewed)) throw new Error('這則通知已處理，請返回待確認清單');
      if (!(editing && separateExpense) && possibleSharedMatches(draft, live.expenses).length) throw new Error('請先核對可能相同的分帳；若是另一筆消費，請勾選下方選項');
      const expense = bankDraftExpense(draft, form);
      const merchant = merchantFor(reviewed);
      if (merchant) expense.merchant = merchant;
      sync.enqueue(group.code, { type: 'bankDraft.confirm', id: draft.id, expense, meta: { id: crypto.randomUUID(), actor: myName, actorUid: currentDeviceUid(), at: Date.now(), expected: fingerprint(reviewed) } });
      let notice = '已存到手機';
      if (merchant && form.category && !onlyOnce[draft.id]) {
        try { localStorage.setItem(preferenceKey(merchant), form.category); }
        catch { notice += '，此裝置無法記住店家分類'; }
      }
      try { new Drafts(localStorage).clear(group.code, bankDraftOwner(myName, draft.id)); } catch { notice += '；本機草稿未能清除'; }
      const done=completeReview(review || startReviewSession(drafts.map(item=>item.id),draft.id),draft.id);
      const fresh=sync.merge(storage.getGroup(group.code) || group);
      const nextId=keepOpen?nextReviewId(done,(fresh.bankInbox || []).map(item=>item.id)):undefined;
      const next=fresh.bankInbox?.find(item=>item.id===nextId);
      if(next)open(next,done);else{setEditing(null);setReview(null);}
      onSaved(notice, editing ? expense.date : undefined, !!next); return true;
    } catch (cause) { setError(cause instanceof Error ? cause.message : '確認未完成，資料仍保留'); return false; }
    finally { lock.current = false; setSaving(false); }
  };
  const link = () => {
    if (!linking || lock.current) return;
    lock.current = true; setSaving(true); setError('');
    try {
      const live = sync.merge(storage.getGroup(group.code) || group);
      const draft = live.bankInbox?.find(item => item.id === linking.draft.id);
      if (!draft || !possibleSharedMatches(draft, live.expenses).some(item => item.id === linking.expense.id)) throw new Error('通知或分帳已變更，請返回重新核對');
      sync.enqueue(group.code, { type: 'bankDraft.link', id: draft.id, expenseId: linking.expense.id,
        meta: { id: crypto.randomUUID(), actor: myName, actorUid: currentDeviceUid(), at: Date.now(), expected: fingerprint(linking.draft) } });
      try { new Drafts(localStorage).clear(group.code, bankDraftOwner(myName, draft.id)); } catch { /* Receipt identity remains durable in the outbox. */ }
      setLinking(null); onSaved('已連結分帳，保留你的分攤金額，未重複入帳');
    } catch (cause) { setError(cause instanceof Error ? cause.message : '連結未完成，通知仍保留'); }
    finally { lock.current = false; setSaving(false); }
  };
  const ignore = () => {
    if (!ignoring || lock.current) return;
    try {
      sync.enqueue(group.code, { type: 'bankDraft.remove', id: ignoring.id, meta: { id: crypto.randomUUID(), actor: myName, actorUid: currentDeviceUid(), at: Date.now(), expected: fingerprint(ignoring) } });
      try { new Drafts(localStorage).clear(group.code, bankDraftOwner(myName, ignoring.id)); } catch { /* The ignored receipt will not be imported again. */ }
      setIgnoring(null); onSaved('已忽略這則通知，未加入帳本');
    } catch (cause) { setError(cause instanceof Error ? cause.message : '忽略未完成，原資料保留'); }
  };
  if(routing)return <SharedRouteFlow group={group} record={routing.draft} source="bank" initialForm={routing.form} onClose={()=>setRouting(null)} onSaved={message=>{
    const id=routing.draft.id;
    try{new Drafts(localStorage).clear(group.code,bankDraftOwner(myName,id));}catch{/* The outbox owns the receipt now. */}
    const done=completeReview(review||startReviewSession(drafts.map(item=>item.id),id),id);
    const fresh=sync.merge(storage.getGroup(group.code)||group);
    const nextId=nextReviewId(done,(fresh.bankInbox||[]).map(item=>item.id));
    const next=fresh.bankInbox?.find(item=>item.id===nextId);
    setRouting(null);if(next)open(next,done);else{setEditing(null);setReview(null);}
    onSaved(message,undefined,!!next);
  }}/>;
  const memoryControl = (draft: BankDraft) => merchantFor(draft) && <label className="flex items-center gap-2 text-sm py-2"><input type="checkbox" checked={!onlyOnce[draft.id]} onChange={e => setOnlyOnce({...onlyOnce, [draft.id]: !e.target.checked})}/>記住這家店的分類</label>;
  if (editing) return <Fragment key={editing.draft.id}><RecordEditor reviewProgress={reviewProgress(review,drafts.map(item=>item.id))} group={group} myName={myName} initial={editing.initial} bankReview linePayMerchant={shopNames[editing.draft.id]?.slice(0,30)} suggestionMerchant={merchant || undefined} backgroundSuggestion={backgroundSuggestion} draftOwner={bankDraftOwner(myName, editing.draft.id)} isSaving={saving} error={error} clearError={() => setError('')} onClose={() => { if (!saving) { setEditing(null); setError(''); } }} onExpense={confirm} onTransfer={async () => false} onRouteShared={form=>{setEditing({...editing,initial:{...editing.initial,expense:form}});setRouting({draft:editing.draft,form});}}
    notice={<>{memoryControl(editing.draft)}{possibleSharedMatches(editing.draft, group.expenses).length > 0 && <div className="shared-match-notice"><strong>有可能相同的分帳</strong><p>同日、同刷卡全額的分帳已同步，請先返回核對，避免重複入帳。</p><button type="button" className="btn btn-sm" onClick={() => { const detail = { failed: false }; window.dispatchEvent(new CustomEvent('warikan:flush-draft', { detail })); if (!detail.failed) { setEditing(null); setError(''); } }}>返回核對分帳</button><label><input type="checkbox" checked={separateExpense} onChange={event => setSeparateExpense(event.target.checked)} />這是另一筆消費，仍要新增</label></div>}</>} /></Fragment>;
  if (linking) return <Modal title="連結這筆分帳？" onClose={() => setLinking(null)}><div className="shared-match-notice"><strong>{recordDescription(linking.expense)}</strong><p>{linking.expense.sharedSource?.groupName} · {linking.expense.date}</p><p>銀行刷卡全額 NT$ {utils.fmt(linking.draft.amount)}</p><p>你的實際分攤 NT$ {utils.fmt(linking.expense.amount)}</p></div><p className="text-sm leading-relaxed">確認是同一筆消費後，通知會移出待確認，個人帳本只保留你的分攤金額。</p>{error && <p className="form-error mt-3">{error}</p>}<div className="flex flex-col gap-2 mt-5"><button type="button" className="btn btn-primary" disabled={saving} onClick={link}>確認是同一筆，連結分帳</button><button type="button" className="btn" onClick={() => setLinking(null)}>返回核對</button></div></Modal>;
  if (ignoring) return <Modal title="忽略這則通知？" onClose={() => setIgnoring(null)}><p className="text-sm leading-relaxed">{ignoring.bank} · NT$ {utils.fmt(ignoring.amount)} · {ignoring.date}</p><p className="text-sm text-ink-2 leading-relaxed mt-3">這則通知會移出待確認，同一通知重送也不會再次新增。不影響已確認的帳目。</p>{error && <p className="form-error mt-3">{error}</p>}<div className="flex gap-2 mt-5"><button type="button" className="btn flex-1" onClick={() => setIgnoring(null)}>保留通知</button><button type="button" className="btn btn-danger flex-1" onClick={ignore}>確認忽略</button></div></Modal>;
  return <Modal title="手機通知待確認" onClose={onClose}>
    {navigation}
    <div className="bank-inbox-intro"><strong>{drafts.length}</strong><div><h3>筆等你補資料</h3><p>{group.name} · 尚未計入支出與統計</p></div></div>
    {error && <p role="status" className="form-error mb-4">{error}</p>}
    {drafts.length > 0 && <button type="button" className="btn btn-primary w-full mb-4" onClick={() => open(drafts[0])}>繼續確認最早一筆</button>}
    <div className="space-y-3">{drafts.map(draft => {
      const form = initialFor(draft).expense;
      const shop = merchantFor(draft);
      const hasMatch = possibleSharedMatches(draft, group.expenses).length > 0;
      return <article key={draft.id} className="bank-inbox-item">
        <button type="button" className="bank-inbox-item-main" onClick={() => open(draft)}><div><strong>{shop || draft.bank}</strong><p>{form.date} · {draft.bank} 末 {draft.last4}</p>{form.desc && <p>{form.desc}</p>}</div><span className="money">NT$ {utils.fmt(Number(form.amount))}</span><ChevronRight size={17}/></button>
        <div className="px-3 py-2"><label className="flex items-center gap-2 text-sm">分類<select className="btn btn-sm" value={form.category || ''} onChange={e => setOverrides({...overrides, [draft.id]: e.target.value as ExpenseForm['category']})}><option disabled value="">請選擇分類</option>{categories.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
        {form.category && !overrides[draft.id] && <small>{remembered(shop) === form.category ? '依上次選擇' : savedBankSuggestion(rows[draft.id],shop)?.category === form.category ? 'Gemini 建議' : ''}</small>}
        {memoryControl(draft)}
        <div className="flex flex-wrap gap-2 mt-2"><button className="btn btn-primary btn-sm" disabled={saving || !form.category || hasMatch} onClick={() => void confirm(form,false,draft)}>確認入帳</button><button className="btn btn-sm" onClick={() => setRouting({draft,form})}>記到共用帳本</button></div></div>
      {possibleSharedMatches(draft, group.expenses).map(expense => <div className="shared-match-notice" key={expense.id}><strong>可能已記在分帳</strong><p>{recordDescription(expense)} · {expense.sharedSource?.groupName}<br />你的分攤 NT$ {utils.fmt(expense.amount)}</p><button type="button" className="btn btn-sm" onClick={() => { setError(''); setLinking({ draft, expense }); }}>核對並連結</button></div>)}
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setError(''); setIgnoring(draft); }}>忽略</button></article>;
    })}</div>
    {!drafts.length && <div className="empty-state"><Check size={30} aria-hidden="true" /><h3>全部處理好了</h3><p>之後收到的新銀行通知會先保存在這裡。</p></div>}
  </Modal>;
}
