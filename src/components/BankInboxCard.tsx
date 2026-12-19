import { ChevronRight, Inbox } from 'lucide-react';
import type { BankDraft, SharedDraft } from '../types';

export function BankInboxCard({ drafts, sharedDrafts = [], onOpen, compact = false, updating = false }: {
  drafts: BankDraft[]; sharedDrafts?: SharedDraft[]; onOpen: () => void; compact?: boolean; updating?: boolean;
}) {
  const latest = [...drafts, ...sharedDrafts].sort((a, b) => b.createdAt - a.createdAt)[0];
  const count = drafts.length + sharedDrafts.length;
  if (compact) {
    return (
      <button type="button" className="pending-inbox-compact" onClick={onOpen} aria-label={count ? `繼續確認 ${count} 筆記帳` : '查看待確認記帳'}>
        <Inbox size={20} aria-hidden="true" />
        <span>
          <strong>待確認記帳{count > 0 && <b>{count}</b>}</strong>
          <small>{updating ? '待確認資料尚待更新' : count ? '銀行通知與共用分攤，確認後才入帳' : '目前已全部處理完成'}</small>
        </span>
        <ChevronRight size={17} aria-hidden="true" />
      </button>
    );
  }
  return (
    <section className="bank-inbox-card">
      <div className="bank-inbox-label"><Inbox size={19} aria-hidden="true" /><span>待確認記帳</span></div>
      <div className="bank-inbox-count"><strong>{count}</strong><span>筆等你確認</span></div>
      <p>{latest ? 'bank' in latest ? `${drafts.length} 筆銀行通知 · ${sharedDrafts.length} 筆共用分攤` : `來自 ${latest.sharedSource.groupName} · 共用分攤` : '銀行通知與共用分攤會先放在這裡'}</p>
      <div className="bank-inbox-footer">
        <span>確認後才計入帳本與統計</span>
        <button type="button" className="btn btn-primary btn-sm" onClick={onOpen}>
          {count ? '繼續確認' : '查看待確認'}
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}
