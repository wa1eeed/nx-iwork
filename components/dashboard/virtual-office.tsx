'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Crown, Users, MessageSquare, ListChecks, Building2, CheckCircle2 } from 'lucide-react';
import type { OfficeFloor, OfficeRoom, OfficeAgent } from '@/lib/office/floor';

// ── Interactive Virtual Office ───────────────────────────────────────────────
// The AI workforce as a floor of department "rooms", each holding its digital
// employees with REAL presence, what each is doing right now, and live task
// load. Every desk links to the employee's profile (inspect) and chat (message).
// Light-theme native (uses app tokens) — the glowing radar lives in /command.

type Locale = 'en' | 'ar';

const STATUS: Record<string, { c: string; ar: string; en: string; pulse: boolean }> = {
  ONLINE: { c: '#22c55e', ar: 'نشِط', en: 'Online', pulse: false },
  WORKING: { c: '#f59e0b', ar: 'يعمل الآن', en: 'Working', pulse: true },
  ONBOARDING: { c: '#3b82f6', ar: 'تهيئة', en: 'Onboarding', pulse: true },
  PAUSED: { c: '#94a3b8', ar: 'متوقف', en: 'Paused', pulse: false },
  OFFLINE: { c: '#94a3b8', ar: 'غير متصل', en: 'Offline', pulse: false },
};
function st(s: string) {
  return STATUS[s] ?? STATUS.OFFLINE;
}

function timeAgo(iso: string | null, en: boolean): string | null {
  if (!iso) return null;
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return en ? 'now' : 'الآن';
  const m = Math.round(s / 60);
  if (m < 60) return en ? `${m}m` : `${m} د`;
  const h = Math.round(m / 60);
  if (h < 24) return en ? `${h}h` : `${h} س`;
  return en ? `${Math.round(h / 24)}d` : `${Math.round(h / 24)} ي`;
}

export function VirtualOffice({ initial, locale }: { initial: OfficeFloor; locale: Locale }) {
  const en = locale === 'en';
  const [floor, setFloor] = useState<OfficeFloor>(initial);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/office/floor', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as OfficeFloor & { ok: boolean };
      if (data.ok) setFloor({ rooms: data.rooms, stats: data.stats, unassigned: data.unassigned });
    } catch {
      /* transient — next tick retries */
    }
  }, []);

  useEffect(() => {
    const id = setInterval(refresh, 8000);
    return () => clearInterval(id);
  }, [refresh]);

  return (
    <div className="space-y-5" dir={en ? 'ltr' : 'rtl'}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">{en ? 'Virtual Office' : 'المكتب الافتراضي'}</h1>
          <p className="text-sm text-muted-foreground">
            {en
              ? 'Your AI workforce by department — real presence, what each is doing now, and live task load.'
              : 'فريقك الرقمي حسب القسم — حضور حقيقي، وما يفعله كلٌّ الآن، وحِمل المهام الحيّ.'}
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <Stat color="#22c55e" label={en ? 'Online' : 'نشِط'} value={floor.stats.online} />
          <Stat color="#f59e0b" label={en ? 'Working' : 'في مهمة'} value={floor.stats.working} />
          <Stat color="#6366f1" label={en ? 'Open tasks' : 'مهام مفتوحة'} value={floor.stats.openTasks} />
        </div>
      </div>

      {floor.rooms.length === 0 ? (
        <div className="rounded-2xl border bg-card p-10 text-center">
          <Building2 className="mx-auto size-8 text-muted-foreground/60" />
          <p className="mt-3 text-sm text-muted-foreground">
            {en ? 'No employees yet. Hire your first from the Command Center.' : 'لا موظفين بعد. وظّف أول موظف من مركز القيادة.'}
          </p>
          <Link href="/command" className="mt-3 inline-block text-sm font-medium text-primary hover:underline">
            {en ? 'Go to Command Center →' : '← اذهب إلى مركز القيادة'}
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {floor.rooms.map((room) => (
            <Room key={room.id} room={room} en={en} />
          ))}
          {floor.unassigned.length > 0 && (
            <Room
              key="__unassigned__"
              room={{
                id: '__unassigned__',
                name: 'بلا قسم',
                nameEn: 'Unassigned',
                color: '#94a3b8',
                members: floor.unassigned,
                online: floor.unassigned.filter((a) => a.status === 'ONLINE').length,
                working: floor.unassigned.filter((a) => a.status === 'WORKING').length,
              }}
              en={en}
            />
          )}
        </div>
      )}
    </div>
  );
}

function Room({ room, en }: { room: OfficeRoom; en: boolean }) {
  const isMaestro = room.id === '__maestro__';
  return (
    <section className="overflow-hidden rounded-2xl border bg-card">
      <header
        className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5"
        style={{ background: `${room.color}0f` }}
      >
        <div className="flex items-center gap-2">
          <span className="grid size-7 place-items-center rounded-lg text-white" style={{ background: room.color }}>
            {isMaestro ? <Crown className="size-3.5" /> : <Building2 className="size-3.5" />}
          </span>
          <h2 className="text-sm font-semibold">{en ? room.nameEn ?? room.name : room.name}</h2>
          <span className="inline-flex items-center gap-1 rounded-full bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
            <Users className="size-3" />
            {room.members.length}
          </span>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
          {room.working > 0 && (
            <span className="inline-flex items-center gap-1">
              <span className="size-1.5 rounded-full" style={{ background: STATUS.WORKING.c }} />
              {room.working} {en ? 'working' : 'يعملون'}
            </span>
          )}
          {room.online > 0 && (
            <span className="inline-flex items-center gap-1">
              <span className="size-1.5 rounded-full" style={{ background: STATUS.ONLINE.c }} />
              {room.online} {en ? 'online' : 'نشِط'}
            </span>
          )}
        </div>
      </header>
      <div className="grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-3">
        {room.members.map((a) => (
          <Desk key={a.id} a={a} color={room.color} en={en} />
        ))}
      </div>
    </section>
  );
}

function Desk({ a, color, en }: { a: OfficeAgent; color: string; en: boolean }) {
  const s = st(a.status);
  const when = timeAgo(a.activityAt, en);
  return (
    <div className="flex h-full flex-col rounded-xl border bg-background p-3 transition hover:border-primary/40">
      <div className="flex items-start gap-3">
        <span
          className="relative grid size-10 shrink-0 place-items-center rounded-xl text-sm font-bold text-white"
          style={{ background: a.isConductor ? '#7c3aed' : color }}
        >
          {a.isConductor ? <Crown className="size-4" /> : a.initial}
          <span
            className="absolute -bottom-0.5 -end-0.5 size-3 rounded-full ring-2 ring-background"
            style={{ background: s.c }}
            title={en ? s.en : s.ar}
          />
        </span>
        <div className="min-w-0 flex-1">
          <Link href={`/agents/${a.id}`} className="block truncate font-medium hover:text-primary hover:underline">
            {en ? a.nameEn ?? a.name : a.name}
          </Link>
          <p className="truncate text-xs text-muted-foreground">{en ? a.roleEn ?? a.role : a.role}</p>
        </div>
        <span
          className="shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium"
          style={{ background: `${s.c}22`, color: s.c }}
        >
          {en ? s.en : s.ar}
        </span>
      </div>

      {/* What this employee is doing right now — real latest activity. */}
      <div className="mt-2.5 flex-1 rounded-lg bg-muted/50 px-2.5 py-2 text-xs">
        {a.activity ? (
          <>
            <p className="line-clamp-2 text-foreground/90">{a.activity}</p>
            {when && <p className="mt-0.5 text-[10px] text-muted-foreground">{when}</p>}
          </>
        ) : (
          <p className="text-muted-foreground">{en ? 'Idle — no recent activity.' : 'خامل — لا نشاط حديث.'}</p>
        )}
      </div>

      <div className="mt-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1" title={en ? 'Open tasks' : 'مهام مفتوحة'}>
            <ListChecks className="size-3.5" />
            {a.openTasks}
          </span>
          <span className="inline-flex items-center gap-1" title={en ? 'Completed tasks' : 'مهام مكتملة'}>
            <CheckCircle2 className="size-3.5" />
            {a.tasksCompleted}
          </span>
        </div>
        <Link
          href={`/agents/${a.id}?tab=chat`}
          className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition hover:bg-accent"
        >
          <MessageSquare className="size-3.5" />
          {en ? 'Message' : 'مراسلة'}
        </Link>
      </div>
    </div>
  );
}

function Stat({ color, label, value }: { color: string; label: string; value: number }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border bg-card px-2.5 py-1">
      <span className="size-1.5 rounded-full" style={{ background: color }} />
      <span className="font-semibold tabular-nums">{value}</span>
      <span className="text-muted-foreground">{label}</span>
    </span>
  );
}
