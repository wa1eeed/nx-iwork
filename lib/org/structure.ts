// Interactive organizational structure — the reporting hierarchy built from LIVE
// agent data (Agent.parentId / department / status), not a static chart. Company-
// scoped, read-only. Consumed by the org-structure view on the departments page.

import { db } from '@/lib/db';

export interface OrgNode {
  id: string;
  name: string;
  nameEn: string | null;
  initial: string;
  role: string;
  roleEn: string | null;
  status: 'ONBOARDING' | 'ONLINE' | 'WORKING' | 'PAUSED' | 'OFFLINE' | 'ARCHIVED';
  department: string | null;
  deptColor: string | null;
  parentId: string | null;
  isConductor: boolean;
  tasksCompleted: number;
}

export interface OrgStructure {
  nodes: OrgNode[];
  departments: number;
}

export async function getOrgStructure(companyId: string): Promise<OrgStructure> {
  const [agents, departments] = await Promise.all([
    db.agent.findMany({
      where: { companyId, status: { not: 'ARCHIVED' } },
      orderBy: [{ createdAt: 'asc' }],
      select: {
        id: true, name: true, nameEn: true, initial: true, role: true, roleEn: true,
        status: true, parentId: true, archetype: true, tasksCompleted: true,
        department: { select: { name: true, color: true } },
      },
    }),
    db.department.count({ where: { companyId } }),
  ]);
  return {
    departments,
    nodes: agents.map((a) => ({
      id: a.id,
      name: a.name,
      nameEn: a.nameEn,
      initial: a.initial,
      role: a.role,
      roleEn: a.roleEn,
      status: a.status as OrgNode['status'],
      department: a.department?.name ?? null,
      deptColor: a.department?.color ?? null,
      parentId: a.parentId,
      isConductor: a.archetype === 'conductor',
      tasksCompleted: a.tasksCompleted,
    })),
  };
}
