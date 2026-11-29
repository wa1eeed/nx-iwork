// Interactive Virtual Office — the workforce arranged as a "floor" of department
// rooms, each holding its digital employees with their REAL presence (status),
// what each is doing right now (latest timeline event), and live open-task load.
// Company-scoped, read-only. No vanity state: every field is a runtime row. The
// Maestro (conductor) is surfaced as its own room at the head of the floor.
//
// Consumed by the server page (initial render) and the /api/office/floor polling
// route (live updates), so presence on the floor stays current without a reload.

import { db } from '@/lib/db';
import type { AgentStatusLite } from '@/lib/command/state';

// Tasks that still count as "load" on an employee (not done/failed/cancelled).
const OPEN_TASK_STATUSES = ['PENDING', 'WORKING', 'PENDING_REVIEW', 'BLOCKED'] as const;

export interface OfficeAgent {
  id: string;
  name: string;
  nameEn: string | null;
  initial: string;
  role: string;
  roleEn: string | null;
  status: AgentStatusLite;
  scope: 'customer' | 'internal';
  isConductor: boolean;
  tasksCompleted: number;
  openTasks: number; // live count of unfinished tasks assigned to this employee
  activity: string | null; // the latest thing this employee did ("what it's doing")
  activityAt: string | null;
}

export interface OfficeRoom {
  id: string; // department id, or '__maestro__'
  name: string;
  nameEn: string | null;
  color: string;
  members: OfficeAgent[];
  online: number;
  working: number;
}

export interface OfficeFloor {
  rooms: OfficeRoom[];
  stats: { total: number; online: number; working: number; openTasks: number };
  unassigned: OfficeAgent[]; // employees with no department (shouldn't happen; surfaced honestly if it does)
}

export async function getOfficeFloor(companyId: string): Promise<OfficeFloor> {
  const [agents, departments, latestEvents, openTaskGroups] = await Promise.all([
    db.agent.findMany({
      where: { companyId, status: { not: 'ARCHIVED' } },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true, name: true, nameEn: true, initial: true, role: true, roleEn: true,
        status: true, surface: true, archetype: true, tasksCompleted: true,
        departmentId: true,
        department: { select: { name: true, nameEn: true, color: true } },
      },
    }),
    db.department.findMany({
      where: { companyId },
      orderBy: { createdAt: 'asc' },
      select: { id: true, name: true, nameEn: true, color: true },
    }),
    // Latest timeline event per agent → "what this employee is doing right now".
    db.timelineEvent.findMany({
      where: { companyId, agentId: { not: null } },
      orderBy: { createdAt: 'desc' },
      distinct: ['agentId'],
      select: { agentId: true, title: true, createdAt: true },
    }),
    // Live open-task load per employee.
    db.task.groupBy({
      by: ['agentId'],
      where: { companyId, status: { in: [...OPEN_TASK_STATUSES] }, agentId: { not: null } },
      _count: { _all: true },
    }),
  ]);

  const activityByAgent = new Map<string, { title: string; at: string }>();
  for (const e of latestEvents) {
    if (e.agentId) activityByAgent.set(e.agentId, { title: e.title, at: e.createdAt.toISOString() });
  }
  const openByAgent = new Map<string, number>();
  for (const g of openTaskGroups) {
    if (g.agentId) openByAgent.set(g.agentId, g._count._all);
  }

  const toOfficeAgent = (a: (typeof agents)[number]): OfficeAgent => {
    const act = activityByAgent.get(a.id) ?? null;
    return {
      id: a.id,
      name: a.name,
      nameEn: a.nameEn,
      initial: a.initial,
      role: a.role,
      roleEn: a.roleEn,
      status: a.status as AgentStatusLite,
      scope: a.surface === 'CUSTOMER_FACING' ? 'customer' : 'internal',
      isConductor: a.archetype === 'conductor',
      tasksCompleted: a.tasksCompleted,
      openTasks: openByAgent.get(a.id) ?? 0,
      activity: act?.title ?? null,
      activityAt: act?.at ?? null,
    };
  };

  const conductors = agents.filter((a) => a.archetype === 'conductor').map(toOfficeAgent);
  const staff = agents.filter((a) => a.archetype !== 'conductor');

  const rooms: OfficeRoom[] = [];

  // The Maestro's office — head of the floor, its own room.
  if (conductors.length > 0) {
    rooms.push({
      id: '__maestro__',
      name: 'مكتب المايسترو',
      nameEn: "Maestro's Office",
      color: '#7c3aed',
      members: conductors,
      online: conductors.filter((a) => a.status === 'ONLINE').length,
      working: conductors.filter((a) => a.status === 'WORKING').length,
    });
  }

  // One room per department, in creation order, each with its real members.
  const unassigned: OfficeAgent[] = [];
  for (const d of departments) {
    const members = staff.filter((a) => a.departmentId === d.id).map(toOfficeAgent);
    if (members.length === 0) continue; // don't draw empty rooms — honest floor
    rooms.push({
      id: d.id,
      name: d.name,
      nameEn: d.nameEn,
      color: d.color ?? '#64748b',
      members,
      online: members.filter((a) => a.status === 'ONLINE').length,
      working: members.filter((a) => a.status === 'WORKING').length,
    });
  }
  // Any employee whose department row is missing (data drift) — surfaced, not hidden.
  const deptIds = new Set(departments.map((d) => d.id));
  for (const a of staff) {
    if (!deptIds.has(a.departmentId)) unassigned.push(toOfficeAgent(a));
  }

  const all = [...conductors, ...staff.map(toOfficeAgent)];
  return {
    rooms,
    unassigned,
    stats: {
      total: all.length,
      online: all.filter((a) => a.status === 'ONLINE').length,
      working: all.filter((a) => a.status === 'WORKING').length,
      openTasks: all.reduce((s, a) => s + a.openTasks, 0),
    },
  };
}
