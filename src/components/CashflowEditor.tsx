import { useEffect, useMemo, useRef, useState } from 'react';
import type { Group, Income, Saving } from '../types';
import { DraftWriter } from '../lib/drafts';
import { cashflowDraftKey, cashflowValue, type CashflowForm, type CashflowKind } from '../lib/personalFinance';
import { expandSchedule } from '../lib/recurring';
import { utils } from '../lib/utils';
import { Modal } from './Modal';
import { TagPicker, suggestLedgerTags } from './TagPicker';

export function EntryKindTabs({kind,onKind}:{kind:'expense'|CashflowKind;onKind:(kind:'expense'|CashflowKind)=>void}) {
  return <div className="entry-kind-tabs" role="group" aria-label="記帳類型">{([{id:'expense',label:'支出'},{id:'income',label:'收入'},{id:'saving',label:'儲蓄'}] as const).map(option=><button type="button" key={option.id} aria-pressed={kind===option.id} onClick={()=>onKind(option.id)}>{option.label}</button>)}</div>;
}
export function CashflowEditor({code,group,myName,kind,record,busy,error,onClose,onSave,onKind,clearError,entryDate=utils.todayStr()}:{
  code:string;group?:Group;myName:string;kind:CashflowKind;record?:Income|Saving;busy:boolean;error:string;
  onClose:()=>void;onSave:(form:CashflowForm, repeatMonths?: number)=>Promise<boolean>;onKind:(kind:'expense'|CashflowKind)=>void;
  clearError:()=>void;
  entryDate?:string;
}) {
  const key=cashflowDraftKey(code,myName,kind);
  const [form,setForm]=useState<CashflowForm>(()=>{
    const initial:CashflowForm={kind,id:record?.id,desc:record?.desc||'',amount:record?String(record.amount):'',date:record?.date||entryDate,direction:record&&'direction' in record?record.direction||'out':'out',tags:record?.tags||[],notes:record?.notes||''};
    try{const saved=JSON.parse(localStorage.getItem(key)||'null');return saved?.kind===kind && saved?.id===record?.id?{...initial,...saved}:initial;}catch{return initial;}
  });
  const [repeatMonths, setRepeatMonths] = useState('1');
  const tagSuggestions = useMemo(() => suggestLedgerTags(group), [group]);
  const schedulePreview = useMemo(() => {
    const cnt = parseInt(repeatMonths, 10);
    const amt = parseFloat(form.amount);
    if (record || !Number.isInteger(cnt) || cnt < 2 || cnt > 36 || !Number.isFinite(amt) || amt <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(form.date)) return null;
    try { return expandSchedule(form.date, amt, 'monthly', cnt); } catch { return null; }
  }, [record, repeatMonths, form.amount, form.date]);
  const [localError,setLocalError]=useState('');
  const latest=useRef(form);latest.current=form;
  const finished=useRef(false);
  const writer=useRef<DraftWriter|null>(null);
  if(!writer.current)writer.current=new DraftWriter(()=>setLocalError('草稿暫時無法保存，請保留輸入內容'));
  useEffect(()=>{writer.current!.schedule(()=>{if(!finished.current){if(latest.current.desc||latest.current.amount)localStorage.setItem(key,JSON.stringify(latest.current));else localStorage.removeItem(key);}});},[form,key]);
  useEffect(()=>{
    const flush=(event?:Event)=>{if(!writer.current!.flush()&&event instanceof CustomEvent)event.detail.failed=true;};
    const hidden=()=>{if(document.visibilityState==='hidden')flush();};
    window.addEventListener('pagehide',flush);window.addEventListener('warikan:flush-draft',flush);document.addEventListener('visibilitychange',hidden);
    return()=>{window.removeEventListener('pagehide',flush);window.removeEventListener('warikan:flush-draft',flush);document.removeEventListener('visibilitychange',hidden);writer.current!.flush();};
  },[]);
  const patch=(change:Partial<CashflowForm>)=>{setLocalError('');clearError();setForm(previous=>({...previous,...change}));};
  const save=async()=>{
    if(busy)return;
    try{cashflowValue(form);}catch(cause){setLocalError((cause as Error).message);return;}
    finished.current=true;writer.current!.cancel();
    const months = !record ? parseInt(repeatMonths, 10) : 1;
    if(await onSave(form, Number.isInteger(months) && months >= 2 ? months : 1)){try{localStorage.removeItem(key);}catch{}}else{finished.current=false;writer.current!.schedule(()=>localStorage.setItem(key,JSON.stringify(latest.current)));}
  };
  const label=kind==='income'?'收入':'儲蓄';
  return <Modal layout="editor" title={(record?'編輯':'新增')+label} onClose={()=>{if(!busy&&writer.current!.flush())onClose();}}
    keyboardFields={[{id:'cashflow-amount',label:label+'金額 (NT$)'},{id:'cashflow-description',label:'說明（選填）'}]} keyboardError={localError||error}
    footer={<div className="record-editor-actions"><button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={()=>{if(writer.current!.flush())onClose();}}>取消</button><button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={()=>void save()}>{busy?'儲存中…':'儲存'}</button></div>}>
    {!record&&<EntryKindTabs kind={kind} onKind={next=>{if(!busy&&writer.current!.flush())onKind(next);}}/>}
    <div className="field"><label className="field-label" htmlFor="cashflow-amount">{label}金額 (NT$)</label><input id="cashflow-amount" type="number" inputMode="decimal" step="0.01" min="0.01" value={form.amount} onChange={event=>patch({amount:event.target.value})} enterKeyHint="next" data-autofocus="true" className="expense-amount-input" placeholder="0"/></div>
    <div className="field"><label className="field-label" htmlFor="cashflow-description">說明（選填）</label><input id="cashflow-description" type="text" value={form.desc} onChange={event=>patch({desc:event.target.value})} maxLength={200} enterKeyHint="done" placeholder={kind==='income'?'可留空，例：薪資、兼職收入':'可留空，例：預備金、共同儲蓄'}/></div>
    <div className="field"><label className="field-label" htmlFor="cashflow-date">日期</label><input id="cashflow-date" type="date" value={form.date} onChange={event=>patch({date:event.target.value})}/></div>
    {kind==='saving'&&<><div className="field"><label className="field-label" htmlFor="saving-direction">儲蓄方向</label><select id="saving-direction" value={form.direction} onChange={event=>patch({direction:event.target.value as 'in'|'out'})}><option value="out">存入儲蓄</option><option value="in">從儲蓄轉回</option></select></div><p className="text-sm text-ink-2 leading-relaxed mb-5">儲蓄是資金移轉，會另列統計，不計入消費支出或收入。</p></>}
    <div className="field">
      <span className="field-label">帳戶／標籤（選填）</span>
      <TagPicker tags={form.tags || []} suggestions={tagSuggestions} disabled={busy} onChange={tags => patch({ tags })} />
    </div>
    <details className="expense-more" open={!!form.notes || parseInt(repeatMonths, 10) > 1}>
      <summary>更多選項（{!record ? '每月重複・' : ''}備註）</summary>
      <div className="expense-more-body">
        {!record && (
          <div className="schedule-box">
            <div className="schedule-count-row">
              <label htmlFor="cashflow-repeat-months">每月重複期數（1 = 單次，最多 36 期）</label>
              <input id="cashflow-repeat-months" type="number" inputMode="numeric" min="1" max="36" value={repeatMonths} onChange={e => setRepeatMonths(e.target.value)} />
            </div>
            {schedulePreview && (
              <p className="schedule-preview">將建立 {schedulePreview.length} 筆（{schedulePreview[0].date} ～ {schedulePreview[schedulePreview.length - 1].date}），每期 NT$ {utils.fmt(schedulePreview[0].amount)}</p>
            )}
          </div>
        )}
        <div className="field mb-0">
          <label className="field-label" htmlFor="cashflow-notes">備註（選填）</label>
          <textarea id="cashflow-notes" rows={2} maxLength={2000} value={form.notes || ''} placeholder="記錄帳戶、來源或備註…" onChange={e => patch({ notes: e.target.value })} />
        </div>
      </div>
    </details>
    {(localError||error)&&<p role="alert" className="form-error">{localError||error}</p>}
  </Modal>;
}
