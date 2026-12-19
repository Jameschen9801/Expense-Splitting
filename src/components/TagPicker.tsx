import { useMemo, useState } from 'react';
import { Plus, X } from 'lucide-react';
import type { Group } from '../types';

const DEFAULT_TAGS = ['現金', '信用卡', 'LINE Pay', '街口支付', '轉帳', '悠遊卡'];

export function suggestLedgerTags(group?: Group | null): string[] {
  const counts = new Map<string, number>();
  if (group) {
    for (const record of [...group.expenses, ...(group.incomes || []), ...(group.savings || [])]) {
      for (const tag of record.tags || []) {
        counts.set(tag, (counts.get(tag) || 0) + 1);
      }
    }
  }
  const existing = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([tag]) => tag);
  return [...new Set([...existing, ...DEFAULT_TAGS])].slice(0, 14);
}

export function TagPicker({
  tags,
  suggestions,
  onChange,
  disabled = false,
}: {
  tags: string[];
  suggestions: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState('');
  const allChips = useMemo(() => [...new Set([...tags, ...suggestions])], [tags, suggestions]);

  const toggle = (tag: string) => {
    if (disabled) return;
    onChange(tags.includes(tag) ? tags.filter(t => t !== tag) : [...tags, tag].slice(0, 20));
  };

  const addCustom = () => {
    const clean = draft.trim().slice(0, 60);
    if (!clean || disabled) return;
    if (!tags.includes(clean)) onChange([...tags, clean].slice(0, 20));
    setDraft('');
  };

  return (
    <div className="tag-picker">
      <div className="tag-chip-list" role="group" aria-label="付款方式與標籤">
        {allChips.map(tag => {
          const active = tags.includes(tag);
          return (
            <button
              type="button"
              key={tag}
              disabled={disabled}
              aria-pressed={active}
              onClick={() => toggle(tag)}
              className="tag-chip"
            >
              <span>{tag}</span>
              {active && <X size={12} aria-hidden="true" />}
            </button>
          );
        })}
      </div>
      <div className="tag-custom-row">
        <input
          type="text"
          value={draft}
          disabled={disabled}
          maxLength={60}
          placeholder="自訂標籤（例：國泰卡）"
          onChange={e => setDraft(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault();
              addCustom();
            }
          }}
        />
        <button type="button" className="btn btn-ghost btn-sm" disabled={disabled || !draft.trim()} onClick={addCustom}>
          <Plus size={14} aria-hidden="true" />加入
        </button>
      </div>
    </div>
  );
}
