# 🏛️ BZNSS 2.0 — المعمارية المستهدفة (Target Architecture)

> **الاستجابة المعمارية الحاكمة** لوثيقة [`BZNSS_MASTER_PRODUCT_VISION.md`](./BZNSS_MASTER_PRODUCT_VISION.md)
> (الأقسام **1–38 كاملةً**). تُقرأ مع [`BZNSS_2.0_RTM.md`](./BZNSS_2.0_RTM.md)
> (التتبّع) و [`BZNSS_2.0_TRANSFORMATION_PLAN.md`](./BZNSS_2.0_TRANSFORMATION_PLAN.md)
> (المراحل والـPRs — **هي المرجع الوحيد لترقيم المراحل Phase 0–10 وفق §36**) و
> [`BZNSS_2.0_EXECUTION_KICKOFF.md`](./BZNSS_2.0_EXECUTION_KICKOFF.md) (القرارات/البيئة).
>
> هذه الوثيقة = **الطبقات + قرارات ADR + دلتا البيانات + نموذج الأمن**. تفاصيل المراحل
> لا تُكرَّر هنا (مصدرها Transformation Plan) منعًا للتعارض (§37).
> **لا إعادة بناء شاملة · لا تسليم ملكية لإطار · لا نشر إنتاجي غير معتمد.**
> آخر مواءمة: 2026-11-28 (بعد الرؤية الكاملة + المراجعة المستقلة).

---

## 0. المبادئ الحاكمة (§6)
ترميم وتوسعة تدريجية · بذرة-قبل-الميزة · additive/backward-compatible ·
برمجة تقليدية افتراضًا وLLM عند الحاجة فقط · idempotency · auditable · evidence-based
· أقلّ اعتمادات مبرّرة · TDD · **لا نشر إنتاجي ولا دمج تلقائي دون اعتماد صريح** ·
الموثوقية والأمن قبل أي توسّع أو استقلالية.

## 1. قرارات ADR
- **ADR-1 ملكية BZNSS:** مصدر الحقيقة لكل ما في §4 من الرؤية؛ الإطار = مكوّن تنفيذ خلف واجهة.
- **ADR-2 Runtime:** الإبقاء على المحرك المخصّص + ترميمه خلف **`AgentRuntime` iface** رفيعة؛ تنفيذ افتراضي يلفّ `runToolLoop`. لا عدّة Runtimes.
- **ADR-3 طبقة المزوّد:** **Vercel AI SDK باتصال مباشر فقط** خلف `AiProvider` بعد **PoC حيّ** — **بلا Vercel Cloud/AI Gateway المدفوع**؛ المحوّلات اليدوية تبقى صالحة. لا تعطيل أي مزوّد.
- **ADR-4 التنفيذ المُعمَّر:** فوق Postgres القائم. **Transactional Outbox وJob Queue مسؤوليتان مختلفتان ومتكاملتان لا بديلان** (Outbox = نشر حدث موثوق في نفس المعاملة؛ Queue = تنفيذ/إعادة محاولة بعامل). **pg-boss يُقيَّم عند الحاجة** كمكتبة طابور فوق Postgres (بمبرّر). **لا Redis بلا حاجة مثبتة.**
- **ADR-5 الإنفاذ المركزي:** `executeTool` → خطّ أنابيب: `Policy Gate → Budget/Entitlement → Approval → Credential Broker → Business Service/MCP → Verify → Meter → Audit`. كل المسارات تمرّ عبره (chat/public/task/Studio/MCP/delegation).
- **ADR-6 المخرجات المهيكلة + الدليل:** structured outputs + schema validation + postcondition/read-after-write + **فصل نجاح النموذج عن نجاح العملية** + إتمام قائم على ID حقيقي.
- **ADR-7 العزل:** RLS **deny-by-default هدفًا نهائيًا** عبر ترحيل آمن (permissive→deny) + اختبارات عبر-مستأجر، دون تعطيل النظام الحالي؛ التطبيقي يبقى الطبقة الأولى؛ الـGate يحقن النطاق.
- **ADR-8 الاعتمادات:** أقلّ مبرّر؛ الإضافة في فرع معزول بعد تحقّق الاسم/الإصدار/الترخيص/الأمن/التوافق.
- **ADR-9 AI Gateway غير قابلة للتجاوز** من أي موديول/Runtime (§24).
- **ADR-10 Entitlements ديناميكية** مفصولة عن Feature Flags وتُنفَّذ من كل الطبقات (§27).
- **ADR-11 محاسبة قابلة للتدقيق:** Ledger + **حجز-ثم-تسوية**، لا تحديث رصيد مباشر؛ تكلفة مرجعية للمزوّد حتى مع الرصيد الترويجي (§28).
- **ADR-12 Safe Workspaces خلف واجهة**؛ Claude Managed/Agent SDK واجهة خلفية اختيارية لا نواة (§22).
- **ADR-13 Integration Gateway** منفصلة منطقيًا عن AI Gateway، تتشارك خدمات الصلاحيات/المحاسبة/الاعتمادات (§26).

## 2. الطبقات المستهدفة (تعيين §1–38 → المستودع)

```
UX (§23 + لوحات التحكم):
  Command Center (Virtual Office · Org Chart · Radar · Performance · Real-time State)
  · Owner Console · Admin Console · Agent Inbox/Workspace (§17) · Approval Center (§19)
  · Deliverables/Reports/Docs/Media/Knowledge centers (§21)
───────────────────────────────────────────────────────────────────────────
Agent Operating Engine (§9/10/16):  AgentRuntime (ADR-2)
  Harness · Session/Context · Goal Engine · Task Engine · Delegation ·
  Multi-agent Collaboration/Handoffs · Execution State · Checkpoints · Durable Exec
───────────────────────────────────────────────────────────────────────────
Control Plane (§18/19/31):  lib/runtime/* + lib/control/* (يلفّ executeTool)
  Policy Gate (✅ PR-A) · Budget/Entitlement Guard · Approval (مطابقة هوية/معاملات/
  إصدار + إعادة فحص عند التنفيذ) · Credential Broker · Verification/Evidence ·
  Unified Audit (ActivityEvent)
───────────────────────────────────────────────────────────────────────────
Intelligence Gateway (§24)   │ Integration Gateway (§26)  │ Memory & Company Brain (§12)
 AiProvider + Vercel SDK      │  Integration Registry +     │  layers + scoped RAG +
 (Direct) + Model Router +    │  credentials + capabilities │  thresholds + provenance
 Capability Negotiation +     │  + metering + budget +      │  + versioning + embeddings
 health/retry/circuit/fallback│  rate-limit + audit (shares │  abstraction + re-embed
 + Pricing/Metering           │  Control-Plane services)    │
───────────────────────────────────────────────────────────────────────────
Durable Execution & Jobs (§11):  Execution/ExecutionStep + Transactional Outbox
  + Job Queue (Outbox≠Queue; pg-boss عند الحاجة) + leases/fencing/reconciliation
───────────────────────────────────────────────────────────────────────────
Scheduler & Event Engine (§15)  ·  Skills Registry + Tool Registry (§13)
  ·  MCP Client + MCP Server (§14, حدود غير موثوقة + SSRF)
───────────────────────────────────────────────────────────────────────────
Org & Workforce (§7) + Native HR Agent (§8):  Dept/Team/Position/Manager +
  Agent Profile (versioned) + Job Proposal + Recruitment Lifecycle + loop-prevention
───────────────────────────────────────────────────────────────────────────
Economy (§27/28/29/30):  Entitlement Engine · AI Credits · Usage Ledger ·
  Pricing Catalog (versioned, per-model) · Wallet (حالي، مُدقَّق) · FinOps/Pricing Center
───────────────────────────────────────────────────────────────────────────
Practical Capabilities (§ مراجعة-4):  Web Search · Safe Web Fetch (SSRF-guarded) ·
  Source Extraction/Provenance · Report/Doc/Spreadsheet Generation · Artifact
  Persistence · Approved External Comms   [منفصلة عن Safe Workspaces المتقدّمة]
───────────────────────────────────────────────────────────────────────────
Safe Execution Workspaces (§22, لاحقة):  sandbox معزول + حدود موارد + egress
───────────────────────────────────────────────────────────────────────────
Domain Services (الحقيقة البرمجية) + Prisma/Postgres (+pgvector/HNSW)
  البشر والوكلاء وAPI وMCP والمهام المجدولة ينفّذون عبر نفس الخدمة والقواعد
```

**مبادئ تعيين:** لا وصول عام للوكلاء إلى DB (Domain Services فقط) · MCP/المحتوى الخارجي
غير موثوق افتراضيًا · HR وConductor منفصلان (provisioning مشترك) · HR لا يصعّد امتيازاته ·
AI Gateway وIntegration Gateway غير قابلتين للتجاوز.

## 3. دلتا نموذج البيانات (additive, nullable-first) — تسلسلها في Transformation Plan §5
- **Control/Reliability:** `idempotency_key` + effect-ledger · توسيع `ActivityEvent` (cost/outcome/evidenceRefs) + سطح قراءة · توسيع قائمة RLS للجداول الناقصة.
- **Economy مبكّرًا (مع Phase 2):** `ModelPrice`/`PricingVersion` (per-model, versioned reference) · `UsageEvent` ledger (كل الحقول §28) · حجز/تسوية على الرصيد.
- **Durable:** `Execution`/`ExecutionStep`/`EventOutbox`.
- **Memory:** توسيع `AgentMemory` (scope/provenance/modelId/dims/version) + `KnowledgeDoc`.
- **Skills/Tools:** إثراء `Tool`/`Skill` + `CapabilityGrant`.
- **Org/HR:** `Department`/`Team`/`JobPosition` · `JobProposal`(+versions) · `AgentProfileVersion` · توسيع `Agent` (owner/budgetSar/expiresAt/workingSchedule/executionLimits/version/revokedAt).
- **Comms/Deliverables:** `Channel`/`Thread`/`Message`/`Mention` · **`Artifact`** (storage/mime/size/version/checksum/verification/approval + ربط Run/Task/Goal).
- **Goals:** `Goal`/`Objective` + ربط Task.
- **Economy كامل:** `Entitlement`/`FeatureRegistry`/`Plan`(versioned)/`Credit`/`CreditLedger`.
- **Integrations:** `IntegrationProvider`/`IntegrationCredential`/`IntegrationUsage`.
- القواعد: لا migration هدّامة · dual-write ثم read ثم deprecate (AuditLog/TimelineEvent→ActivityEvent) · ترقية `Task.triggerType`→enum.

## 4. نموذج الأمن (§31 + مراجعة-6)
- **العزل:** تطبيقي (`where:{companyId}`) طبقة أولى؛ **Policy Gate حدّ الإنفاذ** (✅ PR-A)؛ **RLS deny-by-default هدفًا** عبر ترحيل آمن + تغطية الجداول الناقصة (File/Wallet/McpServer/Channel/User/Company) + **اختبارات عبر-مستأجر إلزامية** قبل تفعيله في الإنتاج.
- **الأسرار:** key-id/version + تدوير بلا كسر؛ لا مفتاح في chat/code/git/frontend/logs.
- **المحتوى الخارجي غير موثوق:** MCP/الوثائق المسترجَعة/نصّ المهام المفوَّضة/رسائل A2A **لا تمنح صلاحيات ولا تتجاوز السياسة**؛ **الصلاحيات الحتمية قبل أي عملية** — التعقيم النصّي ليس دفاعًا كافيًا.
- **الموافقات:** مرتبطة بهوية العملية ومعاملاتها **وإصدارها**، مع **إعادة فحص الصلاحيات والميزانية عند التنفيذ** (لا يكفي الفحص وقت الطلب).
- **Data Egress/Provider Restrictions:** سياسات **قابلة للتخصيص لكل مستأجر** (أي مزوّد/موقع مسموح).
- **الحدود:** rate limiting دائم؛ تغطية `/api` بـauthz؛ egress للـsandboxes.
- **البيانات:** Export/Deletion/Retention؛ لا ادّعاء امتثال قبل التحقّق.

> تفاصيل المراحل، معايير القبول (مربوطة بسيناريوهات §35)، خطة التحقّق الحيّ، بوّابات
> جاهزية Phase 10، والقرارات — في [`BZNSS_2.0_TRANSFORMATION_PLAN.md`](./BZNSS_2.0_TRANSFORMATION_PLAN.md)
> و [`BZNSS_2.0_EXECUTION_KICKOFF.md`](./BZNSS_2.0_EXECUTION_KICKOFF.md).
