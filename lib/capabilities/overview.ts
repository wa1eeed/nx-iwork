// Capabilities overview — one place that answers "what can the workforce actually
// do, and is it connected?" It makes the owner's capability distinction explicit:
//   connected          — built AND a live credential/key is present (authorized)
//   available          — works with no external key (always on)
//   required_unavailable — built, but needs a connection the owner hasn't made yet
//   empty              — a surface that exists but has no content/config yet
// Reuses existing registries (AI providers, search providers, skills, MCP, tools).

import { db } from '@/lib/db';
import { connectedProviders, listSearchCredentials } from '@/lib/ai/provider-credentials';

export type CapStatus = 'connected' | 'available' | 'required_unavailable' | 'empty';

export interface Capability {
  key: string;
  status: CapStatus;
  detail: string | null; // short real detail (e.g. "Claude", "3 skills")
  href: string | null; // where to manage it (tenant route), null = admin-managed
}

export interface CapabilitiesOverview {
  ai: Capability;
  webFetch: Capability;
  webSearch: Capability;
  knowledge: Capability;
  skills: Capability;
  integrations: Capability;
  tools: Capability;
}

export async function getCapabilitiesOverview(companyId: string): Promise<CapabilitiesOverview> {
  const [aiConnected, searchCreds, dna, skills, mcp] = await Promise.all([
    connectedProviders(),
    listSearchCredentials(),
    db.companyDNA.findUnique({ where: { companyId }, select: { aboutUs: true, policies: true, targetAudience: true } }),
    db.skill.count({ where: { companyId } }),
    db.mcpServer.count({ where: { companyId } }),
  ]);

  const searchConnected = searchCreds.filter((s) => (s.configured && s.enabled) || s.envFallback).map((s) => s.provider);
  const aiList = [...aiConnected];
  const dnaConfigured = Boolean(dna && (dna.aboutUs || dna.policies || dna.targetAudience));

  return {
    ai: {
      key: 'ai',
      status: aiList.length ? 'connected' : 'required_unavailable',
      detail: aiList.length ? aiList.join(', ') : null,
      href: null,
    },
    webFetch: { key: 'webFetch', status: 'available', detail: null, href: null },
    webSearch: {
      key: 'webSearch',
      status: searchConnected.length ? 'connected' : 'required_unavailable',
      detail: searchConnected.length ? searchConnected.join(', ') : null,
      href: null,
    },
    knowledge: {
      key: 'knowledge',
      status: dnaConfigured ? 'connected' : 'empty',
      detail: null,
      href: '/knowledge',
    },
    skills: { key: 'skills', status: skills > 0 ? 'connected' : 'empty', detail: `${skills}`, href: '/skills' },
    integrations: {
      key: 'integrations',
      status: mcp > 0 ? 'connected' : 'empty',
      detail: `${mcp}`,
      href: '/integrations',
    },
    tools: { key: 'tools', status: 'available', detail: '32', href: null },
  };
}
