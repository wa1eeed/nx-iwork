'use client';

import Link from 'next/link';
import { Crown, Users } from 'lucide-react';
import type { OrgNode } from '@/lib/org/structure';

const STATUS: Record<string, { c: string; ar: string; en: string }> = {
  ONLINE: { c: '#22c55e', ar: 'نشِط', en: 'Online' },
  WORKING: { c: '#f59e0b', ar: 'في مهمة', en: 'Working' },
  ONBOARDING: { c: '#3b82f6', ar: 'تهيئة', en: 'Onboarding' },
  PAUSED: { c: '#94a3b8', ar: 'متوقف', en: 'Paused' },
  OFFLINE: { c: '#94a3b8', ar: 'غير متصل', en: 'Offline' },
};

// Interactive reporting hierarchy: owner → managers → employees, built from live
// Agent.parentId. Each node links to the employee's profile and shows live status
// + department. A nested, responsive tree — not a static chart.
export function OrgStructure({ nodes, ownerLabel, en = false }: { nodes: OrgNode[]; ownerLabel: string; en?: boolean }) {
  const childrenOf = new Map<string, OrgNode[]>();
  for (const n of nodes) {
    const k = n.parentId ?? '__root__';
    const arr = childrenOf.get(k);
    if (arr) arr.push(n);
    else childrenOf.set(k, [n]);
  }
  const roots = (childrenOf.get('__root__') ?? []).slice().sort((a, b) => (b.isConductor ? 1 : 0) - (a.isConductor ? 1 : 0));

  const renderNode = (n: OrgNode): React.ReactNode => {
    const kids = childrenOf.get(n.id) ?? [];
    const st = STATUS[n.status] ?? STATUS.OFFLINE;
    const color = n.deptColor ?? '#64748b';
    return (
      <div key={n.id}>
        <Link href={`/agents/${n.id}`} className="group flex items-center gap-3 rounded-xl border bg-card p-3 transition hover:bg-accent/50">
          <span className="relative grid size-9 shrink-0 place-items-center rounded-lg text-sm font-bold text-white" style={{ background: color }}>
            {n.isConductor ? <Crown className="size-4" /> : n.initial}
            <span className="absolute -bottom-0.5 -end-0.5 size-2.5 rounded-full ring-2 ring-card" style={{ background: st.c }} title={en ? st.en : st.ar} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-medium">{en ? n.nameEn ?? n.name : n.name}</p>
              {n.department && (
                <span className="rounded-full px-1.5 py-0.5 text-[10px] font-medium" style={{ background: `${color}22`, color }}>
                  {n.department}
                </span>
              )}
            </div>
            <p className="truncate text-xs text-muted-foreground">{en ? n.roleEn ?? n.role : n.role}</p>
          </div>
          {kids.length > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
              <Users className="size-3" />
              {kids.length}
            </span>
          )}
        </Link>
        {kids.length > 0 && <div className="ms-5 mt-2 space-y-2 border-s ps-4">{kids.map(renderNode)}</div>}
      </div>
    );
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3 rounded-xl border bg-gradient-brand-soft p-3">
        <span className="grid size-9 place-items-center rounded-lg bg-primary text-sm font-bold text-primary-foreground">
          <Crown className="size-4" />
        </span>
        <div>
          <p className="font-semibold">{ownerLabel}</p>
          <p className="text-xs text-muted-foreground">{en ? 'Owner · top of the org' : 'المالك · رأس الهيكل'}</p>
        </div>
      </div>
      {roots.length > 0 ? (
        <div className="ms-5 space-y-2 border-s ps-4">{roots.map(renderNode)}</div>
      ) : (
        <p className="ms-5 ps-4 text-sm text-muted-foreground">{en ? 'No employees yet.' : 'لا موظفين بعد.'}</p>
      )}
    </div>
  );
}
