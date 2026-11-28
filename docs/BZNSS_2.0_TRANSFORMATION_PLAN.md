# 🛠️ BZNSS 2.0 — Transformation Plan (Execution)

> تنفيذ §38.9–16 من [`BZNSS_MASTER_PRODUCT_VISION.md`](./BZNSS_MASTER_PRODUCT_VISION.md):
> إعادة تقييم Vercel AI SDK، ADR، خطة تنفيذ مرحلية بـPRs صغيرة، معايير قبول لكل
> مرحلة (مربوطة بسيناريوهات §35)، Database Evolution Plan، Security Model، والقرارات
> التي تحتاج اعتماد المالك. **خطة التنفيذ المرجعية** — تُكمّل [`BZNSS_2.0_RTM.md`](./BZNSS_2.0_RTM.md)
> و [`BZNSS_2.0_TARGET_ARCHITECTURE.md`](./BZNSS_2.0_TARGET_ARCHITECTURE.md)، وترقيم
> مراحلها هنا **يتبع §36 (Phase 0–10)** ويَنسخ الترقيم المبدئي في وثيقة المعمارية.
>
> **لم يُنفَّذ أي كود/حزمة/اختبار مدفوع بعد.** تنتظر هذه الخطة اعتماد القرارات (§7).

---

## 1. إعادة تقييم Vercel AI SDK في ضوء الرؤية الكاملة (§5, §24, §34)

الرؤية الكاملة **تؤكّد** توصية الدراسة ولا تنقضها، مع قيود إضافية حاسمة:

- §24 يطلب **AI Gateway موحّدة** بـ(structured outputs · tool calling · streaming ·
  embeddings · routing · health · retries · circuit breakers · fallback · metering ·
  pricing · prompt caching). Vercel AI SDK يغطّي الطبقة الأدنى (توحيد المزوّدين +
  structured + tools + streaming + embeddings)، بينما تبقى BZNSS مالكة الطبقة
  العليا (routing/metering/pricing/budget — §24 يفرض ألّا تُتجاوز البوّابة).
- §5 + §25 **قيد صارم:** **Direct Provider API بمفاتيحنا/مفاتيح العملاء، وبلا
  Vercel Cloud/AI Gateway المدفوع.** (`@ai-sdk/anthropic`/`@ai-sdk/google`/
  `@ai-sdk/openai` تتصل مباشرة بالمزوّد؛ لا حاجة لخدمة Vercel.)
- §34 **يُبطل اعتبار PoC الصوري السابق مقارنةً نهائية.** الاعتماد مشروط بـPoC **حيّ**
  يقارن المحوّل الحالي بـVercel SDK على Claude وGemini فعليًا (15 اختبارًا).

**الخلاصة:** يبقى الاتجاه: Vercel AI SDK **مرشّحًا خلف `AiProvider`** لطبقة التوحيد،
وBZNSS مالكة الـGateway. **لا اعتماد قبل PoC حيّ + اعتماد القرارات.** البديل القائم
(المحوّلات اليدوية) صالح ويُحتفظ به حتى يُثبت الـSDK تفوّقه.

## 2. ADR — القرارات المعتمدة مبدئيًا (مؤكَّدة بالرؤية)

مؤكَّدة من [`BZNSS_2.0_TARGET_ARCHITECTURE.md §2`](./BZNSS_2.0_TARGET_ARCHITECTURE.md):
ADR-1 ملكية BZNSS · ADR-2 الإبقاء على المحرك خلف AgentRuntime iface · ADR-3 Vercel
AI SDK (Direct) خلف AiProvider بعد PoC · ADR-4 Durable فوق Postgres (+pg-boss/Mastra
تقييمًا) بلا Redis · ADR-5 Tool Gateway + Policy Gate مركزي · ADR-6 Structured
Outputs + Evidence · ADR-7 تفعيل RLS تدريجيًا · ADR-8 أقلّ اعتمادات.

**إضافات تفرضها الرؤية:** ADR-9 **AI Gateway غير قابلة للتجاوز** من أي موديول/Runtime
(§24) · ADR-10 **Entitlements ديناميكية مفصولة عن Feature Flags** وتُنفَّذ من كل
الطبقات (§27) · ADR-11 **Ledger مالي قابل للتدقيق + حجز-ثم-تسوية** لا تحديث رصيد
مباشر (§28) · ADR-12 **Safe Workspaces خلف واجهة**، وClaude Managed/Agent SDK
كـواجهة خلفية اختيارية لا نواة (§22).

## 3. خطة التحقّق الحيّ (§34) — قبل اعتماد أي SDK/هجرة

PoC معزول (`poc/agent-runtime-live/`) يقارن: **Current AiProvider · Vercel AI SDK
Adapter · Claude API فعلي · Gemini API فعلي** عبر 15 اختبارًا (توليد/structured/tools/
streaming/usage/cost/errors/budget/permission/DB record/verify/memory/switching/
activity/recovery). الشروط الإلزامية:
- قاعدة **تطوير/اختبار مستقلة** (لا Production). 
- **ميزانية ≤ $5** للاختبارات الأولى، **لا بدء مدفوع قبل اعتماد الميزانية وتوفير
  المفتاح بأمان** (لا في chat/code/git).
- **تقدير تكلفة مسبق** (أدناه)، ولا أرقام Mock لقياس التكلفة/Latency.
- خطة فرع/نسخ احتياطي/تراجع آمنة؛ **لا تعديل مستودع بعيد دون اعتماد.**

**تقدير تكلفة أوّلي (محافظ):** 15 اختبارًا × (Claude + Gemini) × ~3 جولات أدوات ≈
~90 استدعاء، بمتوسّط ~1–2K توكنز/استدعاء ⇒ عشرات آلاف التوكنز إجمالًا ⇒ تقدير
**< $1** فعليًا؛ سقف الأمان **$5** يغطّي التكرار والتصحيح. (يُحدَّث بأسعار Anthropic/
Google الرسمية وقت التنفيذ — بلا اختراع أسعار.)

## 4. المراحل (ترقيم §36) — PRs صغيرة + معايير قبول (→ §35)

> قاعدة لكل PR: additive · backward-compatible · لا يكسر وحدة قائمة · اختبارات فعلية ·
> خلف feature flag حتى التفعيل لكل مستأجر. **الحدّ الأدنى من الأمان/المحاسبة/الميزانية
> قبل تفعيل أي استقلالية** (§36).

**Phase 0 — Audit & Architecture Baseline** ✅ *(هذه الحزمة)*
- المخرجات: التدقيقات الأربعة · [`RTM`](./BZNSS_2.0_RTM.md) · [`Target Architecture`](./BZNSS_2.0_TARGET_ARCHITECTURE.md) · هذه الخطة · حفظ الرؤية.
- **قبول:** اعتماد المالك للـRTM والقرارات (§7).

**Phase 1 — Reliability · Security · Policy · Verification** *(يغلق الثغرات الحرجة 1–4)*
- PR1: `lib/runtime/AgentRuntime` iface + `CustomAgentRuntime` يلفّ `runToolLoop` (لا تغيير سلوك).
- PR2: **Tool Gateway** غلاف حول `executeTool` — تسجيل موحّد `ActivityEvent` أولًا (pass-through).
- PR3: **Policy Gate حتمي** (tenant/perm/entitlement/spend/approval/data) — تحويل سقف SAR + الإجراءات الحسّاسة من موجِّه نصّي إلى إنفاذ كودي (§19).
- PR4: **Idempotency keys + effect ledger** لأدوات الأثر الجانبي + **read-after-write/postcondition** (§18).
- PR5: **Structured Outputs** على مستوى النموذج + schema validation + فصل نجاح النموذج عن نجاح العملية + Evidence (ID حقيقي).
- PR6: **RLS rollout** عبر `withTenant` على مسارات الأدوات/العامة + توسيع قائمة الجداول (File/Wallet/McpServer/…) + **اختبارات عبر-المستأجر** فعلية.
- PR7: تمرير **كل المسارات** (chat/public/task/Studio/conductor) عبر الـGateway؛ تأمين `/api` authz + أساس تدوير المفتاح (key-id/version).
- **قبول:** §35‑I (موافقة إلزامية يفرضها الـGate رغم عدم طلب النموذج) · §35‑J (رفض وصول عبر-المستأجر في كل المسارات + اختبار آلي أخضر) · جزء §35‑E (إعادة محاولة بلا ازدواج أثر).

**Phase 2 — AI Gateway · Vercel SDK Validation · Live Claude** *(§24, §25)*
- PR1: PoC حيّ (§3) → قرار اعتماد/رفض Vercel SDK.
- PR2: **AI Gateway** غير قابلة للتجاوز (registry + routing + health + retries + circuit breaker + fallback) خلف `AiProvider`.
- PR3: **Claude** — streaming + structured + اختبار اتصال من لوحة الإدارة + إدخال مفتاح آمن (إعدادات أدمن مشفّرة/Secret Manager) + تسلسل سياسة اختيار النموذج (admin→tenant→agent→module→auto) + حصر بالباقة.
- **قبول:** §35‑A (تفعيل Claude وتشغيل موظف فعلي بتكلفة مُسجَّلة) · §35‑L (تبديل Claude↔Gemini مع حفظ الهوية/الذاكرة).

**Phase 3 — Usage Metering · Budget · Initial Entitlements** *(§28, §19)*
- **Usage Ledger** قابل للتدقيق + تكلفة نقدية لكل استدعاء + **حجز-ثم-تسوية** + Usage Event كامل الحقول + أساس Entitlement checks في الـGateway.
- **قبول:** §35‑G (رفض تجاوز حدّ الباقة قبل التنفيذ) · جزء §35‑H.

**Phase 4 — Durable Execution · Memory · Skills · Scheduler · MCP** *(§11,§12,§13,§15,§14)*
- Step durability + `ExecutionStep`/Outbox (+تقييم pg-boss/Mastra) · طبقات الذاكرة + scoped retrieval + عتبة + **تجريد embeddings + خطة re-embed** · Skills/Tool Registry غنيّ · ترميم الجدولة · **MCP Server** + تعقيم نتائج MCP.
- **قبول:** §35‑D (تقرير مجدول يُنفَّذ ويُحفظ) · §35‑E كامل (تعطّل Worker بلا ازدواج أثر مؤكَّد).

**Phase 5 — HR Agent · Workforce · Organization** *(§7, §8)*
- فصل HR عن Conductor (provisioning مشترك) · **Job Proposal** مُصدَّر + دورة Need→…→Activation + اعتماد مرتبط بالإصدار · نماذج Org + منع الحلقات + **AgentProfileVersion**.
- **قبول:** §35‑B (مناقشة HR → اعتماد → موظف حقيقي في الهيكل، بلا اختلاق).

**Phase 6 — Agent Inbox · Communication · Business Modules · Deliverables** *(§17,§20,§21)*
- **توحيد خدمات الأعمال** (خدمة واحدة للطلب/العميل يستدعيها البشر والوكيل) + نشر الأحداث من كل المسارات + أدوات كتابة للوكيل للموديولات (قراءة-فقط اليوم) · Agent Inbox + قنوات داخلية · **نموذج Artifact عام** + مراكز المخرجات + ربط R2.
- **قبول:** §35‑C (موظف مبيعات يحفظ عملاء/فرص حقيقية + تقرير محفوظ) · §35‑F (تفويض يظهر في السجل والمهمة الأصلية).

**Phase 7 — Goals & Advanced Autonomous Operations** *(§16, §10)*
- **Goal Engine** (owner/KPIs/budget/review/stop) + نمط Goal-driven + ميزانية الأم+الفروع + منع التفويض الدائري.
- **قبول:** هدف بمقياس وموعد يقود مهامًا ويتوقّف عند الميزانية/الشرط.

**Phase 8 — Entitlement Engine · Credits · Billing · Payments · FinOps** *(§27,§28,§29,§30)*
- محرّك استحقاقات ديناميكي (أدمن ينشئ/يعدّل بلا كود) + Plan Versioning · **Credits** أول-الدرجة + سياسة تحويل أرصدة معتمدة · **Pricing Center** (تكلفة لكل نموذج/ربحية) · تجربة فوترة العميل + استئناف عند النفاد · تفعيل Tap.
- **قبول:** §35‑H (نفاد الرصيد → إيقاف وفق السياسة → شراء → استئناف).

**Phase 9 — Interactive Command Center & Performance** *(§23, §33)*
- Virtual Office (2D/Isometric) + Org Chart + Radar (SSE + snapshot + replay) + Performance Center بأرقام حقيقية · Observability (traces/metrics/evals/KPIs).
- **قبول:** §35‑K (تشغيل موظف فعلي → حالته الحقيقية في المكتب/الهيكل/الرادار + نتائج/تكاليف فعلية).

**Phase 10 — Safe Workspaces · Security Hardening · Load Testing · Prod Readiness** *(§22, §31)*
- Safe Execution Workspaces خلف واجهة (sandbox/حدود موارد/عزل) · تصليب أمني (تدوير مفتاح/egress/retention/export-deletion) · اختبار حمل · Runbook إنتاج.

> **Vertical Slice مبكّر (§36):** أصغر مسار من Phase 1→2 يُمكّن **تجربة Claude مع
> موظف حقيقي في بيئة اختبار** (Policy Gate + Structured Output + تفعيل Claude +
> تشغيل مهمة واحدة مُتحقَّقة) — قبل اكتمال بقية المراحل.

## 5. Database Evolution Plan (additive, backward-compatible)

تفصيل النماذج في [`Target Architecture §4`](./BZNSS_2.0_TARGET_ARCHITECTURE.md). التسلسل:
- **Ph1:** `idempotency_key`/effect-ledger · توسيع `ActivityEvent` (cost/outcome/evidence) + سطح قراءة · توسيع قائمة RLS.
- **Ph3:** `UsageEvent` ledger (كل الحقول §28) · حقول حجز/تسوية على المحفظة/البنك.
- **Ph4:** `Execution`/`ExecutionStep`/`EventOutbox` · توسيع `AgentMemory` (scope/provenance/modelId/dims/version) + `KnowledgeDoc` · إثراء `Tool`/`Skill` + `CapabilityGrant`.
- **Ph5:** `Department`/`Team`/`JobPosition` · `JobProposal`(+versions) · `AgentProfileVersion` · توسيع `Agent` (owner/budgetSar/expiresAt/workingSchedule/executionLimits/version).
- **Ph6:** `Channel`/`Thread`/`Message`/`Mention` · `Artifact`(storage/mime/size/version/checksum/verification/approval).
- **Ph7:** `Goal`/`Objective` + ربط Task.
- **Ph8:** `Plan`(versioned)/`Entitlement`/`Credit`/`CreditLedger`/`PricingVersion`/`ModelPrice`.
- **قواعد:** nullable-first · لا migration هدّامة · dual-write ثم read ثم deprecate (AuditLog/TimelineEvent→ActivityEvent) · ترقية `Task.triggerType`→enum.

## 6. Security Model (§31)

- **الوضعية:** العزل التطبيقي (`where:{companyId}`) يبقى الطبقة الأولى؛ **Policy Gate
  هو حدّ الإنفاذ المعتمد**؛ **RLS دفاع-في-العمق** يُفعَّل تدريجيًا (permissive→
  deny-by-default بعد تعميم `withTenant`)، مع تغطية الجداول الناقصة.
- **الأسرار:** key-id/version + تدوير بلا كسر (إعادة تشفير تدريجية)؛ فصل مفاتيح
  BYOK/MCP/القنوات مستقبلًا؛ **لا مفتاح في chat/code/git** (§25).
- **حقن الأوامر:** إبقاء allowlist العام الصارم؛ **تعقيم/تأطير نتائج MCP ونصّ المهام
  المفوَّضة** قبل حقنها في حلقة وكيل مميّز.
- **الحدود:** rate limiting **دائم** (لا per-process)؛ تغطية `/api` بـauthz صريح؛
  egress controls للـsandboxes.
- **الاختبار:** **اختبارات عبر-المستأجر إلزامية** على الأدوات/الذاكرة/التخزين/المحفظة/
  MCP؛ لا اعتماد على `where:{companyId}` وحده كدليل.
- **البيانات:** Tenant Export/Deletion/Retention؛ مراجعة **سيادة البيانات** عند
  إرسالها لمزودي النماذج (قرار §7). **لا ادّعاء امتثال قبل التحقّق.**

## 7. القرارات التي تحتاج اعتمادك (§38.16) — تسبق أي تنفيذ

1. **البيئة:** (أ) تهيئة git هنا + فرع `bznss-2.0` + النشر عبر Coolify، أم (ب)
   توفير قاعدة Postgres تطويرية + مفاتيح لتشغيل migrations/الاختبارات؟ (الأفضل: كلاهما.)
2. **وضعية العزل:** الالتزام بـRLS deny-by-default (هدفًا) مع Policy Gate كحدّ إنفاذ،
   أم الاكتفاء بالتطبيقي + Gate؟
3. **الاقتصاد:** تقديم **Credits** أول-الدرجة الآن + إنفاذ ميزانيات نقدية، + **سياسة
   تحويل أرصدة التوكنز الحالية** (لا تحويل بلا اعتماد §28).
4. **الاستقلالية:** اعتماد مستويات L0–L4 (واجهة سياسات).
5. **Claude:** طريقة إدخال المفتاح الآمنة (إعدادات أدمن مشفّرة مقابل Secret Manager/env)
   + النماذج المسموحة لكل باقة.
6. **PoC الحيّ:** اعتماد **ميزانية ≤ $5** + توفير المفتاح بأمان لبدء الاختبارات المدفوعة.
7. **البنية المعمّرة:** السماح بـ**pg-boss** أم الاكتفاء بـPostgres-Outbox؟
8. **go-live للتخزين/الدفع:** توفير `R2_*` و`TAP_SECRET_KEY` (بيئة اختبار) لتفعيل
   الملفات/الفواتير.
9. **سيادة البيانات:** أي قيود على إرسال البيانات لمزوّدي النماذج (الموقع/التخزين)؟
10. **التسلسل:** إقرار ترتيب مراحل §36 أعلاه (أو تعديله).

> بعد اعتماد (1) و(6) تحديدًا، يبدأ **Vertical Slice** (Claude + موظف حقيقي في بيئة
> اختبار) ضمن Phase 1→2 — دون انتظار بقية المراحل.

---

## 8. مُلحق المراجعة المعمارية المستقلّة (Independent Review Addendum — 2026-11-28)

دمج ملاحظات المراجعة التسع في العمل الجاري، دون إعادة تخطيط ودون إلغاء أعمال سليمة.

**R1 — اتساق الوثائق:** ✅ حُدِّث [`Target Architecture`](./BZNSS_2.0_TARGET_ARCHITECTURE.md)
ليغطّي §1–38، ويواءم ترقيم المراحل هنا (§36)، ويزيل إشارة «انتهاء الرؤية عند §18»
والترقيم القديم وأي توجيه يعارض منع النشر الإنتاجي، ويغطّي Entitlements/Billing/FinOps/
Integration Gateway/Command Center/Safe Workspaces. (لا وثيقة مكرّرة.)

**R2 — أساس مالي مبكّر (قبل أوّل استدعاء حيّ، يُنقل إلى Phase 2):** يُوفَّر **حدٌّ أدنى
حقيقي قابل للتوسّع (لا مؤقّت للرمي):** `ModelPrice` + **Versioned Reference Pricing**
(تكلفة مرجعية للمزوّد حتى مع الرصيد الترويجي) · **Usage Metering** + **Auditable Usage
Ledger** (`UsageEvent` كامل الحقول §28) · **Budget Guard** + **Reservation** +
**Settlement** + **Idempotency** · سقوف **per-run + per-experiment ($5)** تحتسب
التكرار والمحاولات والفشل القابل للفوترة. (ينمو لاحقًا إلى Credits/FinOps الكامل في Phase 8.)

**R3 — Integration Gateway (§26):** تُضاف PRs صريحة، أساسها في **Phase 3–4**: Integration
Registry · Credential Management · Capabilities · Module/Plan Availability · Permissions
· Pricing · Usage Metering · Budget Enforcement · Connection Tests · Request/Response
Validation · Audit · Rate Limits. **تتشارك خدمات الصلاحيات/المحاسبة/الاعتمادات مع
Control Plane/AI Gateway (لا تكرار).** كل استدعاء خارجي مدفوع **قابل للمحاسبة**.

**R4 — قدرات عملية مبكّرة (Phase 4–6، منفصلة عن Safe Workspaces):** Web Search · **Safe
Web Fetch (SSRF-guarded)** · Source Extraction · References/Provenance · Report/Basic
Document/Spreadsheet Generation · Artifact Persistence · Approved External Comms —
عبر Search APIs/MCP معتمدين (لا متصفّح كامل، لا تصفّح غير مقيّد، لا تجاوز SSRF)، وكلّها
تخضع للسياسات/الصلاحيات/التكلفة/العزل/تحقّق النتائج. **Browser Automation/Computer Use/
General Code Execution → Safe Workspaces لاحقًا (Phase 10).**
**قاعدة تبعية مُلزِمة:** لا تعتمد Acceptance Criteria لأي مرحلة على قدرة مؤجّلة لمرحلة
لاحقة — تُعاد مواءمة التبعيات وفق ذلك.

**R5 — RTM تتبّع كامل:** معرّفات ثابتة + أعمدة (Source §/Evidence/Target Phase/PR/
Acceptance/Test IDs/Dependencies/Status/Verification)، وتشمل §34 و§35، وتفصل **حالة
الموديول عن Agent-readiness**. التفاصيل في [`RTM §0`](./BZNSS_2.0_RTM.md). Unit tests
وحدها ليست دليل E2E.

**R6 — الأمن:** RLS **deny-by-default هدفًا** بترحيل آمن واختبارات فعلية دون تعطيل؛
المحتوى الخارجي غير موثوق والصلاحيات حتمية قبل أي عملية (التعقيم النصّي غير كافٍ)؛
**Data Egress + Provider Restrictions لكل مستأجر**؛ الموافقات تطابق هوية/معاملات/إصدار
العملية مع **إعادة فحص الصلاحيات والميزانية عند التنفيذ**. (مُدمَج في [`Target Arch §4`](./BZNSS_2.0_TARGET_ARCHITECTURE.md).)

**R7 — التنفيذ المُعمَّر:** الإبقاء على محرك BZNSS؛ **Outbox وJob Queue مسؤوليتان
مختلفتان متكاملتان لا بديلان** (Outbox: نشر حدث موثوق في نفس المعاملة؛ Queue: تنفيذ/
إعادة محاولة)؛ **pg-boss يُقيَّم عند الحاجة** بمبرّر، بلا تعقيد/مكتبات بلا داعٍ.

**R8 — بوّابات جاهزية Phase 10 (الإنتاج):** معايير قبول صريحة (الجاهزية ≠ نجاح Build):
Cross-tenant isolation · Load/Concurrency testing · Worker crash recovery · Backup/
Restore · Secrets management · Data retention · Billing reconciliation · Sandbox
isolation · Regression testing · Monitoring/Incident response · Rollback procedures.

**R9 — الاستمرار:** يتواصل التنفيذ المعتمد (بدأ بـPR-A)؛ لا إعادة كتابة · لا اعتماد
Framework/ترحيل Runtime إنتاجي قبل الاختبارات · لا نشر إنتاجي · كل متطلبات الرؤية تبقى إلزامية.

### تعديل محتوى المراحل بناءً على المراجعة
- **Phase 2** يشمل الآن **الأساس المالي المبكّر (R2)** قبل أوّل استدعاء حيّ.
- **Phase 3–4** يضيفان **Integration Gateway (R3)**.
- **Phase 4–6** يضيفان **القدرات العملية المبكّرة (R4)**.
- **Phase 10** يكتسب **بوّابات الجاهزية الإنتاجية الصريحة (R8)**.
- تُعاد مواءمة كل Acceptance Criteria كي لا تعتمد على قدرة مؤجّلة (R4).
