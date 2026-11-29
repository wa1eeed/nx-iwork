import { getTranslations, getLocale } from 'next-intl/server';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { getUserCompany } from '@/lib/companies';
import { isEmbeddingsConfigured } from '@/lib/ai/embeddings';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FaqManager } from '@/components/dashboard/faq-manager';
import { TriggerManager } from '@/components/dashboard/trigger-manager';
import { KnowledgeTabs } from '@/components/dashboard/knowledge-tabs';
import { CompanyBrainManager, type KnowledgeRow } from '@/components/dashboard/company-brain-manager';
import { WebhooksManager, type WebhookRow } from '@/components/dashboard/webhooks-manager';

export const dynamic = 'force-dynamic';

// Two pillars that make agents smarter and proactive:
//  - FAQ: structured knowledge the agents read (search_faq)
//  - Event triggers: "when X happens, wake agent Y"
export default async function KnowledgePage() {
  const tk = await getTranslations('pages.knowledge');
  const session = await auth();
  const companyId = session?.user?.id ? await getUserCompany(session.user.id) : null;

  const en = (await getLocale()) === 'en';
  const [faqs, triggers, agents, knowledgeItems, departments, indexedRows, webhooks] = companyId
    ? await Promise.all([
        db.faqItem.findMany({
          where: { companyId },
          orderBy: { sortOrder: 'asc' },
          select: { id: true, question: true, answer: true, category: true },
        }),
        db.eventTrigger.findMany({
          where: { companyId },
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            event: true,
            name: true,
            isActive: true,
            fireCount: true,
            agent: { select: { name: true } },
          },
        }),
        db.agent.findMany({
          where: { companyId, status: { not: 'ARCHIVED' } },
          orderBy: { name: 'asc' },
          select: { id: true, name: true },
        }),
        // Company Brain: active items (verified + awaiting-review), newest first.
        db.knowledgeItem.findMany({
          where: { companyId, status: 'ACTIVE' },
          orderBy: { createdAt: 'desc' },
          take: 200,
          select: {
            id: true, title: true, content: true, scope: true, category: true,
            source: true, classification: true, verification: true, status: true, version: true,
            department: { select: { name: true } },
          },
        }),
        db.department.findMany({
          where: { companyId },
          orderBy: { name: 'asc' },
          select: { id: true, name: true },
        }),
        // Which items are semantically indexed (embedding present).
        db.$queryRaw<{ id: string }[]>`SELECT id FROM "KnowledgeItem" WHERE "companyId" = ${companyId} AND "embedding" IS NOT NULL`,
        db.webhook.findMany({
          where: { companyId },
          orderBy: { createdAt: 'desc' },
          select: { id: true, name: true, token: true, isActive: true, secret: true, fireCount: true, lastFiredAt: true, agent: { select: { name: true } } },
        }),
      ])
    : [[], [], [], [], [], [], []];

  const indexed = new Set((indexedRows as { id: string }[]).map((r) => r.id));
  const webhookRows: WebhookRow[] = (webhooks as typeof webhooks).map((w) => ({
    id: w.id, name: w.name, token: w.token, agentName: w.agent?.name ?? null,
    isActive: w.isActive, hasSecret: !!w.secret, fireCount: w.fireCount,
    lastFiredAt: w.lastFiredAt?.toISOString() ?? null,
  }));
  const brainRows: KnowledgeRow[] = (knowledgeItems as typeof knowledgeItems).map((k) => ({
    id: k.id, title: k.title, content: k.content, scope: k.scope,
    departmentName: k.department?.name ?? null, category: k.category,
    source: k.source, classification: k.classification, verification: k.verification,
    status: k.status, version: k.version, indexed: indexed.has(k.id),
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">{tk('title')}</h1>
        <p className="text-sm text-muted-foreground">{tk('subtitle')}</p>
      </div>

      <KnowledgeTabs />

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{en ? 'Company Brain' : 'دماغ الشركة'}</CardTitle>
          <CardDescription>
            {en
              ? 'The approved organizational knowledge your AI employees answer from — with source, scope, classification and version.'
              : 'المعرفة المؤسسية المعتمدة التي يستند إليها موظفوك الرقميون — بمصدرها ونطاقها وسرّيتها وإصدارها.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <CompanyBrainManager
            items={brainRows}
            departments={departments as { id: string; name: string }[]}
            embeddingsOn={isEmbeddingsConfigured()}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{tk('faqTitle')}</CardTitle>
          <CardDescription>{tk('faqDesc')}</CardDescription>
        </CardHeader>
        <CardContent>
          <FaqManager
            items={faqs.map((f) => ({
              id: f.id,
              question: f.question,
              answer: f.answer,
              category: f.category,
            }))}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{tk('triggersTitle')}</CardTitle>
          <CardDescription>{tk('triggersDesc')}</CardDescription>
        </CardHeader>
        <CardContent>
          <TriggerManager
            agents={agents}
            triggers={triggers.map((t) => ({
              id: t.id,
              event: t.event,
              name: t.name,
              isActive: t.isActive,
              fireCount: t.fireCount,
              agentName: t.agent?.name ?? null,
            }))}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{en ? 'Inbound webhooks' : 'ويبهوكات واردة'}</CardTitle>
          <CardDescription>
            {en
              ? 'Let an external system wake an employee with a task by POSTing to a secret URL — an external event source for the Event Engine.'
              : 'دع نظاماً خارجياً يوقظ موظفاً بمهمة عبر إرسال POST إلى رابط سرّي — مصدر أحداث خارجي لمحرّك الأحداث.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <WebhooksManager webhooks={webhookRows} agents={agents as { id: string; name: string }[]} />
        </CardContent>
      </Card>
    </div>
  );
}
