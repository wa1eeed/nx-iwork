# 🚀 BZNSS 2.0 — Execution Kickoff (Decisions Register · Environment · PR-A)

> استجابةً لوثيقة *Conditional Architecture Approval & Initial Implementation
> Authorization*. يغطّي الخطوات الفورية (§14): سجلّ القرارات، فحص git/البيئة،
> متطلبات Staging على Coolify، آلية إدخال مفتاح Claude بأمان، أول PR للثغرات
> الحرجة، خطة الاختبار الحيّ بسقف $5، وأقصر مسار آمن للـEarly Vertical Slice.
> **لم يُلمس الإنتاج ولا الريموت ولا git؛ لم تُثبَّت حزمة؛ لم يُجرَ اختبار مدفوع.**

---

## 1. Decisions Register (§13)

الحالة: **A**=معتمد بهذه الوثيقة · **C**=معتمد مشروط · **P**=معلّق (لم يُذكر → لا يُفترض اعتماده).

| ID | القرار | الحالة | الدليل المطلوب | الأثر | الإجراء الموصى |
|---|---|---|---|---|---|
| D1 | البيئة/git: فرع `bznss-2.0` عبر المستودع القائم | **C→مصحّح (2026-11-28)** | المستودع **موجود** (github.com/wa1eeed/nx-iwork)؛ المنصة تعمل على Coolify؛ قاعدة قائمة. المجلد المحلي غير مرتبط بـgit فقط | يحجب الدفع لا العمل المحلي | **لا staging إضافي، لا مستودع جديد، لا تغيير بنية.** العمل المحلي يتدفّق عبر Claude Code→GitHub→Coolify؛ ربط المجلد بالريموت القائم دون force/فقدان تغييرات |
| D2 | وضعية العزل: RLS deny-by-default هدفًا + Policy Gate حدّ إنفاذ | **A** | اختبارات عبر-مستأجر خضراء قبل تفعيل RLS على المنصة المنشورة (§5) | أمان أساسي | Policy Gate (بدأ) ثم RLS بترحيل آمن + اختبار على قاعدة معزولة |
| D3 | الاقتصاد: Wallet + **AI Credits** + Usage Ledger + Pricing Catalog | **A** (المعمارية) / **P** (الأسعار/قيمة الـCredit) | قياس تكلفة تشغيل فعلية أولًا (§9) | قابلية البيع | بناء الأساس المالي مبكّرًا (قبل أوّل استدعاء حيّ)؛ تأجيل الأسعار النهائية |
| D4 | مستويات الاستقلالية **L0–L4** | **A (2026-11-28)** | — | واجهة سياسات لكل موظف | تجميعات سياسات قابلة للتخصيص، **لا تحلّ محل الصلاحيات البرمجية**؛ L4 بلا صلاحيات غير محدودة/تصعيد/تجاوز سياسات المستأجر |
| D5 | إدخال مفتاح Claude الآمن + النماذج لكل باقة | **A** (الآلية) / **P** (النماذج/الباقة) | §4/§7 | تفعيل Claude | إدارة المزوّدين/المفاتيح/النماذج/الأسعار من **Super Admin** (توسيع إدارة الاعتمادات القائمة، لا تكرار)؛ Coolify Secret للبنية/Bootstrap لا الآلية التجارية الوحيدة |
| D6 | ميزانية الاختبار الحيّ ≤ $5 + مفتاح آمن | **A (2026-11-28)** | §3 (سقف $5؛ رصيد $100 شهري) | اختبار حيّ | **لا استدعاء مدفوع قبل** الأساس المحاسبي + Budget Guard + المفتاح الآمن؛ الرصيد الترويجي ليس أساس تسعير تجاري |
| D7 | التنفيذ المُعمَّر: **Outbox + Job Queue متكاملان** (pg-boss عند الحاجة) | **C** | Outbox≠Queue؛ pg-boss يحتاج مبرّرًا | ديمومة | Outbox + Queue فوق Postgres؛ pg-boss بـPoC إن لزم؛ لا Redis |
| D8 | R2/Tap: الإبقاء على التكاملات القائمة بعد تدقيق سلامتها | **A** | §2/§9 | تخزين/فوترة | **لا استبدال؛** الحفاظ على الإعدادات القائمة؛ اختبار على موارد معزولة عند الحاجة |
| D9 | سيادة البيانات وسياسات المزوّدين | **A (2026-11-28)** | — | امتثال/حوكمة | بنية سياسات مرنة: platform/plan/tenant/module/agent + data classification + provider allowlists + egress + regional؛ **الأدنى لا يتجاوز الأعلى**؛ **لا ادّعاء امتثال قبل التحقّق** |
| D10 | ترتيب التنفيذ §10 (Policy Gate→Evidence→Idempotency→Isolation→Financial→Claude→Slice) | **A** | §10 | التسلسل | يتبع ترتيب §10؛ تعديل التفاصيل بمبرّر موثّق |

> **القرارات المعلّقة (D4, D9) + الأجزاء المعلّقة (D1 الريموت, D3 الأسعار, D5 النماذج)
> لا تُعتبر معتمدة.** لا تحجب العمل المحلي الآمن، لكنها تحجب: الدمج/النشر (D1)،
> واعتماد أسعار تجارية (D3)، وتفعيل Claude للمستأجرين (D5).

## 2. فحص git والبيئة (§14.2) — النتائج

| فحص | النتيجة | الخلاصة |
|---|---|---|
| مستودع git محلي | **لا `.git`** | المجلد ليس مستودعًا؛ لا ريموت محليًا |
| ريموت GitHub | غير قابل للتحقّق محليًا | الذاكرة تشير إلى `github.com/wa1eeed/nx-iwork` — **يؤكّده المالك** |
| `node_modules` | **غير موجود** | لا vitest/tsc محليًا؛ نعتمد `npx tsx` للتحقّق النقي |
| `.gitignore` للأسرار | يستثني `.env*` و`ai-config/` ✅ | آمن ضدّ تسريب الأسرار عند أي commit مستقبلي |
| أسرار على القرص | **لا `.env`** | لا شيء حسّاس؛ (ولذلك التطبيق لا يعمل محليًا) |
| نسخة احتياطية | لا مجلد ظاهر | يلزم تأكيد وجود نسخة سليمة قبل أي git |

**القرار الآمن:** **لا `git init` ولا ربط ريموت ولا force push.** الخيارات (يختار المالك):
1. أستنسخ الريموت الموجود في مجلد نظيف، أُطبّق تغييراتي على فرع `bznss-2.0`، ثم PR. *(الأفضل — لا يفقد التاريخ.)*
2. يؤكّد المالك أن هذا المجلد يطابق الريموت، فأُهيّئ git وأربط الريموت **بلا force** على فرع جديد.

## 3. متطلبات Staging على Coolify (§14.3) — ما يجهّزه المالك (لا أملك الوصول)

بيئة مستقلّة تمامًا عن الإنتاج:
- **تطبيق Staging** من فرع `bznss-2.0` (Coolify application منفصل).
- **PostgreSQL تطويري منفصل** + إضافة `pgvector`/`pg_trgm`/`pgcrypto`؛ `DATABASE_URL` خاص.
- **متغيّرات بيئة معزولة:** `AUTH_SECRET` · `CRON_SECRET` · `ENCRYPTION_KEY` (**جديد للـstaging**، 32 بايت hex) · `AI_MODE` · `GCP_*` (لـVertex/Gemini) · **`ANTHROPIC_API_KEY` كـSecret** · `R2_*` (bucket/namespace staging) · `TAP_SECRET_KEY` (test mode).
- **Namespace تخزين معزول** (bucket أو prefix staging منفصل).
- **مستأجرو اختبار** عبر `seed:demo`/`seed:refine` الموجودة.
- **migrations على قاعدة التطوير فقط** (لا الإنتاج).

## 4. إدخال مفتاح Claude بأمان + اختبار الاتصال (§14.4)

- **الآلية المعتمدة:** مفتاح المنصّة `ANTHROPIC_API_KEY` كـ**Coolify Secret Env Var**
  (لا يظهر في الكود/git/Frontend/Logs). مفاتيح المستأجرين تبقى عبر مسار **BYOK المشفّر
  AES-GCM** الموجود. **لا ترسل المفتاح في المحادثة.**
- **اختبار الاتصال:** زرّ "Test Connection" في `/admin/models` → server action يُجري
  نداء Claude أدنى (output≈1 token) ويرجع `ok/model/latency` دون طباعة المفتاح —
  **بإصلاح `lib/ai/providers/anthropic.ts` الموجود، لا تكامل مكرّر**.
- **ما ينقص المحوّل (سأصلحه في Phase 2):** streaming + structured outputs + اختبار اتصال.

## 5. حارس ميزانية الاختبار الحيّ (§3) — قبل أي استدعاء مدفوع

يُنفَّذ حارس حقيقي يوقف قبل تجاوز السقف، يشمل: **max input tokens · max output tokens
· max model calls · max tool iterations · timeouts · per-test budget · total ≤ $5**.
التكلفة تُحسب بأسعار Anthropic/Google **الرسمية وقت التنفيذ** (لا أرقام Mock). تقدير
محافظ أوّلي لـ15 اختبارًا × مزوّدَين: **< $1** فعليًا؛ سقف $5 للأمان. **لا يبدأ أي
اختبار مدفوع قبل: (أ) توفير المفتاح كـSecret، (ب) تأكيد السقف.** لا تشغيل خدمات
مدفوعة أخرى غير معتمدة.

## 6. Early Vertical Slice — أقصر مسار آمن (§8, §14.7)

الحدّ الأدنى عبر Phase 1→2 في **staging** بمستأجر اختبار وموظف موجود (أو provisioning
معتمد — ليس بديلًا عن HR Agent الكامل):
1. **Policy Gate** (PR-A ✅) موصولًا في `executeTool` (PR لاحق صغير).
2. **Structured Output + read-after-write** لأداة واحدة (`create_record`/`create_task`).
3. **تفعيل Claude** (مفتاح Secret + اختبار اتصال + تسجيل النماذج + اختيار من الإدارة/المنشأة).
4. **تشغيل موظف حقيقي** بمهمة أعمال → استدعاء أداة حقيقية → إنشاء سجل CRM/Task →
   **تحقّق فعلي من الـID** → حفظ النتيجة → **Activity Event** → **احتساب استهلاك/تكلفة
   فعلية** عبر Pricing Catalog أوّلي → **Budget Guard** → عرض النتيجة.
> تجربة أعمال حقيقية لا Chat Completion؛ لا ادّعاء بحث/تصفّح/إرسال بلا أدوات مفعّلة فعلًا.

## 7. PR-A — Deterministic Policy Gate *(أول PR للأولوية-صفر — §5.A, §12)*

- **Scope:** وحدة قرار سياسة حتمية نقيّة `lib/runtime/policy-gate.ts` تُستدعى قبل كل
  أداة/عملية حسّاسة على كل المسارات. **لم تُوصَل بعد** (بذرة أولًا — PR الوصل لاحق).
- **المتطلبات المتأثّرة:** RTM §19 (Policy Gate) · §18 (جزئي) · §5.A.
- **التبعيات:** لا شيء (نقيّة، بلا DB/استيراد) — لذا قابلة للتحقّق دون `node_modules`.
- **الفحوص (7 فئات §5.A):** tenant · agent permissions · capability · entitlements ·
  token budget · monetary budget + per-action cap · approvals (sensitive/spend-cap/
  message-review) + surface side-effect. **ترتيب حتمي: DENY يسبق NEEDS_APPROVAL.**
  **النموذج لا يستطيع فرض/إلغاء موافقة** (الموافقة بالسياسة لا بطلب النموذج).
- **معايير القبول:** 17 حالة وحدة خضراء (allow/deny-×11/needs_approval-×3 + استقلال
  عن طلب النموذج + أسبقية DENY). *(تحقّق التكامل في PR الوصل مع قاعدة staging.)*
- **استراتيجية الاختبار:** `policy-gate.test.ts` (vitest، شكل CI) + مُشغّل `npx tsx`
  نقيّ للتحقّق الحالي (لا `node_modules`).
- **التراجع (Rollback):** حذف `lib/runtime/policy-gate*.ts` — **أثر إنتاجي صفر** (غير
  موصولة، والمجلد غير منشور).
- **النتيجة الفعلية (دليل):** ✅ **17/17 PASS** عبر `npx tsx`:
  `allow · DENY_NO_TENANT · DENY_REVOKED_OR_EXPIRED ×2 · DENY_TOOL_NOT_PERMITTED ·
  DENY_CAPABILITY_NOT_GRANTED · DENY_ENTITLEMENT · DENY_SURFACE_FORBIDDEN ·
  DENY_TOKEN_BUDGET ×2 · DENY_MONEY_BUDGET · DENY_PER_ACTION_CAP ·
  NEEDS_APPROVAL_SPEND_CAP · NEEDS_APPROVAL_SENSITIVE · NEEDS_APPROVAL_MESSAGE_REVIEW ·
  model-cannot-force-approval · DENY-precedes-approval`.
- **الأثر الأمني:** يُغلق منطقيًا فجوة «الإنفاذ موجِّه نصّي» (§19) على طبقة القرار؛
  الإغلاق الكامل يحتاج PR الوصل في `executeTool` + resolvers للميزانية/الاستحقاقات.

## 8. ما يمنع المضيّ (Blockers) — يحتاج المالك

1. **D1 git/الريموت:** اختيار مسار §2 + تأكيد الريموت والنسخة الاحتياطية.
2. **Staging:** تجهيز §3 (تطبيق + قاعدة dev + env معزولة + namespace + مستأجرو اختبار).
3. **D6 + D5:** توفير `ANTHROPIC_API_KEY` كـSecret + تأكيد سقف $5 → لبدء الاختبار الحيّ والـSlice.
4. **D4, D9:** اعتماد مستويات الاستقلالية + قيود سيادة البيانات.

> **ما أواصله محليًا بلا انتظار** (عمل معزول آمن، §14.8): بقية الأولوية-صفر النقيّة —
> **PR-B (Evidence/Structured-output validation)** · **PR-C (Idempotency keys)** ·
> **PR-E (Delegation/authority-boundary)** — كلّها وحدات نقيّة قابلة للاختبار بـ`npx tsx`
> دون قاعدة/مفاتيح، وتُحدَّث RTM بعد كلٍّ منها.
