'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useLocale } from 'next-intl';
import { Plus, Trash2, Archive, Loader2, Check, X, Pencil, Search, ShieldAlert, BadgeCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useConfirm } from '@/components/ui/confirm-dialog';
import {
  addKnowledge, approveKnowledge, rejectKnowledge, reviseKnowledge,
  archiveKnowledgeItem, deleteKnowledgeItem,
} from '@/lib/actions/company-brain';

export interface KnowledgeRow {
  id: string;
  title: string;
  content: string;
  scope: string;
  departmentName: string | null;
  category: string | null;
  source: string;
  classification: string;
  verification: string;
  status: string;
  version: number;
  indexed: boolean;
}
export interface DeptOption { id: string; name: string }

const T = {
  heading: { ar: 'دماغ الشركة', en: 'Company Brain' },
  sub: {
    ar: 'المعرفة المؤسسية المعتمدة التي يستند إليها موظفوك الرقميون — بمصدرها وصلاحيتها ونطاقها.',
    en: 'The approved organizational knowledge your AI employees answer from — with source, validity and scope.',
  },
  add: { ar: 'إضافة معرفة', en: 'Add knowledge' },
  search: { ar: 'ابحث في المعرفة…', en: 'Search knowledge…' },
  needsReview: { ar: 'بانتظار مراجعتك (اقترحها الموظفون)', en: 'Awaiting your review (proposed by employees)' },
  approve: { ar: 'اعتماد', en: 'Approve' },
  reject: { ar: 'رفض', en: 'Reject' },
  edit: { ar: 'تعديل (إصدار جديد)', en: 'Edit (new version)' },
  archiveT: { ar: 'أرشفة', en: 'Archive' },
  del: { ar: 'حذف', en: 'Delete' },
  title: { ar: 'العنوان', en: 'Title' },
  content: { ar: 'المحتوى', en: 'Content' },
  scope: { ar: 'النطاق', en: 'Scope' },
  dept: { ar: 'القسم', en: 'Department' },
  category: { ar: 'التصنيف', en: 'Category' },
  classif: { ar: 'السرّية', en: 'Classification' },
  save: { ar: 'حفظ', en: 'Save' },
  cancel: { ar: 'إلغاء', en: 'Cancel' },
  empty: { ar: 'لا توجد معرفة بعد. أضف أول عنصر أو اطلب من موظف اقتراح معرفة.', en: 'No knowledge yet. Add the first item or have an employee propose one.' },
  noIndex: {
    ar: 'الفهرسة الدلالية غير مُفعّلة في هذه البيئة — البحث والاسترجاع يعملان بالكلمات المفتاحية. تُفعّل تلقائياً عند ضبط مزوّد التضمين.',
    en: 'Semantic indexing is off in this environment — search/retrieval run on keywords. It turns on automatically once an embedding provider is configured.',
  },
  delConfirm: { ar: 'حذف هذا العنصر نهائياً؟', en: 'Permanently delete this item?' },
};

const SCOPE_LABEL: Record<string, { ar: string; en: string }> = {
  TENANT: { ar: 'الشركة', en: 'Company' }, DEPARTMENT: { ar: 'قسم', en: 'Dept' },
  AGENT: { ar: 'موظف', en: 'Agent' }, PLATFORM: { ar: 'المنصّة', en: 'Platform' },
};
const SOURCE_LABEL: Record<string, { ar: string; en: string }> = {
  OWNER_MANUAL: { ar: 'المالك', en: 'Owner' }, DOCUMENT: { ar: 'مستند', en: 'Document' },
  MODULE_DATA: { ar: 'موديول', en: 'Module' }, AGENT_OUTPUT: { ar: 'مخرجات', en: 'Output' },
  EXTERNAL_RESEARCH: { ar: 'بحث', en: 'Research' }, AGENT_INFERENCE: { ar: 'استنتاج موظف', en: 'Agent' },
  INTEGRATION: { ar: 'تكامل', en: 'Integration' },
};
const CLASS_LABEL: Record<string, { ar: string; en: string }> = {
  PUBLIC: { ar: 'عام', en: 'Public' }, INTERNAL: { ar: 'داخلي', en: 'Internal' }, CONFIDENTIAL: { ar: 'سرّي', en: 'Confidential' },
};

export function CompanyBrainManager({ items, departments, embeddingsOn }: { items: KnowledgeRow[]; departments: DeptOption[]; embeddingsOn: boolean }) {
  const en = useLocale() === 'en';
  const L = (k: keyof typeof T) => (en ? T[k].en : T[k].ar);
  const router = useRouter();
  const confirm = useConfirm();
  const [saving, start] = useTransition();
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);

  // form state
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [scope, setScope] = useState<'TENANT' | 'DEPARTMENT'>('TENANT');
  const [deptId, setDeptId] = useState('');
  const [category, setCategory] = useState('');
  const [classification, setClassification] = useState<'PUBLIC' | 'INTERNAL' | 'CONFIDENTIAL'>('INTERNAL');

  const review = items.filter((i) => i.status === 'ACTIVE' && i.verification === 'UNVERIFIED');
  const active = items.filter((i) => i.status === 'ACTIVE' && i.verification !== 'UNVERIFIED' && i.verification !== 'REJECTED');
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return active;
    return active.filter((i) => i.title.toLowerCase().includes(s) || i.content.toLowerCase().includes(s));
  }, [active, q]);

  function reset() {
    setTitle(''); setContent(''); setScope('TENANT'); setDeptId(''); setCategory('');
    setClassification('INTERNAL'); setAdding(false); setEditId(null);
  }

  function submit() {
    if (!title.trim() || !content.trim()) return toast.error(en ? 'Title and content are required.' : 'العنوان والمحتوى مطلوبان.');
    start(async () => {
      const res = editId
        ? await reviseKnowledge({ id: editId, title: title.trim(), content: content.trim(), classification })
        : await addKnowledge({
            title: title.trim(), content: content.trim(), scope,
            departmentId: scope === 'DEPARTMENT' ? deptId || null : null,
            category: category.trim() || null, classification,
          });
      if (res.ok) { toast.success(en ? 'Saved.' : 'تم الحفظ.'); reset(); router.refresh(); }
      else toast.error(en ? 'Could not save.' : 'تعذّر الحفظ.');
    });
  }

  function act(fn: () => Promise<{ ok: boolean }>, okMsg: string) {
    start(async () => {
      const res = await fn();
      if (res.ok) { toast.success(okMsg); router.refresh(); }
      else toast.error(en ? 'Action failed.' : 'فشل الإجراء.');
    });
  }

  function openEdit(i: KnowledgeRow) {
    setEditId(i.id); setAdding(true); setTitle(i.title); setContent(i.content);
    setClassification(i.classification as 'PUBLIC' | 'INTERNAL' | 'CONFIDENTIAL');
  }

  return (
    <div className="space-y-4" dir={en ? 'ltr' : 'rtl'}>
      {!embeddingsOn && (
        <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
          {L('noIndex')}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={L('search')} className="ps-8" />
        </div>
        <Button onClick={() => (adding ? reset() : setAdding(true))} size="sm" variant={adding ? 'outline' : 'default'}>
          {adding ? <X className="size-4" /> : <Plus className="size-4" />}
          {adding ? L('cancel') : L('add')}
        </Button>
      </div>

      {adding && (
        <div className="space-y-3 rounded-xl border bg-muted/30 p-4">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={L('title')} />
          <Textarea value={content} onChange={(e) => setContent(e.target.value)} placeholder={L('content')} rows={4} />
          <div className="grid gap-3 sm:grid-cols-3">
            {!editId && (
              <label className="text-xs text-muted-foreground">
                {L('scope')}
                <select value={scope} onChange={(e) => setScope(e.target.value as 'TENANT' | 'DEPARTMENT')} className="mt-1 w-full rounded-lg border bg-background px-2 py-1.5 text-sm text-foreground">
                  <option value="TENANT">{SCOPE_LABEL.TENANT[en ? 'en' : 'ar']}</option>
                  <option value="DEPARTMENT">{SCOPE_LABEL.DEPARTMENT[en ? 'en' : 'ar']}</option>
                </select>
              </label>
            )}
            {!editId && scope === 'DEPARTMENT' && (
              <label className="text-xs text-muted-foreground">
                {L('dept')}
                <select value={deptId} onChange={(e) => setDeptId(e.target.value)} className="mt-1 w-full rounded-lg border bg-background px-2 py-1.5 text-sm text-foreground">
                  <option value="">—</option>
                  {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </label>
            )}
            <label className="text-xs text-muted-foreground">
              {L('classif')}
              <select value={classification} onChange={(e) => setClassification(e.target.value as 'PUBLIC' | 'INTERNAL' | 'CONFIDENTIAL')} className="mt-1 w-full rounded-lg border bg-background px-2 py-1.5 text-sm text-foreground">
                <option value="PUBLIC">{CLASS_LABEL.PUBLIC[en ? 'en' : 'ar']}</option>
                <option value="INTERNAL">{CLASS_LABEL.INTERNAL[en ? 'en' : 'ar']}</option>
                <option value="CONFIDENTIAL">{CLASS_LABEL.CONFIDENTIAL[en ? 'en' : 'ar']}</option>
              </select>
            </label>
            {!editId && (
              <Input value={category} onChange={(e) => setCategory(e.target.value)} placeholder={L('category')} className="self-end" />
            )}
          </div>
          <Button onClick={submit} disabled={saving} size="sm">
            {saving ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} {L('save')}
          </Button>
        </div>
      )}

      {/* Needs review — agent-proposed, UNVERIFIED */}
      {review.length > 0 && (
        <div className="space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
          <p className="flex items-center gap-1.5 text-sm font-medium text-amber-700 dark:text-amber-300">
            <ShieldAlert className="size-4" /> {L('needsReview')} · {review.length}
          </p>
          {review.map((i) => (
            <div key={i.id} className="rounded-lg border bg-card p-3">
              <p className="font-medium">{i.title}</p>
              <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{i.content}</p>
              <div className="mt-2 flex items-center gap-2">
                <Button onClick={() => act(() => approveKnowledge(i.id), en ? 'Approved.' : 'تم الاعتماد.')} disabled={saving} size="sm" className="h-7">
                  <Check className="size-3.5" /> {L('approve')}
                </Button>
                <Button onClick={() => act(() => rejectKnowledge(i.id), en ? 'Rejected.' : 'تم الرفض.')} disabled={saving} size="sm" variant="outline" className="h-7">
                  <X className="size-3.5" /> {L('reject')}
                </Button>
                <Badge>{SOURCE_LABEL[i.source]?.[en ? 'en' : 'ar'] ?? i.source}</Badge>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Active knowledge */}
      {filtered.length === 0 && review.length === 0 ? (
        <p className="rounded-xl border bg-card p-8 text-center text-sm text-muted-foreground">{L('empty')}</p>
      ) : (
        <div className="space-y-2">
          {filtered.map((i) => (
            <div key={i.id} className="rounded-xl border bg-card p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 font-medium">
                    {i.verification === 'OWNER_APPROVED' && <BadgeCheck className="size-4 text-emerald-500" />}
                    {i.title}
                    {i.version > 1 && <span className="text-[10px] text-muted-foreground" dir="ltr">v{i.version}</span>}
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{i.content}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <Badge>{SCOPE_LABEL[i.scope]?.[en ? 'en' : 'ar'] ?? i.scope}{i.departmentName ? ` · ${i.departmentName}` : ''}</Badge>
                    <Badge>{SOURCE_LABEL[i.source]?.[en ? 'en' : 'ar'] ?? i.source}</Badge>
                    <Badge tone={i.classification === 'CONFIDENTIAL' ? 'red' : 'muted'}>{CLASS_LABEL[i.classification]?.[en ? 'en' : 'ar'] ?? i.classification}</Badge>
                    {i.category && <Badge>{i.category}</Badge>}
                    {!i.indexed && <Badge>{en ? 'keyword' : 'كلمات'}</Badge>}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button onClick={() => openEdit(i)} title={L('edit')} className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"><Pencil className="size-4" /></button>
                  <button onClick={() => act(() => archiveKnowledgeItem(i.id), en ? 'Archived.' : 'تمت الأرشفة.')} title={L('archiveT')} className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"><Archive className="size-4" /></button>
                  <button
                    onClick={async () => { if (await confirm({ title: L('delConfirm') })) act(() => deleteKnowledgeItem(i.id), en ? 'Deleted.' : 'تم الحذف.'); }}
                    title={L('del')} className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"><Trash2 className="size-4" /></button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Badge({ children, tone = 'muted' }: { children: React.ReactNode; tone?: 'muted' | 'red' }) {
  return (
    <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${tone === 'red' ? 'bg-red-500/15 text-red-600 dark:text-red-400' : 'bg-muted text-muted-foreground'}`}>
      {children}
    </span>
  );
}
