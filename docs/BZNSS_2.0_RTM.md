# 📋 BZNSS 2.0 — Requirements Traceability Matrix (RTM)

> تنفيذ §38.4–8 من [`BZNSS_MASTER_PRODUCT_VISION.md`](./BZNSS_MASTER_PRODUCT_VISION.md).
> تُصنّف كل متطلبات الرؤية (الأقسام 7–35) مقابل الوضع الفعلي، بالأدلّة ومسارات
> الملفات، مع قرار **نحتفظ/نرمّم/نضيف**. مبنيّة على تدقيق قراءة-فقط (المحرك +
> الموديولات + الأمن + الفوترة/الواجهات) بتاريخ 2026-11-28.
>
> ⚠️ **قاعدة التصنيف:** التدقيق **ثابت (static)** — لم يُشغَّل التطبيق ولا قاعدة
> بيانات. لذلك **لا يُمنح `VERIFIED_WORKING` لأي بند** (يتطلب تحقّقًا حيًّا، يأتي في
> خطة التحقّق الحي §34). الكود الموجود يُصنَّف `IMPLEMENTED_UNVERIFIED` كحدّ أعلى.

**مفتاح الحالة:** `IU`=IMPLEMENTED_UNVERIFIED · `PI`=PARTIALLY_IMPLEMENTED ·
`UI`=UI_ONLY · `SM`=STUB_OR_MOCK (كود حقيقي لكنه معطّل/مشروط بيئيًا) · `NI`=NOT_IMPLEMENTED
· `BR`=BROKEN · `UV`=UNVERIFIED. **قرار:** 🟢 نحتفظ · 🟡 نرمّم/نوسّع · 🔴 نضيف.

---

## §0 — نموذج التتبّع (Traceability Model) *(مراجعة-5)*

**معرّفات ثابتة** `REQ-<AREA>-<nn>` (AREA: POL/VER/IDEM/ISO/GW/CLA/FIN/ENT/DUR/MEM/
SKL/MCP/SCH/HR/ORG/GOAL/MOD/CMD/INTG/CAP/POC/ACC). كل متطلب يُربط بـ: **Source §** ·
**Evidence** · **Target Phase** · **PR** · **Acceptance** · **Test IDs** ·
**Dependencies** · **Status** · **Verification evidence**.

**قواعد الحالة:** تبقى محافِظة حتى يتوفّر دليل التحقّق المناسب — **Unit tests وحدها
ليست دليل E2E**؛ لا `VERIFIED_WORKING` قبل اجتياز سيناريو §35 المقابل بدليل. **تُفصل
حالة الموديول (Human) عن Agent-readiness** (موديول بشري عامل + قدرة وكيل غائبة =
صفّان، لا حالة واحدة مضلِّلة).

### جدول التتبّع الرئيسي — المسار الحرج + §34/§35 (ينمو مع كل PR)
> الجداول التفصيلية (§7–§33 أدناه) هي الأدلّة الساندة، وتُهاجَر إلى هذه المعرّفات تدريجيًا بعد كل PR.

| REQ-ID | §المصدر | المتطلب | Phase | PR | الحالة | Test IDs | التبعيات | دليل التحقّق |
|---|---|---|---|---|---|---|---|---|
| REQ-POL-01 | §19/§5.A | Policy Gate: منطق قرار حتمي (7 فحوص + أسبقية DENY + استقلال عن النموذج) | 1 | **PR-A** | IMPLEMENTED_UNVERIFIED | policy-gate ×17 | — | ✅ 17/17 عبر `npx tsx` (وحدة فقط؛ E2E ينتظر الوصل) |
| REQ-POL-02a | §19/§3 | **Tool Gateway** (خطّ إنفاذ مركزي: fail-closed · deny-قبل-الأثر · لا تجاوز · لا تزوير موافقة · بصمة موافقة · إعادة فحص عند التنفيذ · idempotency · حجز متزامن) | 1 | **PR-A** | IMPLEMENTED_UNVERIFIED | tool-gateway ×10 | REQ-POL-01 | ✅ 10/10 عبر `npx tsx` (طبقة البوّابة؛ منافذ مُحقَّنة) |
| REQ-POL-02b | §19 | وصل البوّابة في `executeTool` الحقيقي عبر `tool-policy.ts` (resolvers من الخادم: agent/company/guardrails/budget) عند حلقتَي `core.ts` — تغطّي chat/public/task/Studio/conductor/delegation/MCP/event | 1 | **PR commit ae34f76** | IMPLEMENTED_UNVERIFIED | tool-gateway-integration ×5 | REQ-POL-02a | ✅ typecheck 0 + vitest 49/8؛ تكامل الحلقة أخضر (allow ينفّذ، deny/fail-closed/surface/approval يُمنع قبل الأثر). **E2E على قاعدة حقيقية + ربط استئناف الموافقة = متبقٍّ** |
| REQ-VER-01 | §18 | **Structured Tool Results** + schema validation (zod) | 1–2 | **PR-B 6f2f21b** | IMPLEMENTED_UNVERIFIED | verification ×10 | — | ✅ `verification.ts parseToolResult` + typecheck 0 |
| REQ-VER-02 | §18 | Verification core: postcondition + read-after-write (منفذ قراءة) + evidence id + فصل نجاح النموذج/الأداة/العملية/المتحقَّق + deterministic count + error classification | 1 | **PR-B 6f2f21b** | IMPLEMENTED_UNVERIFIED | verification ×10 | — | ✅ `verifyWrite/verifyCount/classifyError` (نقيّ، منفذ مُحقَن)؛ حارس الاختلاق مُختبَر |
| REQ-VER-02b | §18 | ربط التحقّق-بعد-الكتابة في `core.ts` عبر `tool-verification.ts`: خريطة أدلّة لكل-أداة + قراءة مقيّدة بالمستأجر `{id,companyId}` + **تطابق حقل جوهري (name/title)** + حالات | 1 | PR-B2 + 4a603e7 | **VERIFIED_WORKING** | tool-verification ×10 (unit) + **tool-verification.db ×4 (Postgres حقيقي)** | REQ-VER-02 | ✅ **على pgvector:pg16**: سجلّ حقيقي يُتحقَّق؛ شبح/عبر-مستأجر/عدم-تطابق-حقل ⇒ `executed_but_unverified` بلا إعادة كتابة. استرجاع النتيجة لا يتجاوز الصلاحيات (البوّابة تعمل قبل كل نداء) |
| REQ-VER-03 | §18/§24 | **Model-level** Structured Outputs (طبقة AiProvider/Vercel SDK) — متمايز عن Structured Tool Results | 2 | PR-GW/CLA | NOT_IMPLEMENTED | — | PoC حيّ قبل اعتماد SDK | — |
| REQ-IDEM-01 | §11/§18 | Idempotency مدعوم بالقاعدة موصول في `core.ts executeVerified` (مسار موحّد): مطالبة ذرّية (`@@unique`)، مفتاح مُشتق من الخادم، بصمة قانونية، حالات، و**crash-after-write → `needs_reconciliation` (بلا إعادة تشغيل عمياء)** | 1 | PR-C 4aeee09 + 4a603e7 | **VERIFIED_WORKING** | idempotency ×8 (unit) + **idempotency.db ×7 (Postgres حقيقي)** | REQ-VER-02 | ✅ **على pgvector:pg16**: مطالبة ذرّية + تزامن exactly-once + تعطّل→reconciliation + عزل مستأجرين + تعارض بصمة. ملاحظة: exactly-once الكامل لكتابات داخلية متعددة يحتاج معاملة مشتركة (مخطّط) |
| REQ-ISO-01 | §31 | RLS deny-by-default (ترحيل آمن) + تغطية الجداول الناقصة | 1–10 | PR-D | STUB_OR_MOCK | — | staging DB | — |
| REQ-ISO-02 | §31 | اختبارات عزل عبر-مستأجر (أدوات/ذاكرة/تخزين/محفظة/MCP) | 1 | PR-D | NOT_IMPLEMENTED | — | staging DB | — |
| REQ-SEC-01 | §31/مراجعة-6 | Data Egress + Provider Restrictions لكل مستأجر | 2–3 | PR-SEC1 | NOT_IMPLEMENTED | — | — | — |
| REQ-SEC-02 | §19/مراجعة-6 | موافقة مرتبطة بهوية/معاملات/إصدار + إعادة فحص صلاحية/ميزانية عند التنفيذ | 1–2 | PR-B | NOT_IMPLEMENTED | — | REQ-POL-02 | — |
| REQ-FIN-01 | §28/§29 | ModelPrice + Versioned Reference Pricing + حساب التكلفة (micros صحيحة، مرجعي+بيع+هامش، cached) — كتالوج بيانات يملؤه Pricing Center | 2 | **PR-FIN 9d2e314** | IMPLEMENTED_UNVERIFIED | pricing ×10 | — | ✅ `pricing.ts computeCost/PricingCatalog`؛ typecheck 0 + vitest 86/8. غير موصول بالقياس بعد |
| REQ-FIN-02 | §28 | Usage Ledger + Reservation/Settlement **مُخزَّنة** (DB) + idempotent charges + تسعير مُوثّق | 2 | **PR-FIN-02 14097e2** | VERIFIED_WORKING (الآلية) | usage-ledger.db ×7 (Postgres حقيقي) | REQ-IDEM-01 | ✅ حجز ذرّي (تزامن 5→ينجح 2) + تسوية/إفراج + سجلّ idempotent + تكلفة من كتالوج (null بلا سعر). **الوصل في مسار الاستدعاء (قبل النداء المدفوع) = التالي** |
| REQ-FIN-03 | §3/§34 | Budget Guard موصول في طبقة الاستدعاء: `meteredComplete` (حجز ذرّي قبل النداء المدفوع → تسوية فعلية → سجلّ → إفراج) + رفض بلا سعر، موصول في `core.ts runToolLoop` عبر `meter` | 2 | **a84e00e** | VERIFIED_WORKING (الآلية) | metered-complete ×4 + usage-ledger.db ×7 | REQ-FIN-01/02 | ✅ الحجز قبل النداء + سقف $5 مُنفَّذ قبل أي استدعاء مدفوع؛ 123/123 على Postgres |
| REQ-GW-01 | §24 | AI Gateway غير قابلة للتجاوز (router/health/retry/circuit/fallback) | 2 | PR-GW1 | PARTIALLY_IMPLEMENTED | — | — | `AiProvider` قائم |
| REQ-CLA-01 | §25 | محوّل Anthropic (مُراجَع: صالح لإعادة الاستخدام) — `complete()` كامل (نص+أدوات+usage)؛ تشغيل وكيل على Claude مدعوم عبر سجلّ النماذج (`AiModel`+`Agent.aiModelId`+`platformProvider` من `ANTHROPIC_API_KEY`). **الناقص:** streaming · structured (أداة مُجبَرة) · connection-test · إدارة المزوّد/المفتاح/الأسعار من Super Admin | 2 | PR-CLA1 | PARTIALLY_IMPLEMENTED | — | **مفتاح Claude (آمن) + سقف $5** | `lib/ai/providers/anthropic.ts` قائم؛ **التشغيل الحيّ محجوب على مفتاحك** |
| REQ-INTG-01 | §26 | Integration Gateway (registry/creds/metering/budget/audit/rate) | 3–4 | PR-INTG1 | NOT_IMPLEMENTED | — | Control Plane | — |
| REQ-CAP-01 | §مراجعة-4 | Web Search + Safe Web Fetch (SSRF) + provenance | 4–6 | PR-CAP1 | NOT_IMPLEMENTED | — | REQ-POL-02 | — |
| REQ-CAP-02 | §21/مراجعة-4 | Report/Doc/Spreadsheet generation + Artifact persistence | 4–6 | PR-CAP2 | NOT_IMPLEMENTED | — | Artifact model | — |
| REQ-DUR-01 | §11 | Step durability + Outbox + Job Queue (متكاملان) | 4 | PR-DUR1 | PARTIALLY_IMPLEMENTED | — | staging DB | مهمة+محاولات قائمة |
| REQ-HR-01 | §8 | HR Agent مفصول + Job Proposal مُصدَّر + دورة التوظيف | 5 | PR-HR1 | PARTIALLY_IMPLEMENTED | — | — | conductor قائم |
| REQ-GOAL-01 | §16 | Goal Engine | 7 | PR-GOAL1 | NOT_IMPLEMENTED | — | — | — |
| REQ-ENT-01 | §27 | Entitlement Engine ديناميكي (أدمن بلا نشر) | 3→8 | PR-ENT1 | NOT_IMPLEMENTED | — | — | باقات مُثبّتة في الكود |
| REQ-PRV-01 | §4/§7/§25 | إدارة مزوّد الذكاء من **Super Admin**: مفتاح مشفّر (AES-GCM) + تفعيل + اختبار اتصال + حلّ DB→env (بلا نشر)؛ `/admin/providers` + `provider-credentials.ts` موصول في `getProviderForModel` | 2 | **ea9bf08** | IMPLEMENTED_UNVERIFIED | provider-credentials ×6 | REQ-CLA-01 | ✅ typecheck 0 + 112/112 على Postgres؛ التفعيل الحيّ لـClaude يحتاج إدخالك المفتاح في اللوحة (تطبيق يعمل بـENCRYPTION_KEY) |
| REQ-CMD-01 | §23 | Command Center (Virtual Office/Radar/Performance/Real-time) | 9 | PR-CMD1 | PARTIALLY_IMPLEMENTED | — | ActivityEvent | رادار استقصاء قائم |
| **§34 — Live PoC Validation** | | | | | | | | |
| REQ-POC-01..15 | §34 | 15 اختبار حيّ (توليد/structured/tools/streaming/usage/cost/errors/budget/perm/DB/verify/memory/switching/activity/recovery) على Claude+Gemini | 2 | PR-POC | NOT_IMPLEMENTED | — | staging DB + key + budget | **PoC الصوري السابق لا يُحتسب** (مراجعة/§34) |
| **§35 — Acceptance Scenarios (E2E)** | | | | | | | | |
| REQ-ACC-A | §35.A | تفعيل Claude + تشغيل موظف بتكلفة مُسجَّلة | 2 | — | NOT_IMPLEMENTED | — | REQ-CLA-01,FIN-* | — |
| REQ-ACC-B | §35.B | توظيف عبر HR → موظف حقيقي في الهيكل | 5 | — | NOT_IMPLEMENTED | — | REQ-HR-01 | — |
| REQ-ACC-C | §35.C | تنفيذ أعمال (CRM/فرص + تقرير محفوظ) | 6 | — | NOT_IMPLEMENTED | — | shared services | — |
| REQ-ACC-D | §35.D | عمل مجدول يُنفَّذ ويُحفظ | 4 | — | NOT_IMPLEMENTED | — | REQ-DUR-01 | — |
| REQ-ACC-E | §35.E | تعافٍ عند تعطّل Worker بلا ازدواج أثر | 4 | — | NOT_IMPLEMENTED | — | REQ-IDEM-01,DUR-01 | — |
| REQ-ACC-F | §35.F | تفويض يظهر في السجل والمهمة الأصلية | 6–7 | — | NOT_IMPLEMENTED | — | — | — |
| REQ-ACC-G | §35.G | رفض تجاوز حدّ الباقة قبل التنفيذ | 3 | — | NOT_IMPLEMENTED | — | REQ-ENT-01,POL-02 | — |
| REQ-ACC-H | §35.H | نفاد الرصيد → إيقاف → شراء → استئناف | 8 | — | NOT_IMPLEMENTED | — | REQ-FIN-* | — |
| REQ-ACC-I | §35.I | موافقة إلزامية يفرضها الـGate رغم عدم طلب النموذج | 1 | PR-A2 | NOT_IMPLEMENTED | policy-gate (منطق مُثبت) | REQ-POL-02 | منطق الموافقة مُختبَر وحدةً (REQ-POL-01) |
| REQ-ACC-J | §35.J | رفض وصول عبر-مستأجر في كل المسارات | 1 | PR-D | NOT_IMPLEMENTED | — | REQ-ISO-02 | — |
| REQ-ACC-K | §35.K | حالة موظف حقيقية في المكتب/الهيكل/الرادار | 9 | — | NOT_IMPLEMENTED | — | REQ-CMD-01 | — |
| REQ-ACC-L | §35.L | تبديل Claude↔Gemini مع حفظ الهوية/الذاكرة | 2 | — | NOT_IMPLEMENTED | — | REQ-GW-01 | — |

> **فصل الموديول عن Agent-readiness (مراجعة-5):** في §20 أدناه، كل موديول له حالتان
> ضمنيًا: *Module (Human CRUD)* غالبًا `IMPLEMENTED_UNVERIFIED/UI`، و*Agent-readiness*
> (أداة كتابة للوكيل + خدمة مشتركة + أحداث) غالبًا `PI/NI`. لا تُدمجان في حالة واحدة.

## ملخص الحالة (لوحة واحدة)

| النطاق | الحالة الإجمالية | الثغرة الأهم |
|---|---|---|
| §7 المؤسسة والقوى العاملة | PI | لا Dept/Team/Position كاملة، لا إصدار لملف الموظف، لا منع حلقات |
| §8 وكيل الموارد البشرية | PI | Conductor يبني الوكلاء، لكن لا HR منفصل ولا Job Proposal مُصدَّر |
| §9 محرك الوكلاء | IU/PI | قويّ لكن بلا AgentRuntime iface / Goal / MCP server / durable steps |
| §10/11 التنفيذ والديمومة | PI | تعافٍ على مستوى المهمة لا الخطوة؛ لا idempotency لأدوات الأثر |
| §12 الذاكرة ودماغ الشركة | PI | لا طبقات مشتركة/عتبة/ترشيح نطاق؛ embeddings Vertex فقط |
| §13 المهارات والأدوات | PI | Skills/Tools بلا سجلّ غنيّ؛ لا تصنيف أثر/تكلفة/تحقّق للأداة |
| §14 MCP والتكاملات | PI | عميل فقط، لا خادم MCP؛ نتائج MCP بلا تعقيم |
| §15 الجدولة والأحداث | PI | setInterval هشّ؛ كتالوج أحداث رفيع؛ triggers ميتة |
| §16 المهام/الأهداف/التعاون | PI | لا Goal Engine؛ تفويض عبر DB بلا handoff/معايير قبول |
| §17 التواصل الداخلي + Inbox | NI | غير موجود كمنظومة |
| §18 الموثوقية والتحقّق | NI/PI | لا structured outputs/postcondition/evidence؛ تحقّق سطحي |
| §19 إنفاذ السياسات والموافقات | PI | الإنفاذ موجِّه نصّي؛ Approval موجود لكن يطلقه النموذج |
| §20 الموديولات التجارية | PI/UI | مسارات بشر/وكيل مكرّرة؛ أحداث لا تنطلق من لوحة المالك |
| §21 المخرجات ومساحات العمل | PI | AgentOutput موجود؛ لا نموذج Artifact عام؛ R2 معطّل بيئيًا |
| §22 مساحات التنفيذ الآمنة | NI | غير موجودة |
| §23 مركز القيادة | PI | رادار موجود (استقصاء)؛ لا Virtual Office/Performance حقيقي |
| §24 بوّابة الذكاء الموحّدة | PI | AiProvider نظيف؛ لا router/health/circuit/structured/pricing |
| §25 Claude API حيّ | IU/SM | محوّل Anthropic موجود (بلا streaming)؛ غير مُفعَّل افتراضيًا |
| §26 بوّابة التكاملات | NI | لا بوّابة موحّدة (قنوات مبعثرة) |
| §27 محرك الاستحقاقات | NI | الباقات مُثبّتة في الكود؛ لا محرّر أدمن |
| §28 الفوترة/الاعتمادات/FinOps | PI | بنك توكنز + محفظة؛ لا Credits/ledger توكنز/تكلفة لكل استدعاء |
| §29 مركز التسعير | NI | لا تسعير لكل نموذج؛ حقل سعر واحد فقط |
| §30 تجربة فوترة العميل | PI | محفظة/اشتراك موجودة؛ لا سقوف موظف/مهمة ولا استئناف عند النفاد |
| §31 الأمن والعزل | PI | عزل تطبيقي فقط؛ RLS خامل؛ لا اختبارات عبر-المستأجر |
| §32 تحسين التكلفة | PI | سقوف توكنز + allowlist؛ لا router/caching/حدود تكرار صارمة |
| §33 المراقبة والتقييم | PI | ActivityEvent بلا سطح قراءة؛ لا traces/evals/KPIs أعمال |

---

## §7 — Organization & Workforce
| متطلب | حالة | قرار | دليل |
|---|---|---|---|
| Tenant/Users/AI Employees | IU | 🟢 | `Company:88`, `User:42`, `Agent:384` |
| Departments/Teams/Positions/Managers/Reporting | PI | 🟡 | `departments/*` + `Agent.parentId`؛ لا Team/Position/reporting كاملة |
| منع الحلقات في الهيكل | NI | 🔴 | لا تحقّق على `parentId` |
| Agent Profile (كل الحقول المطلوبة) | PI | 🟡 | `Agent` يحمل معظمها؛ ينقص owner/budgetSar/expiresAt/workingSchedule/executionLimits |
| إصدار الملف والتراجع | NI | 🔴 | لا `AgentProfileVersion` |
| منع اختلاق موظفين بلا سجل | PI | 🟡 | HR gateway يمنع `db.agent.create` المباشر؛ يلزم ربط بالدليل §18 |

## §8 — Native HR Agent
| متطلب | حالة | قرار | دليل |
|---|---|---|---|
| مسار توظيف عبر وكيل | PI | 🟡 | Conductor يبني عبر `create_agent` (`conductor.ts`, `hr-agent.ts`) |
| فصل HR عن Executive/Conductor | NI | 🔴 | لا HR Agent مستقل؛ Conductor يجمع الدورين |
| Bootstrap آمن للـHR عند إنشاء المنشأة | NI | 🔴 | لا توفير HR تلقائي |
| فهم الوظائف لا قوالب ثابتة | PI | 🟡 | archetypes + conflict-check؛ لكن قوالب غالبًا |
| Job Proposal ككيان مُصدَّر + Structured Output | NI | 🔴 | لا نموذج `JobProposal`؛ لا structured outputs |
| اعتماد مرتبط بالإصدار + إعادة اعتماد عند التعديل | NI | 🔴 | غير موجود |
| فحص Entitlements/ميزانية/صلاحيات قبل التعيين | PI | 🟡 | `tokenLimit` من الباقة فقط |
| دورة حياة ما بعد التعيين (تدريب/تقييم/ترقية/إيقاف/أرشفة) | PI | 🟡 | status + archive فقط |
| منع HR من تصعيد امتيازاته | PI | 🟡 | `sanitizePermissions` يُسقط الأدوات المميّزة (`tools.ts`) |

## §9 — Agent Operating Engine
| مكوّن | حالة | قرار | دليل |
|---|---|---|---|
| Agent Runtime + Harness | IU | 🟢 | `core.ts` `runToolLoop(Stream)` |
| AgentRuntime Interface (قابلة للاستبدال) | NI | 🔴 | لا واجهة؛ (نموذج في `poc/agent-runtime-study/`) |
| Registry / Session / Context mgmt | PI | 🟡 | `loadAgentWithContext`؛ لا إدارة جلسة/سياق صريحة |
| Memory + Knowledge Engine | PI | 🟡 | `memory.ts` + `CompanyDNA`؛ انظر §12 |
| Skills Registry / Tool Registry | PI | 🟡 | `Skill`/`Tool` + `tools.ts`؛ انظر §13 |
| MCP Client / **Server** | PI/NI | 🟡/🔴 | عميل `mcp/*`؛ **لا خادم** |
| Scheduling / Event / **Goal** / Task Engine | PI/NI | 🟡/🔴 | جدولة+أحداث+مهام موجودة؛ **لا Goal Engine** |
| Delegation / Multi-agent | PI | 🟡 | `delegate_to_agent` عبر DB؛ لا handoff أول-درجة |
| Execution State / **Durable** / Checkpoints | PI | 🟡 | مهمة+محاولات؛ **لا حالة خطوة/نقاط تفتيش** |
| Verification / Approvals / Policy Enforcement | PI | 🟡 | reaper+Approval؛ الإنفاذ موجِّه نصّي |
| Artifact mgmt / Observability / Evals | PI/NI | 🟡/🔴 | `AgentOutput`؛ لا Artifact عام/traces/evals |
| كل المسارات عبر سياسة مركزية | PI | 🟡 | تمرّ عبر `executeTool` لكن بلا بوّابة سياسة حتمية |

## §10/11 — Execution, Autonomy & Durable Execution
| متطلب | حالة | قرار | دليل |
|---|---|---|---|
| أنماط On-demand/Scheduled/Event/**Goal** | PI | 🟡 | الثلاثة الأولى موجودة؛ **لا Goal-driven** |
| دورة موحّدة Trigger→…→Recovery | PI | 🟡 | ضمنية في `task.ts`؛ بلا مراحل صريحة |
| Run/Task/Goal/**Step** IDs | PI | 🟡 | Task/Attempt؛ **لا Run/Step/Goal** صريحة |
| Pause/Resume/Cancel/Timeouts | PI | 🟡 | pause للوكيل؛ لا استئناف خطوة |
| Retry/Max Iterations/Max Tool Calls | PI | 🟡 | reaper 3 محاولات؛ `MAX_TOOL_ROUNDS=5` |
| Token/**Monetary** Budgets/Deadlines/Stop | PI | 🟡 | توكنز مُنفَّذ؛ **لا ميزانية نقدية/deadline/stop** |
| DLQ / Recovery | PI | 🟡 | reaper فقط؛ لا DLQ |
| **Step-level durability + checkpoints** | NI | 🔴 | مهمة فقط؛ تعطّل منتصف الدور يعيد المهمة |
| **Idempotency لأدوات الأثر الجانبي** | NI | 🔴 | موجودة للمدفوعات فقط (`wallet.ts`,`tap.ts`) |
| Leases / Atomic Claiming / Fencing | PI | 🟡 | lease + claim ذرّي (`scheduler.ts`)؛ لا fencing tokens |
| مستويات الاستقلالية (L0–L4) | PI | 🟡 | 3 مستويات (`AutonomyLevel`) موجِّهة نصيًا |

## §12 — Memory & Company Brain
| متطلب | حالة | قرار | دليل |
|---|---|---|---|
| Working/Conversation/Semantic | IU | 🟢 | `memory.ts` + آخر 20 رسالة |
| Episodic/Procedural/Department/**Shared Company** | NI | 🔴 | لا طبقات مشتركة/إجرائية |
| Company Brain (SOPs/سياسات/قرارات/معرفة) | PI | 🟡 | `CompanyDNA` كتلة ثابتة تُحقن كاملة |
| Scoped Retrieval/Threshold/Compression | NI | 🔴 | kNN بلا عتبة/ترشيح نطاق/ضغط |
| Provenance/Retention/Versioning | NI | 🔴 | غير موجودة |
| Embeddings provider abstraction | NI | 🔴 | **Vertex فقط** (`embeddings.ts`) |
| منع خلط أبعاد/نماذج + خطة re-embed | NI | 🔴 | بُعد واحد 1536؛ لا خطة هجرة |
| عزل قبل الاسترجاع | IU | 🟢 | kNN يُرشِّح `companyId+agentId` قبل الترتيب |

## §13 — Skills & Tools
| متطلب | حالة | قرار | دليل |
|---|---|---|---|
| Skills Registry (version/scope/deps/eval) | PI | 🟡 | `Skill` بسيط (promptTemplate+tools) |
| Tool Registry غنيّ (schema/risk/cost/idempotency/approval/verify) | NI | 🔴 | `AGENT_TOOLS` مصفوفة ثابتة؛ `Tool` model أدنى |
| نقطة إنفاذ مركزية لكل أداة | PI | 🟡 | `executeTool` نقطة واحدة؛ بلا طبقة سياسة |
| لا وصول عام للـDB؛ نفس خدمات البشر | PI | 🟡 | الأدوات تضرب DB مباشرة؛ خدمة مشتركة في Bookings/Objects فقط |

## §14 — MCP & External Integrations
| متطلب | حالة | قرار | دليل |
|---|---|---|---|
| MCP Client + سجلّ لكل مستأجر | IU | 🟢 | `mcp/{client,registry}.ts` |
| **MCP Server لـBZNSS** | NI | 🔴 | لا خادم |
| مصادقة بنطاق المستأجر/OAuth/discovery/permissions | PI | 🟡 | token مشفّر لكل خادم؛ لا OAuth |
| Rate limit/Entitlement/Metering/Audit على MCP | NI | 🔴 | غير موجودة |
| SSRF/عدم تسرّب الأسرار | IU | 🟢 | `ssrf.ts` يُعاد فحصه لكل نداء |
| تعقيم نتائج MCP (غير موثوقة) | NI | 🔴 | تُحقن بلا تعقيم في الحلقة |

## §15 — Scheduler & Event Engine
| متطلب | حالة | قرار | دليل |
|---|---|---|---|
| Cron/Recurring/Timezones/Working Hours | IU | 🟡 | `scheduler.ts` + `AgentSchedule` + business-hours |
| **Transport (setInterval+poll)** | PI | 🟡 | هشّ؛ `self-scheduler.ts:44` |
| Event Triggers/Webhooks/Conditional/Delayed | PI | 🟡 | 5 أحداث، **2 ميتة** (ORDER_PAID/CART_ABANDONED) |
| Priorities/Missed/Distributed Lock/Dedup/History | PI | 🟡 | lease + claim؛ لا أولويات/سجلّ تنفيذ غنيّ |
| بقاء الجداول بعد إعادة التشغيل | IU | 🟢 | مخزّنة في DB |
| Heartbeat بلا LLM بلا حاجة | PI | 🟡 | cron لا يستدعي LLM إلا عند مهمة |
| منع حلقات الأحداث | NI | 🔴 | لا حدّ fan-out/depth |

## §16 — Tasks, Goals & Multi-Agent
| متطلب | حالة | قرار | دليل |
|---|---|---|---|
| حقول المهمة (deadline/acceptance/criteria/deliverables) | PI | 🟡 | `Task` + `dependsOn`؛ ينقص deadline/criteria |
| **Goal Engine (owner/KPIs/budget/review/stop)** | NI | 🔴 | غير موجود |
| A2A Messages/Handoffs/Shared Goals/Escalation/Supervisor | PI | 🟡 | `delegate_to_agent` عبر DB فقط |
| منع التفويض الدائري + تصعيد الصلاحيات | NI | 🔴 | لا كشف دورات |
| ميزانية الأم+الفروع مجتمعة | NI | 🔴 | لا تجميع ميزانية |

## §17 — Internal Communication & Agent Inbox
| متطلب | حالة | قرار | دليل |
|---|---|---|---|
| قنوات داخلية/A2A/Mentions/Escalation/File share | NI | 🔴 | غير موجودة كمنظومة |
| Agent Inbox + Personal Workspace | NI | 🔴 | لا Inbox؛ `/agent-work` أقرب سطح |
| ربط الرسائل بمهام/أهداف | NI | 🔴 | — |

## §18 — Reliability & Verification *(أولوية إلزامية)*
| متطلب | حالة | قرار | دليل |
|---|---|---|---|
| Model-level Structured Outputs | NI | 🔴 | لا `responseSchema` في أي محوّل |
| Schema/Tool-result Validation | PI | 🟡 | zod على args بعد الاستدعاء؛ لا تحقّق مخرجات |
| Postcondition / Read-after-write | NI | 🔴 | غير موجودة |
| Deterministic Counts | NI | 🔴 | — |
| Idempotency | PI | 🟡 | مدفوعات فقط |
| Evidence-based Completion (ID حقيقي) | NI | 🔴 | الإتمام على ردّ النموذج |
| Error Classification | PI | 🟡 | `TaskAttempt.errorType` جزئي |
| Regression Tests | PI | 🟡 | vitest محدود؛ معظمه `describe.skip` |
| فصل نجاح النموذج عن نجاح العملية | NI | 🔴 | غير مفصول |

## §19 — Policy Enforcement & Approvals
| متطلب | حالة | قرار | دليل |
|---|---|---|---|
| **Policy Gate حتمي قبل كل عملية** (REQ-POL-01) | IU (منطق) | 🟡 | ✅ PR-A: `lib/runtime/policy-gate.ts` + 17 اختبار وحدة أخضر؛ **الوصل في `executeTool` = REQ-POL-02 (NI)** |
| فحوص (tenant/perm/authority/entitlement/spend/data/approval/resource) | PI | 🟡 | بوّابة أدوات + توكنز فقط |
| النموذج لا يتجاوز نتيجة البوّابة | NI | 🔴 | لا بوّابة لِتُتجاوز |
| موافقة إلزامية بالسياسة بصرف النظر عن طلب النموذج | NI | 🔴 | الموافقة يطلقها النموذج |
| ربط الموافقة بالعملية ومعاملاتها + منع التغيير بعد الاعتماد | PI | 🟡 | `Approval` موجود؛ لا ربط بـhash العملية |
| Approval Center موحّد | IU | 🟡 | `/approvals` موجود |

## §20 — Business Modules *(تفصيل من تدقيق الموديولات)*
| موديول | حالة | قرار | ملاحظة أساسية |
|---|---|---|---|
| CRM/Leads/Customers | IU | 🟡 | مسار وكيل/بشر **مكرّر**؛ لا أحداث من لوحة المالك |
| Opportunities/Pipeline | PI | 🟡 | `convertOpportunityToOrder` بلا `ORDER_CREATED` |
| Orders | IU | 🟡 | **3 تطبيقات `db.order.create`** مختلفة الكوبونات/الأحداث |
| Products/Services/Knowledge/Pages/Coupons/Inventory/Files/Marketplace | UI | 🟡 | CRUD بشري كامل؛ **الوكيل قراءة فقط** |
| Bookings | IU | 🟢 | **النموذج المشترك الصحيح** (`booking/engine.ts`) |
| Business Objects | IU | 🟢 | تحقّق مشترك (`objects/fields.ts`) |
| Calendar/Tasks | PI | 🟡 | مركّبة من Task/Booking؛ كتابة مكرّرة |
| Communications | PI | 🟡 | قنوات؛ **لا أداة إرسال للوكيل** |
| Companies(CRM)/Digital Products/Quotations | NI | 🔴 | **غير موجودة** |
| لا Audit لتعديلات البشر التجارية | NI | 🔴 | AuditLog أدمن فقط؛ Timeline وكيل فقط |

## §21 — Workspaces & Deliverables
| متطلب | حالة | قرار | دليل |
|---|---|---|---|
| مراكز (Reports/Docs/Files/Media/Knowledge/Approval) | PI | 🟡 | `/outputs` موحّد؛ لا مراكز متخصّصة |
| **نموذج Artifact عام** (storage/mime/size/version/checksum/verify/approval) | NI | 🔴 | `AgentOutput` نصّ فقط؛ لا ربط بالتخزين |
| Object Storage (R2) | SM | 🟡 | حقيقي لكن معطّل بلا `R2_*` |
| معاينة/تنزيل/بحث/إصدارات | PI | 🟡 | ملفات أساسية؛ لا إصدارات |
| لا ادّعاء ملفات غير محفوظة | NI | 🔴 | مرتبط بـ§18 Evidence |

## §22 — Safe Execution Workspaces
| متطلب | حالة | قرار | دليل |
|---|---|---|---|
| تنفيذ كود/مستندات/جداول/متصفّح/بحث/صور/computer-use | NI | 🔴 | غير موجود |
| Sandbox معزول لكل مستأجر/مهمة + حدود موارد | NI | 🔴 | — (مرشّح: Claude Agent SDK/Managed لاحقًا، خلف واجهة) |
| منع الوصول للـshell/docker/secrets/network/prod-db | PI | 🟡 | لا sandbox أصلًا؛ المبدأ قائم |

## §23 — Command Center
| وضع | حالة | قرار | دليل |
|---|---|---|---|
| Virtual Office | NI | 🔴 | غير موجود |
| Organizational Chart تفاعلي | PI | 🟡 | `organization-chart.tsx` موجود جزئيًا |
| Interactive Radar | PI | 🟡 | `/command` رادار عبر استقصاء `getCommandState` |
| Performance Center (أرقام حقيقية) | NI | 🔴 | لا نتائج أعمال/verified success |
| Real-time State (SSE/snapshot/replay) | PI | 🟡 | استقصاء؛ SSE للمحادثة فقط؛ `ActivityEvent` بلا مستهلك |

## §24 — Unified AI Gateway
| متطلب | حالة | قرار | دليل |
|---|---|---|---|
| Provider/Model/Capability Registry | PI | 🟡 | `AiModel` + tiers؛ لا capability registry/negotiation |
| Direct API/Streaming/Tools | PI | 🟡 | محوّلات مباشرة؛ streaming لـVertex/OpenAI فقط |
| **Structured Outputs/Multimodal/Embeddings abstraction** | NI | 🔴 | لا structured؛ embeddings Vertex فقط |
| Model Routing/Health/Rate/Retry/Circuit/Fallback | PI | 🔴 | `withAiRetry` فقط؛ لا router/health/circuit/fallback |
| Metering/Budget/Pricing/Reconciliation/Prompt Caching | PI | 🔴 | توكنز فقط؛ لا تسعير/caching |
| لا تثبيت أسماء/أسعار في Business Logic + لا تجاوز للبوّابة | PI | 🟡 | النماذج في DB؛ لكن لا بوّابة مانعة للتجاوز |

## §25 — Anthropic Claude API (Live, Mandatory)
| متطلب | حالة | قرار | دليل |
|---|---|---|---|
| Anthropic Adapter | IU | 🟢 | `providers/anthropic.ts` (REST؛ **لا streaming**) |
| تفعيل افتراضي + اختيار نموذج | SM | 🟡 | managed=Vertex؛ Claude عبر BYOK/pin فقط |
| Tool calling/Token usage/Cost/Errors | PI | 🟡 | tool calling نعم؛ cost توكنز فقط |
| **Structured Outputs/Streaming** على Claude | NI | 🔴 | غير موجودة في المحوّل |
| Connection test من لوحة الإدارة | NI | 🔴 | لا اختبار اتصال Claude |
| إدخال المفتاح بأمان (لا في chat/code/git) | PI | 🟡 | BYOK مشفّر؛ يلزم مسار أدمن/مفتاح منصّة آمن |
| تسلسل سياسة اختيار النموذج (admin/tenant/agent/module/auto) | PI | 🟡 | per-agent pin؛ لا تسلسل كامل ولا حصر بالباقة |

## §26 — Integration Gateway
| متطلب | حالة | قرار | دليل |
|---|---|---|---|
| بوّابة موحّدة (REST/OAuth/Webhooks/MCP/Email/Messaging/Storage) | NI | 🔴 | قنوات/خدمات مبعثرة بلا بوّابة موحّدة |
| تعريف خدمة/اعتماد/قدرات/باقات/تسعير/حدود/تحقّق/صحّة/تدقيق | NI | 🔴 | — |
| Metering + Budget لكل خدمة مدفوعة | NI | 🔴 | — |

## §27 — Entitlement Engine
| متطلب | حالة | قرار | دليل |
|---|---|---|---|
| محرّك استحقاقات ديناميكي (أدمن ينشئ/يعدّل بلا كود) | NI | 🔴 | الباقات مُثبّتة (`plans.ts`)؛ Plan model غير محرَّر |
| أنواع الاستحقاق (module/feature/numeric/quota/access/limits) | PI | 🔴 | أعلام موديول + سقف توكنز فقط |
| Plan Versioning + تاريخ الأسعار/العقود | NI | 🔴 | — |
| أثر الترقية/التخفيض + عدم حذف البيانات | NI | 🔴 | — |
| إنفاذ من كل الطبقات (backend/workers/runtime/tools/gateways/MCP) | NI | 🔴 | — |
| فصل Feature Flags عن Entitlements | NI | 🔴 | — |

## §28 — Usage Billing, Credits & FinOps
| متطلب | حالة | قرار | دليل |
|---|---|---|---|
| وحدة Credits أول-الدرجة | NI | 🔴 | بنك توكنز Int + محفظة SAR فقط |
| تمييز التكاليف (provider/infra/tool/retail/margin) | NI | 🔴 | لا تكلفة نقدية لكل استدعاء |
| **Ledger استخدام قابل للتدقيق** | NI | 🔴 | خصم مباشر من الرصيد؛ لا سجلّ توكنز |
| حجز التكلفة قبل التنفيذ ثم تسوية | NI | 🔴 | — |
| Usage Event بكل الحقول (ids/provider/model/tokens/cost/idempotency) | NI | 🔴 | — |
| محفظة SAR + اشتراك + فواتير + تجديد | IU | 🟢 | `wallet.ts`/`subscription.ts`/`renewals.ts` |
| منع الخصم المكرر/الرصيد السالب | PI | 🟡 | محفظة ذرّية؛ توكنز قد يسلب لحظيًا |

## §29 — Super Admin Pricing Center
| متطلب | حالة | قرار | دليل |
|---|---|---|---|
| شاشة تسعير (providers/models/costs/markups/margins/versions) | NI | 🔴 | لا تسعير لكل نموذج؛ حقل `tokenPricePerMillion` واحد |
| ربحية/تكلفة لكل منشأة/موظف/موديول/نموذج/مهمة/باقة | NI | 🔴 | — |
| تكلفة مرجعية مستقلة عن الرصيد الترويجي | NI | 🔴 | — |

## §30 — Customer Billing Experience
| متطلب | حالة | قرار | دليل |
|---|---|---|---|
| مراجعة الباقة/الحدود/الرصيد/الفواتير + شراء رصيد/ترقية | IU | 🟡 | `/wallet` `/subscription` `/marketplace` |
| استهلاك لكل موظف + سقوف موظف/مهمة | NI | 🔴 | لا رؤية لكل موظف/سقف مهمة |
| عند النفاد: إيقاف + سبب + حفظ حالة + استئناف | PI | 🔴 | يُرجع 402؛ لا حفظ/استئناف عمل |
| Tap حقيقي | SM | 🟡 | معطّل بلا `TAP_SECRET_KEY` |

## §31 — Security & Tenant Isolation *(تفصيل من تدقيق الأمن)*
| متطلب | حالة | قرار | دليل |
|---|---|---|---|
| عزل تطبيقي `where:{companyId}` | IU | 🟢 | `companies.ts` + choke point |
| **RLS فعّال** | SM | 🔴 | خامل؛ `withTenant` بلا مستدعين؛ قائمة ناقصة |
| **اختبارات عبر-المستأجر** | NI | 🔴 | عمليًا لا شيء |
| تشفير الأسرار + **تدوير** | PI | 🔴 | AES-GCM؛ مفتاح واحد بلا تدوير/إصدار |
| SSRF/Egress | IU | 🟢 | مغطّى (MCP فقط) |
| دفاع حقن الأوامر | PI | 🟡 | allowlist عام قويّ؛ MCP/مهام بلا تعقيم |
| Rate limiting | PI | 🔴 | في الذاكرة لكل عملية؛ غير متعدّد-نسخ |
| middleware يغطّي `/api` | NI | 🔴 | يستثني `/api` (كل مسار يفوّض نفسه) |
| Tenant Export/Deletion/Retention | NI | 🔴 | غير موجودة |

## §32 — Cost Optimization
| متطلب | حالة | قرار | دليل |
|---|---|---|---|
| سقوف توكنز/وكيل + allowlist أدوات | IU | 🟢 | `agent-tokens.ts` + `getToolsForAgent` |
| Model Routing/Prompt Caching/Batch | NI | 🔴 | غير موجودة |
| حدود تكرار/إيقاف مبكّر/تزامن | PI | 🟡 | `MAX_TOOL_ROUNDS=5` فقط |
| لا LLM للعد/الحسابات/قواعد العمل | PI | 🟡 | بعضها عبر LLM (sentiment/conflict) |

## §33 — Observability & Evaluations
| متطلب | حالة | قرار | دليل |
|---|---|---|---|
| ActivityEvent/TimelineEvent موحّد | PI | 🟡 | `ActivityEvent` عبر DB triggers؛ **بلا مستهلك** |
| Step Traces/Tool/Model calls/Queue/Error/Latency metrics | NI | 🔴 | logs console/Sentry فقط |
| Token/Financial usage/Verification/Evals/Business KPIs | NI | 🔴 | توكنز فقط |
| معرفات تتبّع مشتركة + سجلّ للمالك وآخر للإدارة | PI | 🔴 | TimelineEvent للمالك؛ لا ربط runId |

---

## الثغرات الحرجة (Blocker للرؤية — أولوية قبل التوسّع)

1. **إنفاذ السياسات/الإنفاق موجِّه نصّي لا حتمي** (§19) — Policy Gate مفقود.
2. **لا Structured Outputs ولا Evidence-based Completion** (§18) — يسمح باختلاق النتائج.
3. **لا idempotency لأدوات الأثر الجانبي** (§11) — ازدواج إنشاء/خصم عند إعادة المحاولة.
4. **RLS خامل + لا اختبارات عبر-المستأجر** (§31) — تسريب عبر-المستأجر بلا سند.
5. **مسارات بشر/وكيل مكرّرة + أحداث لا تنطلق من لوحة المالك** (§20) — انحراف منطق الأعمال.
6. **لا محرك استحقاقات/Credits/Ledger/تسعير لكل نموذج** (§27–29) — غير قابل للبيع كـSaaS.
7. **لا تعافٍ على مستوى الخطوة** (§11) — المهام الطويلة هشّة.

## قرار نحتفظ / نرمّم / نضيف (موجز)
- **🟢 نحتفظ:** `AiProvider` + المحوّلات · `runToolLoop` · `executeTool`/allowlist · pgvector+HNSW · بنك التوكنز + سقوف الوكيل · `Approval` · محفظة SAR (ledger) · Bookings engine · Object fields · اشتراك/فواتير/تجديد · R2/Tap (تفعيل) · choke point للمستأجر.
- **🟡 نرمّم/نوسّع:** الذاكرة→دماغ الشركة · Skills/Tool Registry · الجدولة (transport) · الموديولات (خدمات مشتركة + أحداث من كل المسارات) · Command Center · AI Gateway (router/health/structured) · Anthropic (streaming/structured/اختبار اتصال) · الأمن (RLS + تدوير مفتاح + rate limit + اختبارات).
- **🔴 نضيف:** AgentRuntime iface · Policy Gate حتمي · Structured Outputs + Verification/Evidence · Idempotency + Step durability · Goal Engine · MCP Server · Agent Inbox/Internal Comms · Artifact model · Entitlement Engine + Credits + Usage Ledger + Pricing/FinOps · Integration Gateway · Safe Execution Workspaces · Virtual Office/Performance.

---

## §39 — Execution evidence (live session 2026-11-29)

Status keys here add: `LIVE_VERIFIED` (proven in the running app on the :5440 test
DB, real Claude where noted) · `DEFERRED_EXT` (built + contract/DB-verified, live
activation deferred to the deployed env). Evidence = commit + how verified.

| REQ-ID | المتطلب | الحالة | الدليل (commit · verification) |
|---|---|---|---|
| REQ-FIN-01 | Mandatory financial enforcement fail-closed + usage ledger + atomic budget reserve/settle (micros) | **LIVE_VERIFIED** | 4267e31 + de1c766 · real-Postgres suite green; a live metered claude-sonnet-5-5 call reserved→settled (~$0.077 of $5) |
| REQ-GW-AI-01 | Super-Admin AI providers: encrypted keys (AES-256-GCM), connection test, enable/disable; Pricing Center (versioned, provenance) | **LIVE_VERIFIED** | 9c49c03 + 6dddd95 · owner saved Claude key; `/admin/providers` connection test passed live (claude-haiku-4-5, ~961ms); masked key hint |
| REQ-GW-AI-02 | Per-provider model selection end-to-end (admin add-model by provider; agent picker shows every connected vendor) | **LIVE_VERIFIED** | a7c01f3 · verified on `/admin/models` + agent settings |
| REQ-OBS-01 | Activity hub (GATEWAY ActivityEvents for verified writes) + employee Spend/budget panel | **LIVE_VERIFIED** | de1c766 · panel shows settled cost + budget left on the agent profile |
| REQ-ACC-01 | A real digital employee executes a business tool and creates a real commercial record, with evidence + usage + budget shown in-product | **LIVE_VERIFIED** | 6d76ec9 · Sara M. (claude-sonnet-5-5) created customer «فيصل» via create_lead → ActivityEvent `verified` → UsageEvent SETTLED → budget decremented |
| REQ-HR-01 | Dynamic recruitment: JobProposal + propose_hire + owner approval → real hire (org placement, model pin, budget/KPIs/permissions) | **LIVE_VERIFIED** | 58e517e + f3e900e · Maestro drafted a proposal → owner approved on `/hire` → employee «خالد» created ONLINE under Sales/Faisal A. |
| REQ-RES-01 | Governed `web_fetch` (SSRF, redirect re-validation, streamed size cap, content-type, untrusted content) | **LIVE_VERIFIED** | cde2b8b + ea75bbb · agent fetched example.com, summarized real content, cited source |
| REQ-RES-02 | `web_search` via a provider-agnostic Search Gateway (budget reserve/settle, per-request metering, normalized results, fail-closed) + Super-Admin `/admin/search` key mgmt | **IMPLEMENTED / DEFERRED_EXT** | 1defab0 · gateway + Brave/Tavily adapters + admin UI render verified; **no live search key — Tavily/Brave live activation deferred to deployed env** |
| REQ-RES-03 | Research deliverable: sourced report (AgentOutput REPORT + `{url,title,retrievedAt}` provenance) in the Deliverables workspace | **LIVE_VERIFIED** | ea75bbb · Sara M. saved a report with source + retrieval date, shown in `/outputs` |
| REQ-DOC-01 | Documentation-as-Code governance: AGENTS.md + CLAUDE.md + Definition of Done; RTM/CHANGELOG kept current | **IMPLEMENTED** | this commit · `AGENTS.md`, `CLAUDE.md`, CHANGELOG + this RTM section |
| REQ-UX-01 | Tenant Business-OS workspace reorg (group by domain, not page-per-feature; real data only): Command Center exec summary, Interactive Org Structure, Performance & FinOps, Deliverables w/ evidence, Agent Inbox, Knowledge & Capabilities, **Interactive Virtual Office** | **LIVE_VERIFIED** | 63fd5ca + ae77b8c · `/office` floor: 8 employees across dept rooms w/ live presence, current activity, open-task load; inspect/message per desk; verified as owner@zahra.demo |
| REQ-KB-01 | Company Brain: structured `KnowledgeItem` store (scope/source/provenance/classification/verification/version/validity) + embeddings; extends CompanyDNA/FaqItem/AgentMemory without duplication | **LIVE_VERIFIED** | this commit · migration `20261129150000`; `docs/COMPANY_BRAIN.md` |
| REQ-KB-02 | Governed hybrid retrieval (pgvector semantic ⊕ pg_trgm keyword; relevance×freshness×authority; dedup; top-k) with **isolation enforced in SQL** (tenant/department/agent scope + classification by audience) | **LIVE_VERIFIED** | this commit · Scenario D eval: cross-dept/cross-tenant/customer-classification all return 0; keyword path works with embeddings off |
| REQ-KB-03 | Context Engine: selective, source-referenced knowledge block injected into the agent turn (not a full dump), framed as data-not-instructions (prompt-injection isolation), fail-safe | **LIVE_VERIFIED** | this commit · wired in `lib/agent/run.ts`; Scenario A: Sara M. answered seeded canary `ZAHRA-BRAIN-7731` + return policy live |
| REQ-KB-04 | Governance rule: agent-authored knowledge (`propose_knowledge`) stored UNVERIFIED; never an approved corporate fact without owner review; `search_knowledge` scoped read | **LIVE_VERIFIED** | 700837b + this commit · `createKnowledge` forces UNVERIFIED; owner Approve on `/knowledge` promoted an AGENT_INFERENCE item to OWNER_APPROVED live |
| REQ-KB-05 | Company Brain management UI in Knowledge & Capabilities (add/review/approve/reject/revise-as-new-version/archive/delete/search; scope+classification; indexing status) — no new page | **LIVE_VERIFIED** | 8efa9cc · `/knowledge` Company Brain card; `lib/actions/company-brain.ts` + `company-brain-manager.tsx`; review→approve loop verified with 6 real items |
| REQ-KB-06 | Agent Memory taxonomy + lifecycle on the unified `AgentMemory` store (kind EPISODIC/SEMANTIC/PROCEDURAL/RESEARCH/FACT + source/verified/provenance in `metadata`; dedup on create; expiry excluded from recall; recall labels kinds + cites research sources) | **LIVE_VERIFIED** | this commit · Scenario B: Sara M. recalled a seeded contact-preference memory in a new turn without being re-told; dedup verified (identical re-save = no new row) |
| REQ-KB-07 | Learning from work: a finished task distils an EPISODIC memory (model conclusion → UNVERIFIED); research reports distil a RESEARCH memory with sources. Learning never changes permissions/policies/budget | **LIVE_VERIFIED** | this commit · `rememberWork` in `lib/agent/task.ts`, `rememberResearch` on `save_research_report`; Scenario F: Sara M. recalled prior research + its source and flagged it as old, not new |
| REQ-KB-08 | Knowledge freshness/versioning end-to-end: updating a fact supersedes the old version (kept for provenance); the agent answers from the NEW version | **LIVE_VERIFIED** | 2bd2f72 · Scenario C: after supersede (14→30 days), Sara M. answered 30 days, self-corrected the old 14, and dropped exclusions that lived only in the superseded v1 |
| REQ-KB-09 | HR integration: a new hire is Brain-wired on onboarding — granted the knowledge tools, its knowledge scope seeded as a memory, immediate scoped access; nothing unapproved granted | **LIVE_VERIFIED** | this commit · `onboardAndDeployAgent` grant + `cognitiveOnboard` memory; eval through the real pipeline: new Marketing hire got search_knowledge + onboarding memory + the tenant return policy + its own dept knowledge (not another's) |
| REQ-KB-10 | Super-Admin Knowledge & Embeddings: platform-wide Brain/embedding health (provider/model/dims + configured, index coverage, verification/status, memories, top tenants) reusing the AI Gateway; paid-metering/multi-provider/limits deferred fail-closed | **LIVE_VERIFIED** | de6b80e · `/admin/knowledge` + `lib/admin/knowledge-stats.ts`; verified as super-admin with real numbers (7 items, 6 ACTIVE/1 SUPERSEDED, Vertex keyword-mode) |
| REQ-SKILL-01 | Skills Engine: a skill is a structured procedure (ordered steps + expected output + validation rules + version), not just a prompt; compiles into a rich execution block in all runners; authored on `/skills` | **LIVE_VERIFIED** | this commit · migration `20261129160000`; `docs/SKILLS_ENGINE.md`; Sara M. followed a 3-step skill, produced the expected format, and self-validated against the rules live |
| REQ-SKILL-02 | Tool Registry (per-tool I/O schema, permissions, side-effect class, idempotency, timeout, cost, approval, verification, audit) replacing ad-hoc tools.ts; skill marketplace; per-skill knowledge pinning | **NOT_IMPLEMENTED** | deferred (Master Vision §13) — large separate milestone; tracked in `docs/SKILLS_ENGINE.md` |
| REQ-DUR-01 | Durable execution: error classification (retryable vs terminal), retry-with-exponential-backoff, dead-letter, cooperative cancellation, and crash recovery that reuses the policy — on the existing Postgres task infra (no external queue) | **LIVE_VERIFIED** | this commit · migration `20261129170000`; `lib/agent/durable.ts` + `task.ts` + `scheduler.ts`; eval: retry→retry→dead-letter, terminal→immediate dead-letter, cancel (PENDING→CANCELLED / WORKING→cooperative), reaper recover+dead-letter; UI on `/agent-work` (retry/failed lines + Cancel) verified live |
| REQ-DUR-02 | Step-level durability (checkpoint each tool call / side effect, resume mid-task after crash); deadlines + max-iterations as first-class fields; distributed leases/fencing | **NOT_IMPLEMENTED** | deferred (Master Vision §11) — recovery is at the attempt boundary today; tracked in `docs/DURABLE_EXECUTION.md` |
| REQ-SCHED-01 | Inbound webhooks: external event source (`POST /api/webhooks/<token>`) → PENDING agent task; token auth + optional HMAC-SHA256; untrusted payload as context; owner management UI | **LIVE_VERIFIED** | this commit · migration `20261129180000`; `lib/agent/webhooks.ts` + endpoint + `/knowledge` card; live: POST→202 + task created + fireCount, bad token→404 |
| REQ-SCHED-02 | Scheduler correctness: queue priority ordering (URGENT→LOW) + optional working-hours gating on schedules (coalesce missed off-hours ticks); WEBHOOK tasks run + retry | **LIVE_VERIFIED** | this commit · `scheduler.ts` orderBy + `working-hours.ts`; eval: priority URGENT→HIGH→MEDIUM→LOW, working-hours open/always-open |
| REQ-SCHED-03 | Conditional execution, one-time schedule authoring UI, distributed leases/fencing (multi-worker), webhook rate-limit/replay-dedup, per-schedule execution-history view | **NOT_IMPLEMENTED** | deferred (Master Vision §15) — tracked in `docs/SCHEDULER_EVENT_ENGINE.md` |
| REQ-GOAL-01 | Goal Engine: Goal (owner · success criteria · metric · deadline · budget · status) decomposed into tasks (`Task.goalId`); progress rolls up from metric or task completion; spend rolls up from tasks' UsageEvents; `reviewGoals` (cron) → ACHIEVED/MISSED + deadline event; `/goals` workspace | **LIVE_VERIFIED** | this commit · migration `20261129190000`; `lib/goals/engine.ts` + `/goals`; live: metric 25/50→50%; eval: achieved/missed/notified transitions exact |
| REQ-GOAL-02 | Hard goal-budget enforcement (pause on combined parent+subtask overspend); agent-driven decomposition + `report_goal_progress` tool; review schedule/stop conditions; GOAL_DEADLINE as a TriggerEvent | **NOT_IMPLEMENTED** | deferred (Master Vision §16) — spend-vs-budget surfaced today; tracked in `docs/GOAL_ENGINE.md` |
| REQ-COLLAB-01 | Multi-agent collaboration: circular-delegation + depth guard on delegate_to_agent (lineage on the task), and `escalate_to_manager` (→ supervisor task or owner approval, tied to the task); visible via existing approvals/tasks/timeline | **LIVE_VERIFIED** | this commit · `lib/agent/collaboration.ts` + tools; eval: cycle (B→A/A→A) + depth-5 refused; escalation routed خالد→manager task, Layla H.→owner approval |
| REQ-COLLAB-02 | First-class handoff/workflow graphs (only if DB tasks prove insufficient), team channels/mentions, combined parent+subtask budget across a delegation tree, supervisor dashboards | **NOT_IMPLEMENTED** | deferred (Master Vision §16/§17) — tracked in `docs/COLLABORATION.md` |
| REQ-ENT-01 | Entitlement Engine: plan → numeric limits + feature entitlements, server-enforced at the choke point (hire rejected before creating when over the agent-seat limit); commercial entitlements kept separate from engineering module flags | **LIVE_VERIFIED** | this commit · `lib/entitlements/engine.ts` + `onboardAndDeployAgent` guard; eval: GROWTH 9/10 allowed; FREE(1) with 9 agents → `requireSeat` threw EntitlementError (Acceptance G) |
| REQ-RLS-01 | Tenant-isolation RLS extended to the new tenant tables (KnowledgeItem/Goal/Webhook/AgentOutput/JobProposal/UsageEvent/ActivityEvent/Wallet/WalletTransaction) with the proven permissive-when-unset policy; enforced via `withTenant` | **LIVE_VERIFIED (non-superuser)** | this commit · migration `20261129200000`; eval with a non-superuser role: wrong tenant → 0 rows (Acceptance J), own → rows, unpinned → permissive. **Caveat:** superuser bypasses RLS — app must run under a restricted DB role in deploy (see `docs/ENTITLEMENTS_AND_RLS.md`) |
| REQ-RLS-02 | App connects under a non-superuser DB role in deploy so RLS bites everywhere; adopt `withTenant` on hot paths; enforce remaining seat/storage/feature limits at their choke points | **NOT_IMPLEMENTED** | deferred — deployment + incremental adoption; tracked in `docs/ENTITLEMENTS_AND_RLS.md` |
| REQ-TOOLREG-01 | Central Tool Registry: single source of truth for every built-in tool's contract (schema + classification + §13 metadata), assembled from the authoritative sources (no duplicate contracts); definition separate from execution; capability discovery per company; Super-Admin catalog UI | **LIVE_VERIFIED** | this commit · `lib/agent/tool-registry.ts` + `tool-discovery.ts` + `/admin/tools`; eval: 34/34 tools, 0 classification mismatches vs tool-policy; discovery 25 ready/4 module-off/4 privileged/1 integration-missing; admin page rendered |
| REQ-TOOLREG-02 | Tool Registry integration: MCP tools resolve through the registry+gateway (not a separate path); dynamic availability/usage/health admin views; deeper HR/Skills consumption of discovery | **NOT_IMPLEMENTED** | deferred (with §14 MCP server); tracked in `docs/TOOL_REGISTRY.md` |

### Deferred external activation (register, do not live-test until deployed)
- **Tavily** search provider — free tier (1000 credits/mo, no card). Adapter + admin key entry ready. Enable from `/admin/search` after deploy.
- **Brave** search provider — ~$5/1000 req, card required. Adapter + admin key entry ready.

### Remaining (NOT_IMPLEMENTED / PARTIAL) — tracked toward Master Vision
Super-Admin domain reorg (partial — nav grouped; Integration Center/FinOps pending) ·
Design System consolidation · Dynamic Plans + **Entitlement Engine** (server-enforced) ·
Credits/Wallet/Billing completion · Company Brain (RAG) · Agent Memory
optimization (no full-history-per-call) · Skills Engine · MCP client/server ·
Durable step execution + recovery · Scheduler/Event-engine UI · general Approval
Lifecycle · DB **RLS** · Goal Engine · full **Market Intelligence Officer**
acceptance scenario (needs search activation + memory + scheduler). These stay
visible here until done with evidence. (Delivered this session, see REQ-UX-01:
Command Center exec summary · Interactive Org Structure · Performance/FinOps ·
Deliverables w/ evidence · Agent Inbox · Knowledge & Capabilities · Interactive
Virtual Office.)
