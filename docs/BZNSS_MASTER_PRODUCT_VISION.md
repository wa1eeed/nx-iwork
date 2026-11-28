# 📜 BZNSS 2.0 — Master Product Vision, Target Architecture & Engineering Transformation Specification

> **Status:** Master Product Requirements — **مصدر الحقيقة الأعلى للمشروع** (§37).
> هذه الوثيقة هي المرجع الذي تُشتقّ منه كل القرارات المعمارية والهندسية والتنفيذية.
> أي تعارض بين هذه الوثيقة ووثيقة أخرى يُحسم لصالح هذه الوثيقة.
>
> **Project:** BZNSS — Independent Multi-Tenant SaaS ·
> **Category:** Agentic Business Operating System & AI Workforce Platform.
>
> محفوظة حرفياً كما وردت من المالك (2026-11-28). الوثائق المشتقّة:
> [`BZNSS_2.0_TARGET_ARCHITECTURE.md`](./BZNSS_2.0_TARGET_ARCHITECTURE.md) ·
> [`AGENT_FRAMEWORK_STUDY.md`](./AGENT_FRAMEWORK_STUDY.md) ·
> [`AUTONOMOUS_OS_ASSESSMENT.md`](./AUTONOMOUS_OS_ASSESSMENT.md) · و(قيد الإعداد)
> Requirements Traceability Matrix.

---

## 1. ROLE AND ENGINEERING MANDATE
اعمل بصفتك فريقًا هندسيًا متخصصًا يضم: Principal Software Architect · Principal
Agentic AI Systems Engineer · Enterprise SaaS Architect · Distributed Systems
Engineer · AI Infrastructure Engineer · Security Architect · FinOps and Billing
Architect · Product Architect · Senior UX/UI Engineer · QA and Reliability Engineer.

هذه الوثيقة هي الرؤية الرئيسية المستهدفة لمنصة BZNSS، والمرجع عند اتخاذ القرارات
المعمارية والهندسية والتنفيذية. تعامل مع BZNSS كمنتج SaaS تجاري مستقل طويل الأمد،
لا تطبيقًا تجريبيًا أو Chatbot أو مجرد واجهة للنماذج اللغوية.

## 2. CURRENT STATE AND PREVIOUS STUDIES
راجع واستوعب الدراسات السابقة: `docs/AGENT_FRAMEWORK_STUDY.md` ·
`docs/AUTONOMOUS_OS_ASSESSMENT.md` · `docs/AGENT_SYSTEM.md` · `docs/AI_VERTEX.md` ·
`docs/OPENCLAW_PARITY.md` · وثائق Agent Reliability وRCA وActivity Events ·
`poc/agent-runtime-study/`. راجع المصدر الفعلي للتأكد من صحة الاستنتاجات.

المنصة تمتلك فعلاً: Next.js · Prisma · PostgreSQL · pgvector/HNSW · Custom Agent
Runtime · AiProvider abstraction · محوّلات Anthropic/Google/Vertex/OpenAI · Agent
Registry · Agent Memory · CompanyDNA · Tool Calling · Conductor · Task Execution ·
Task Attempts · Scheduler · Event-driven operations · MCP Client · Token
accounting · Agent token limits · Approval system · TimelineEvent · ActivityEvent
· Business Modules. **لا تُعِد بناء هذه المكونات دون مبرر هندسي مثبت.** تحقّق من
اكتمالها وموثوقيتها، ثم قرّر الاحتفاظ/الترميم/التوسعة/الاستبدال.

## 3. PRODUCT VISION
BZNSS منصة SaaS مستقلة متعددة المستأجرين تُمكّن أصحاب الشركات من بناء نظام تشغيلي
متكامل يعتمد على موظفي الذكاء الاصطناعي. يستطيع المستخدم: إنشاء منشأته الرقمية ·
تأسيس إدارات/أقسام/فرق · توظيف موظفي AI · مناقشة الاحتياج مع وكيل الموارد البشرية ·
تعيين المديرين وتحديد الهيكل · إسناد المهام والأهداف · تفويض الصلاحيات · تحديد
ميزانيات الموظفين · مراقبتهم أثناء العمل · التواصل معهم ومع الإدارات · مراجعة
واعتماد الأعمال · استلام المخرجات · إدارة العملاء/المبيعات/المتجر/الخدمات/الحجوزات
· تشغيل العمليات مؤتمتة · قياس الأداء والتكاليف والنتائج.

**المفهوم:** *Build your business. Hire your AI workforce. Run your operations.*
لا نبيع إمكانية التحدث مع الذكاء الاصطناعي، بل نظام تشغيل متكامل للشركات يفهم
الموظفون الرقميون فيه ويخطّطون وينفّذون ويتعاونون وينتجون نتائج حقيقية قابلة للتحقق.

## 4. ARCHITECTURAL OWNERSHIP
BZNSS هي المالك والمصدر المرجعي لكل بيانات الأعمال. Source of truth لـ: Tenants ·
Human users · AI employees · Agent definitions · Organization structure · HR
processes · Permissions · Tasks · Goals · Scheduling policies · Business records ·
Agent memory ownership · Knowledge · Tool policies · Deliverables · Approvals ·
Entitlements · Billing · Credits · Usage ledger · Pricing · Audit logs ·
Execution events. يجوز استخدام مكتبات/أطر خارجية لتنفيذ القدرات، **دون تسليم ملكية
المعمارية والبيانات ومنطق الأعمال.** لا Full Rewrite · لا بناء كل شيء من الصفر · لا
اعتماد مزوّد واحد · لا عدّة Agent Runtimes متوازية دون حاجة مثبتة.

## 5. AGENT FRAMEWORK DECISION
استنادًا إلى `AGENT_FRAMEWORK_STUDY.md`، الاتجاه المبدئي: (1) الاحتفاظ بمحرك BZNSS
وترميمه · (2) تقديم AgentRuntime Interface رفيعة قابلة للاختبار · (3) دراسة دمج
Vercel AI SDK خلف AiProvider · (4) إبقاء ملكية BZNSS لسياسات التنفيذ/الصلاحيات/
الميزانية/المحاسبة · (5) تقييم Mastra Workflows انتقائيًا عند الحاجة لـ Durable
Workflow Execution · (6) عدم اعتماد OpenAI/Claude Agent SDK كنواة عامة · (7) دراسة
Claude Agent SDK/Managed Agents لاحقًا للمهام التنفيذية المعزولة المتخصصة · (8)
OpenClaw معيار قدرات لا اعتماد إلزامي.

اتجاه مبدئي لا إذن باستبدال المحرك قبل الاختبارات. تحقّق من الإصدارات/التراخيص/
الخصائص/التوافق الفعلي. قارن Vercel AI SDK بالمحولات الحالية باختبارات حقيقية قبل
الهجرة. **لا تجعل استخدام SDK محليًا سببًا للاعتماد على Vercel Cloud/AI Gateway
المدفوع بلا حاجة.** ادعم Direct Provider API Calls بمفاتيحنا ومفاتيح العملاء.

## 6. MANDATORY ENGINEERING PRINCIPLES
Preserve working functionality · Incremental migration · Provider independence ·
Security by design · Tenant isolation · Deterministic business operations ·
Event-driven architecture where appropriate · Durable execution · Cost-aware
design · Idempotency · Auditable operations · Evidence-based execution ·
Backward-compatible migrations · Minimal justified dependencies · Test-driven
development · Avoid unnecessary overengineering.
**استخدم البرمجة التقليدية في كل ما يُنفَّذ برمجيًا؛ وLLM فقط عند الحاجة الحقيقية
للفهم/الاستنتاج/التخطيط/التحليل/توليد المحتوى.**

## 7. ORGANIZATION AND WORKFORCE MANAGEMENT
نظام متكامل لإدارة الشركة وموظفيها يدعم: Business Owner/CEO · Human Employees · AI
Employees · Departments · Teams · Job Positions · Direct Managers · Reporting
Lines · Organizational Hierarchy · Roles and Permissions · Delegation · Employee
Lifecycle. المدير المباشر قد يكون بشريًا أو وكيل AI. امنع الحلقات غير الصالحة في
الهيكل. كل موظف يملك Agent Profile حقيقيًا في DB يدعم: Agent ID & Tenant ID · Name
& Avatar · Job Title · Department & Team · Manager · Job Description ·
Responsibilities · Goals & KPIs · Instructions · Skills · Tools · Permissions ·
Model Preferences · Memory Policies · Working Schedule · Autonomy Level · Approval
Policies · Budget · Execution Limits · Status · Version · Activity History ·
Performance History · Created/Updated timestamps. اجعل الملفات قابلة للمراجعة
والإصدار والتعديل والتراجع. **لا تختلق أسماء موظفين أو تعرض موظفين بلا سجل فعلي.**

## 8. NATIVE HR AGENT
وكيل الموارد البشرية هو المسار الرئيسي لإنشاء/تعيين/إدارة موظفي AI. راجع Conductor
الحالي وحدّد الاستفادة منه دون تكرار المسؤوليات. افصل منطقيًا: **HR Agent** (تصميم
القوى العاملة والتوظيف ودورة الحياة) عن **Executive/Conductor Agent** (التنسيق
والتفويض وتشغيل الأعمال). يمكن اشتراكهما في خدمات Provisioning مع صلاحيات واضحة.
عند إنشاء المنشأة يُوفَّر HR Agent بطريقة Bootstrap آمنة حتمية وفق الباقة. يجب أن
يفهم مختلف الوظائف القابلة للتنفيذ الرقمي لا مجرد قوالب ثابتة، ويتحدث معه المستخدم
طبيعيًا.

خطوات HR Agent: (1) فهم الاحتياج (2) تحليل الوظيفة (3) الأسئلة الضرورية (4) الوصف
الوظيفي (5) المسؤوليات والمهارات (6) الأدوات المطلوبة (7) التحقق من توفّرها (8)
اقتراح المدير (9) النموذج المناسب (10) تقدير التكلفة (11) KPIs (12) ميزانية الموظف
(13) الصلاحيات والاستقلالية (14) المناقشة والتعديل (15) حفظ المقترح (16) انتظار
الاعتماد (17) تنفيذ التعيين فعليًا (18) التحقق من النجاح (19) Onboarding (20)
التفعيل والظهور في الهيكل.

Recruitment Lifecycle: Need → Discussion → Job Proposal → Revision → Owner
Approval → Provisioning → Onboarding → Activation. Job Proposal كيان حقيقي منظم
قابل للإصدار، بـStructured Outputs. **لا يُنشأ موظف لم يعتمد المالك تعيينه.**
الاعتماد يرتبط بالإصدار المحدد؛ التعديل الجوهري → اعتماد جديد. تحقّق من
Entitlements/الميزانية/الصلاحيات قبل التعيين. دورة الحياة تشمل بعد التعيين:
Training · Skill updates · Job description changes · KPI reviews · Performance
evaluation · Reassignment · Promotion recommendations · Suspension · Offboarding ·
Archiving. **لا تمنح HR Agent صلاحية تصعيد امتيازاته أو تعديل قيوده الأمنية.**

## 9. AGENT OPERATING ENGINE
محرك وكلاء موثوق يضاهي OpenClaw والأنظمة المتخصصة مع متطلبات SaaS تجارية. راجع
`OPENCLAW_PARITY.md` لكن **لا تعتبر التكافؤ المكتوب دليلًا كافيًا**؛ أنشئ Capability
Matrix فعلية واختبر القدرات. طوّر/رمّم: Agent Runtime · Harness · Registry ·
Session Management · Context Management · Memory Engine · Knowledge Engine · Skills
Registry · Tool Registry · MCP Client & Server · Scheduling · Event Engine · Goal
Engine · Task Engine · Delegation · Multi-Agent Collaboration · Execution State ·
Durable Execution · Checkpoints · Verification · Approvals · Policy Enforcement ·
Artifact Management · Observability · Evaluations. لا يلزم أن يكون كل مكون خدمة
مستقلة. راجع `runToolLoop`/`runToolLoopStream` والمداخل. **كل مسارات التشغيل (chat
عام، مهام مجدولة، Studio) تمرّ عبر سياسات مركزية مشتركة؛ لا مسار يتجاوز الصلاحيات/
الميزانية/المحاسبة.**

## 10. EXECUTION AND AUTONOMY
أربعة أنماط تشغيل: On-demand · Scheduled · Event-driven · Goal-driven. دورة موحدة:
Trigger → Context → Planning → Policy Validation → Execution → Verification →
Deliverables → Completion/Recovery. دعم: Run ID · Task ID · Goal ID · Step ID ·
Agent ID · Execution State · Checkpoints · Pause/Resume · Cancellation · Timeouts ·
Retry Policies · Max Iterations · Max Tool Calls · Token Budgets · Monetary
Budgets · Deadlines · Stop Conditions · Dead Letter Handling · Recovery. **لا
حلقات تفكير/تنفيذ غير منتهية.** مستويات الاستقلالية: L0 Advisor · L1 Drafting
Assistant · L2 Supervised Execution · L3 Autonomous within Policies · L4
Management and Delegation. هذه واجهة لتجميع السياسات ولا تحل محل Permission
Enforcement البرمجي.

## 11. DURABLE EXECUTION AND JOB INFRASTRUCTURE
التعافي الحالي على مستوى المهمة لا كل الخطوات — فجوة يجب معالجتها. ادعم **Step-level
Durability** عند الحاجة. سجّل نتائج الخطوات والآثار الجانبية بصورة دائمة؛ عند تعطل
Worker/الخادم استعد التنفيذ من آخر حالة مؤكدة. قيّم: Existing PostgreSQL task infra
· PostgreSQL-based durable queues · pg-boss · Transactional Outbox · Vercel AI SDK
durable execution · Mastra Workflows · بدائل مبرّرة. **لا Redis/خدمة خارجية دون
حاجة مثبتة.** لا ادّعاء Exactly-once للخدمات الخارجية دون آلية. اعتمد: Idempotency
Keys · Distributed Leases · Atomic Claiming · Fencing · Durable Step State ·
Reconciliation · Safe retries · Concurrency Controls. اختبر تعطّل Worker أثناء
عملية ذات أثر جانبي، وتأكد من عدم تكرار إنشاء السجلات/الرسائل/الخصم.

## 12. MEMORY AND COMPANY BRAIN
طوّر نظام الذاكرة بدل استبداله. ادعم: Working · Conversation · Episodic · Semantic
· Procedural · Agent Private · Department · Shared Company Memory. طوّر CompanyDNA
إلى **Company Brain**: بيانات المنشأة · الرؤية/الاستراتيجية · المنتجات/الخدمات ·
الأسعار · SOPs · السياسات · المعرفة المؤسسية · القرارات السابقة · معلومات السوق ·
الملفات المعتمدة · أسلوب التواصل · المعرفة التي يحتاجها الموظفون. **لا تحقن كامل
البيانات في كل استدعاء.** اعتمد: Scoped Retrieval · Relevance Thresholds · Context
Compression · Summarization · Token Budgets · Provenance · Retention Policies ·
Memory Versioning. راجع ارتباط Embeddings بـVertex وأضف Provider Abstraction عند
الحاجة. تعامل مع اختلاف أبعاد المتجهات/النماذج **ولا تخلط Embeddings غير متوافقة في
فهرس واحد**؛ قدّم خطة Re-embedding متوافقة. طبّق Tenant Isolation وAccess Policies
قبل أي استرجاع.

## 13. SKILLS AND TOOLS
راجع Skills الحالية وطوّر Skills Registry مركزيًا. المهارات تتضمن: Instructions ·
Procedures · Knowledge · Templates · Required Tools · Expected Outputs · Validation
Rules · Approved Scripts. ادعم SKILL.md/المعايير المفتوحة عند ثبوت الفائدة. كل
Skill: ID · Version · Scope · Dependencies · Permissions · Configuration ·
Evaluation. طوّر Tool Registry بدل تكرار `tools.ts`. كل Tool: Input/Output Schema ·
Required Permissions · Business Validation · Side-effect Classification ·
Idempotency Policy · Timeout · Cost Policy · Approval Requirements · Verification
Policy · Audit Configuration. **كل أداة تمر عبر نقطة إنفاذ مركزية. لا وصول عام
للوكلاء إلى DB؛ استدعِ نفس خدمات الأعمال التي تستخدمها واجهات البشر.**

## 14. MCP AND EXTERNAL INTEGRATIONS
حافظ على MCP Client وطوّره. أضف **MCP Server** خاصًا بـBZNSS يتيح للوكلاء الخارجيين
المعتمدين الوصول للوظائف المسموح بها. ادعم: Tenant-scoped Authentication · OAuth ·
Tool Discovery · Tool-level Permissions · Read/write classifications · Rate
Limiting · Entitlement Enforcement · Usage Metering · Audit Logging · Credential
Management · Connection Testing. **MCP ليس بديلًا عن Domain Services؛** كل العمليات
تخضع لقواعد الأعمال والصلاحيات نفسها. تعامل مع MCP Servers/الأدوات الخارجية كحدود
أمنية غير موثوقة افتراضيًا؛ امنع SSRF وتسرّب الأسرار والتنفيذ غير المصرح به.

## 15. SCHEDULER AND EVENT ENGINE
طوّر الجدولة وراجع الاعتماد على setInterval واستقصاء PostgreSQL. ادعم: Cron Jobs ·
One-time · Recurring · Timezones · Working Hours · Event Triggers · Webhooks ·
Conditional Execution · Delayed Tasks · Queue Priorities · Missed Job Handling ·
Distributed Locking · Duplicate Prevention · Execution History. الجداول تبقى بعد
إعادة التشغيل. وفّر Heartbeat وظيفيًا عند الحاجة. **لا تستدعِ LLM في كل Heartbeat
بلا مهمة/حدث يستدعيه.** أمثلة أحداث: New Customer/Order/Booking/Lead · Opportunity
Changed · Payment Received · Approval Granted · Task Completed · Goal Deadline
Approaching. امنع حلقات الأحداث غير المنتهية.

## 16. TASKS, GOALS AND MULTI-AGENT COLLABORATION
المهام تدعم: Direct · Recurring · Subtasks · Dependencies · Priorities · Deadlines
· Acceptance Criteria · Assignment · Delegation · Progress · Results · Verification
· Failure Reasons · Deliverables. كل Goal: Owner · Assigned Agents · Success
Criteria · KPIs · Deadline · Budget · Review Schedule · Stop Conditions. الوكلاء
يدعمون: Agent-to-Agent Messages · Handoffs · Task Delegation · Shared Goals ·
Escalation · Team Collaboration · Supervisor Agents. قيّم الحاجة لـFirst-class
Handoffs/Workflow Graphs مقابل آلية التفويض الحالية عبر DB — **لا تعتمد إطارًا
لمجرد وجود الميزة.** امنع التفويض الدائري والتصعيد غير المصرح به. **الميزانية تُطبَّق
على المهمة الأم والفرعية مجتمعة وفق السياسة.**

## 17. INTERNAL COMMUNICATION AND AGENT INBOX
بيئة تواصل داخلية تحاكي العمل داخل الشركات: Owner-to-Agent Chat · Agent-to-Agent
Messages · Department/Team Channels · Mentions · Internal Requests · Escalations ·
File Sharing · Structured Meeting Workflows where justified. كل موظف يملك Agent
Inbox وPersonal Workspace: New/Active/Scheduled/Delegated Tasks · Requests from
Other Agents · Pending Approvals · Notifications · Completed Work · Deliverables ·
Goals. **الرسائل الداخلية مرتبطة بمهام/أهداف واضحة عند طلب التنفيذ؛ لا تجعل الوكلاء
يتحدثون بلا هدف أو حدود (استهلاك غير ضروري).**

## 18. RELIABILITY AND VERIFICATION
**متطلب إلزامي وأولوية قبل التوسع.** راجع مشاكل اختلاق الوكلاء/المهام/النتائج
السابقة. **لا يجوز للوكيل ادّعاء تنفيذ عملية دون دليل موثوق:** إنشاء موظف→Agent ID
حقيقي · مهمة→Task ID · موعد→Calendar Event ID · تقرير→Artifact ID · عميل→CRM
Record ID · رسالة→نتيجة موثوقة من المزوّد. طبّق: Model-level Structured Outputs ·
Schema Validation · Tool Result Validation · Postcondition Checks · Read-after-write
Verification · Deterministic Counts · Idempotency · Evidence-based Completion ·
Error Classification · Regression Tests. **لا LLM للتحقق مما يُثبَت برمجيًا. لا
Evals بديلًا عن التحقق من نجاح العمليات. افصل حالة نجاح طلب النموذج عن حالة نجاح
العملية الفعلية.**

## 19. POLICY ENFORCEMENT AND APPROVALS
بعض قيود الإنفاق/العمليات الحساسة تعتمد على Prompt — تُغلق هذه الفجوة إلزاميًا.
أنشئ **Policy Enforcement Gate حتميًا قبل أي عملية** يتحقق من: Tenant Access ·
Agent Permissions · User Authority · Entitlements · Tool Permissions · Spending
Limits · Data Access · Approval Requirements · Resource Availability. **لا يملك
النموذج صلاحية تجاوز نتيجة Policy Gate.** العمليات الحساسة تتطلب موافقة عندما تحدد
السياسة ذلك بصرف النظر عن طلب النموذج. اربط الموافقة بالعملية ومعاملاتها المحددة؛
لا تغيير للعملية المعتمدة بعد الموافقة دون تحقق/اعتماد جديد. وفّر Approval Center
موحدًا للمالك.

## 20. BUSINESS MODULES
حافظ على كل الموديولات وطوّرها لتصبح **Agent-ready**: CRM · Contacts · Companies ·
Leads · Opportunities · Sales Pipeline · Store · Products · Orders · Services ·
Bookings · Digital Products · Customers · Calendar · Tasks · Quotations ·
Communications · Public Business Pages · Files · Reports · Knowledge · Business
Objects. كل موديول يدعم: Human Operations · Agent Operations · Shared Domain
Services · Permissions · Event Publishing · Validation · Audit · Entitlement
Enforcement. مثال: تسجيل عميل جديد يُشغّل موظف المبيعات تلقائيًا ليحلل ويؤهّل الفرصة
ويحدّث CRM وينشئ مهمة متابعة ويحفظ تقريرًا. **لا تجعل الوكلاء يعملون في نظام منفصل
عن الموديولات.**

## 21. WORKSPACES AND DELIVERABLES
مخرجات الموظفين لا تبقى محصورة في المحادثات. طوّر: Reports Center · Documents
Center · File Workspace · Media Library · Knowledge Center · Calendar · Tasks · CRM
Activities · Approval Center. المخرجات: Reports · PDF · Word · Spreadsheets ·
Images · Presentations · Structured Business Records · Calendar Events · Tasks ·
Quotations · Research Results. كل Artifact: Tenant/Agent/Task/Goal/Run ID · Type ·
Title · Description · Storage Reference · MIME Type · Size · Version · Checksum ·
Sources · Verification Status · Approval Status · Created At. راجع التخزين الحالي
واستفد من Object Storage الموجود؛ قيّم Cloudflare R2 وفق الأمان وسيادة البيانات.
وفّر المعاينة/التنزيل/البحث/الصلاحيات/الإصدارات. **لا تدّعِ إنشاء ملفات لم تُحفظ فعليًا.**

## 22. SAFE EXECUTION WORKSPACES
طوّر القدرة على: Code Execution · Document Generation · Spreadsheet Processing ·
File Processing · Browser Use · Web Research · Image Processing · Computer Use
where supported. قيّم Sandboxes محلية/Managed Runtimes/Claude Agent SDK/Claude
Managed Agents لهذه الاحتياجات. **لا تمنح الوكلاء وصولًا عامًا إلى:** Production
Shell · Docker Socket · Infrastructure Secrets · Unrestricted Network · Production
Database. طبّق CPU/Memory/Network/Time Limits. اعزل كل مساحة عمل حسب المستأجر
والمهمة. **لا تعتبر Claude Managed Agents اعتمادًا للنواة الأساسية.**

## 23. BZNSS COMMAND CENTER
تجربة تفاعلية تشبه إدارة شركة حقيقية لا Dashboard تقليدي، بأربعة أوضاع:
- **23.1 Virtual Office:** مكتب افتراضي تفاعلي للشركة وأقسامها وموظفيها؛ يظهر
  الموظفون في مساحات العمل، وتتغير حالتهم بصريًا وفق النشاط الفعلي؛ النقر يفتح
  الملف/المهام/المحادثات/المخرجات. تجربة احترافية لا بطاقات ثابتة. قيّم 2D/Isometric
  وفق الأداء؛ **لا تبدأ 3D معقدًا دون مبرر.**
- **23.2 Organizational Chart:** هيكل تفاعلي حقيقي من بيانات الشركة: Owner ·
  Departments · Managers · Teams · Agents · Reporting Lines · Active Tasks · Status
  · Delegation. توسعة/طي/بحث/تنقل.
- **23.3 Interactive Radar:** حالة القوى العاملة/العمليات: Active Agents/Runs ·
  Pending Approvals · Failed Executions · Blocked Tasks · Scheduled Work ·
  Operational Risks · Budget Alerts · Collaboration. قواعد تمثيل واضحة؛ **لا مواقع
  عشوائية أو مؤشرات خطر غير مستندة للبيانات.**
- **23.4 Performance Center:** Employee Performance · Task Completion · Verified
  Success Rate · Goal Achievement · Business Outcomes · Execution Duration · Costs
  · Token Usage · Credits · Budget Utilization · Deliverables · Failures ·
  Approvals. **كل الأرقام من بيانات حقيقية.**
- **23.5 Real-time State:** Idle · Queued · Planning · Executing · Waiting for
  Tool · Waiting for Agent · Awaiting Approval · Scheduled · Completed · Failed ·
  Paused · Budget Exhausted · Offline. استفد من TimelineEvent/ActivityEvent؛ حدّد
  مصدر الحقيقة لكل حالة ووحّد تدفق الأحداث؛ استخدم SSE/WebSocket؛ وفّر Snapshot
  أوليًا واستعادة الأحداث عند الانقطاع. **لا LLM لتحديث المؤثرات البصرية.** كل
  الأوضاع تستخدم نفس البيانات. دعم العربية/RTL/الإنجليزية والأجهزة.

## 24. UNIFIED AI GATEWAY
راجع AiProvider والمزودين. طوّر **AI Gateway مركزية** دون طبقات مكررة. المزودون:
Anthropic Claude · Google Gemini · Google Vertex AI · OpenAI · Future self-hosted
· Future providers. ادعم: Provider/Model/Capability Registry · Direct API
Connections · Streaming · Structured Outputs · Tool Calling · Multimodal ·
Embeddings · Model Routing · Health Checks · Rate Limits · Retries · Circuit
Breakers · Fallback Policies · Usage Metering · Budget Enforcement · Pricing · Cost
Reconciliation · Prompt Caching. **لا تفترض تساوي قدرات النماذج؛ استخدم Capability
Negotiation. لا تثبّت أسماء النماذج/الأسعار في Business Logic. صمّم Gateway بحيث لا
يمكن تجاوزها من أي موديول أو Agent Runtime.**

## 25. ANTHROPIC CLAUDE API — MANDATORY LIVE INTEGRATION
المالك يملك Claude API Key ورصيد API **$100 يتجدد شهريًا**. تجربة Claude API
الفعلية من أولويات التطوير. راجع Anthropic Adapter الموجود قبل إنشاء تكامل جديد.
نفّذ/أصلح: Authentication · Model Selection · Text Generation · Tool Calling ·
Structured Outputs · Streaming · Token Usage · Cost Accounting · Error Handling ·
Connection Testing · Agent Execution · Model Switching. الهدف: بعد اكتمال المرحلة،
الدخول لـBZNSS وتفعيل Claude واختيار النموذج وتشغيل موظف حقيقي. راجع وثائق Anthropic
الرسمية الحالية؛ **لا تخترع أسماء نماذج/أسعار/قدرات.** احتفظ بـGemini/Vertex/OpenAI.
اختيار المزود/النموذج من: Super Admin · Tenant Settings · Agent Settings · Module
Settings · Automatic Routing، بتسلسل سياسات واضح. **لا يختار المستخدم نموذجًا خارج
باقته؛ لا استبدال تلقائي بنموذج أغلى/مزود غير مصرح.** وفّر اختبار اتصال من لوحة
الإدارة. **لا تطلب المفتاح في المحادثة/الكود/Git؛** وفّر إدخالًا آمنًا (Secret
Manager/متغيرات بيئة/إعدادات إدارية مشفرة).

## 26. INTEGRATION GATEWAY
بوّابة موحدة للخدمات الخارجية، منفصلة منطقيًا عن AI Gateway مع بنية مشتركة. تدعم:
REST APIs · OAuth · Webhooks · MCP · External Search · Email · Messaging · Storage
· Other. لكل خدمة: Provider Definition · Credentials · Capabilities · Available
Modules · Allowed Plans · Permissions · Pricing · Usage Limits · Request/Response
Validation · Error Handling · Health Monitoring · Audit Logs. مقاييس تجارية: Per
Request/Token/Record/Minute/GB/Transaction · Subscription · Tiered Pricing. **كل
خدمة مدفوعة تمر عبر Usage Metering وBudget Enforcement.**

## 27. ENTITLEMENT ENGINE
راجع نظام الباقات الحالي وطوّر محرك استحقاقات ديناميكيًا. **Super Admin ينشئ/يعدّل
الباقات دون تغيير كود أو إعادة نشر.** ادعم: Module/Feature Access · Boolean
Entitlements · Numeric Limits · Usage Quotas · Agent/Human Seat/Concurrency Limits
· Model/Provider/Integration/MCP Access · Memory/Storage/Scheduled Job/Goal Limits
· Advanced Automation · Credits · Add-ons · Trials · Promotional Offers · Tenant
Overrides · Enterprise Plans. دعم Plan Versioning واحفظ تاريخ الباقات/الأسعار/
العقود. حدّد أثر الترقية/التخفيض/الإلغاء/الانتهاء. **لا تحذف بيانات العملاء تلقائيًا
عند خفض الباقة.** طبّق القيود من: Backend · Workers · Agent Runtime · Tools · AI
Gateway · Integration Gateway · MCP Server. **إخفاء الميزة من الواجهة ليس إنفاذًا؛
افصل Feature Flags الهندسية عن Entitlements التجارية.**

## 28. USAGE BILLING, CREDITS AND FINOPS
محاسبة التوكنز نقطة بداية غير كافية؛ لا بيع عدد موحد من التوكنز دون مراعاة اختلاف
التكلفة بين النماذج. طوّر **BZNSS AI Credits** أو وحدة مالية مناسبة. ميّز بين:
Provider Cost · Nominal/Actual Discounted Cost · Infrastructure Cost · External
Tool Cost · Customer Retail Charge · Included/Purchased Credits · Reserved Balance
· Settled Usage · Available Balance · Gross Margin. ادعم: Monthly Allowance ·
Credit Purchases/Expiration · Prepaid/Postpaid · Overage · Auto Top-up (بموافقة
صريحة) · Spending Limits · Tenant/Agent/Task Budgets · Budget Reservation · Usage
Settlement · Refunds · Adjustments · Invoices · Financial Reconciliation. راجع بنك
التوكنز وخطط انتقال الأرصدة دون فقدانها؛ **لا تحوّل الأرصدة إلى Credits دون سياسة
معتمدة.** كل Usage Event: Tenant/Agent/Run/Task/Step ID · Provider · Model · Module
· Input/Output Tokens · Cache Usage · Tool Usage · Runtime Usage · Pricing Version
· Provider Cost · Retail Charge · Currency · Idempotency Key · Timestamp. **حسابات
مالية دقيقة + Ledger قابل للتدقيق لا تحديث balance مباشر.** احجز التكلفة قبل
التنفيذ (تقدير محافظ) ثم سوِّ الفعلي؛ امنع الخصم المكرر والرصيد السالب؛ عالج التكلفة
غير المؤكدة عند الانقطاع؛ سجّل تكاليف الاستدعاءات الفاشلة القابلة للفوترة.

## 29. SUPER ADMIN PRICING CENTER
شاشة إدارة مركزية: Providers · API Credentials · Models · Capabilities · Model/
Module/Plan Availability · Provider/Retail Pricing · Input/Output/Cache/Embedding/
API Tool/Runtime/Storage Costs · Markups · Target Margins · Pricing Versions ·
Effective Dates · Currency Policies · Usage Alerts · Budget Controls. يجب معرفة:
تكلفة/ربحية كل منشأة · تكلفة كل موظف/موديول/نموذج/مهمة · ربحية كل باقة · الاستخدام
المتبقي · الإنفاق المتوقع. **لا تجعل رصيد Anthropic الترويجي أساسًا لتسعير تجاري
دائم؛ احتسب تكلفة مرجعية طبيعية حتى عندما تُغطّى الاستدعاءات برصيد ترويجي.**

## 30. CUSTOMER BILLING EXPERIENCE
المشترك يستطيع: مراجعة الباقة/الميزات/الحدود · مشاهدة الرصيد · استهلاك كل موظف ·
تحديد ميزانية الموظف/سقف تكلفة المهام · شراء رصيد/Add-ons · الترقية · سجل الاستهلاك
· الفواتير. عند نفاد الرصيد: **لا بدء أعمال مدفوعة جديدة خارج السياسة** · عرض سبب
الإيقاف · حفظ حالة الأعمال القابلة للاستئناف · السماح بشراء رصيد واستكمال العمل.
راجع تكاملات الدفع (Tap). **لا معاملات مالية حقيقية في الاختبارات دون اعتماد صريح.**

## 31. SECURITY AND TENANT ISOLATION
RLS موجود لكنه غير مفعّل بفاعلية — عالج ذلك. ادعم: Strong Tenant Isolation · Least
Privilege · RBAC/ABAC · Row-Level Security · Scoped Queries · Secure Service
Identities · Secret Encryption · Secure BYOK · Credential Rotation · Prompt
Injection Defense · SSRF Prevention · Sandbox Isolation · Egress Controls · Secure
File Access · Audit Logging · Rate Limiting · Data Retention · Tenant Export &
Deletion. راجع العزل في: Database · Cache · Queues · Jobs · Events · Memory ·
Vector Search · Files · Logs · MCP · Sessions · Sandboxes · Credentials · Usage
Ledger. **لا تعتمد على Prompt كوسيلة أمنية. لا تعتبر `where companyId` وحده دليلًا
كافيًا.** أضف اختبارات Cross-tenant فعلية. راجع سيادة البيانات ونقلها لمزودي النماذج.
**لا تدّعِ الامتثال لأي معيار قبل التحقق.**

## 32. COST OPTIMIZATION
طبّق: Model Routing · Context Optimization · Prompt Caching · Memory Retrieval ·
Token Budgets · Batch Processing · Event-driven Execution · Deterministic
Operations · Shared Knowledge · Deduplication · Max Iterations · Early Stop
Conditions · Concurrency Limits · Per-agent/Per-task Budgets. **لا أقوى نموذج لكل
المهام. لا LLM للعد/التحقق من السجلات/الحسابات المالية/قواعد العمل التقليدية. لا
تشغيل الوكلاء دون هدف/حدث/مهمة واضحة.**

## 33. OBSERVABILITY AND EVALUATIONS
طوّر ActivityEvent/TimelineEvent؛ حدّد مصادر الحقيقة ومنع التكرار. ادعم: Agent Runs
· Step Traces · Tool Calls · Model Calls · Execution Events · Queue/Error Metrics ·
Latency · Token/Financial Usage · Verification Outcomes · Quality Evaluations ·
Business KPIs. اربط العمليات بمعرفات مشتركة. سجلّ مفهوم لصاحب المنشأة + سجلّ تقني
للإدارة. **لا تعرض الأسرار/الحساس/تفكير النموذج الداخلي. قِس النجاح بنتائج الأعمال
لا عدد الرسائل/التوكنز.**

## 34. LIVE POC AND FRAMEWORK VALIDATION
الـPoC السابق نجح على Mock Providers فقط — ليس مقارنة نهائية. قبل اعتماد Vercel AI
SDK جهّز PoC معزولًا يشمل: Current AiProvider · Candidate Vercel AI SDK Adapter ·
Actual Anthropic Claude API · Actual Gemini API. اختبر: (1) Text Generation (2)
Structured Outputs (3) Tool Calling (4) Streaming (5) Actual Token Usage (6) Cost
Accounting (7) Provider Errors (8) Budget Enforcement (9) Permission Enforcement
(10) Real Database Record (11) Result Verification (12) Memory Retrieval (13) Model
Switching (14) Activity Events (15) Recovery. استخدم **قاعدة تطوير/اختبار مستقلة لا
Production.** راجع مشكلة غياب Git محليًا؛ **لا تعدّل/تستبدل مستودعًا بعيدًا دون
اعتماد.** جهّز خطة آمنة للفرع/النسخ الاحتياطية/التراجع. **ميزانية أولية محافظة ≤ $5
للاختبارات الحية الأولى، ولا تبدأ اختبارات مدفوعة حتى اعتماد الميزانية وتوفير المفتاح
بأمان.** قدّم تقدير تكلفة قبل الاختبار. **لا أرقام Mock لقياس التكلفة/Latency الفعلية.**

## 35. REQUIRED END-TO-END ACCEPTANCE SCENARIOS
- **A. Claude Activation:** Super Admin يضيف مفتاح Claude بأمان ويختبر الاتصال
  ويتيح نموذجًا للباقة؛ المستخدم يختار Claude لموظف؛ ينفّذ مهمة وتُسجَّل التكلفة
  والاستهلاك الفعليان.
- **B. HR Recruitment:** المالك يناقش HR Agent؛ وصف وظيفي قابل للتعديل؛ اعتماد
  المالك؛ إنشاء موظف حقيقي يظهر في الهيكل.
- **C. Business Execution:** موظف مبيعات يبحث، يحفظ عملاء/فرص حقيقية في CRM، ينشئ
  مهام متابعة، يقدّم تقريرًا محفوظًا.
- **D. Scheduled Work:** تقرير دوري مجدول يُنفَّذ في وقته ويُحفظ المخرج.
- **E. Durable Recovery:** تعطّل Worker أثناء التنفيذ؛ يستعيد النظام دون تكرار
  الآثار الجانبية المؤكدة.
- **F. Agent Collaboration:** مدير يفوّض مهمة لموظف آخر؛ تظهر العلاقة والنتيجة في
  السجل والمهمة الأصلية.
- **G. Entitlement Enforcement:** محاولة تجاوز حد الباقة؛ يرفض الخادم قبل التنفيذ.
- **H. Credit Exhaustion:** نفاد الرصيد؛ إيقاف العمل المدفوع وفق السياسة؛ شراء رصيد
  واستعادة العمل.
- **I. Mandatory Approval:** محاولة إجراء حساس دون موافقة؛ يمنع Policy Gate العملية
  حتى لو لم يطلب النموذج موافقة.
- **J. Tenant Isolation:** محاولة وصول لبيانات منشأة أخرى؛ ترفض كل المسارات.
- **K. Command Center:** تشغيل موظف فعلي؛ تظهر حالته الحقيقية في المكتب/الهيكل/
  الرادار؛ وتظهر النتائج/التكاليف/المخرجات بعد الاكتمال.
- **L. Provider Switching:** تغيير النموذج بين Claude وGemini؛ تبقى هوية الموظف/
  ذاكرته/مهامه/سجلّاته محفوظة وفق سياسة انتقال السياق.

## 36. IMPLEMENTATION PRIORITIES
راجع الأولويات وعدّلها وفق التبعيات الفعلية:
- **Phase 0** — Comprehensive Platform Audit and Architecture Baseline.
- **Phase 1** — Agent Reliability, Security, Policy Enforcement and Verification.
- **Phase 2** — AI Gateway, Vercel AI SDK Validation and Actual Claude Integration.
- **Phase 3** — Usage Metering, Budget Enforcement and Initial Entitlement Foundation.
- **Phase 4** — Durable Execution, Memory, Skills, Scheduler and MCP.
- **Phase 5** — HR Agent, Workforce Management and Organization.
- **Phase 6** — Agent Inbox, Communication, Business Modules and Deliverables.
- **Phase 7** — Goals and Advanced Autonomous Operations.
- **Phase 8** — Full Entitlement Engine, Credits, Billing, Payments and FinOps.
- **Phase 9** — Interactive Command Center and Performance Management.
- **Phase 10** — Advanced Safe Workspaces, Security Hardening, Load Testing, Production Readiness.

**يجب توفير الحد الأدنى الإلزامي من الأمان والمحاسبة والميزانيات قبل تفعيل الوكلاء
المستقلين. قدّم Vertical Slice مبكرًا يسمح بتجربة Claude مع موظف حقيقي في بيئة
اختبار دون انتظار اكتمال كل المراحل.**

## 37. DOCUMENTATION AND ARCHITECTURE RECORDS
احفظ هذه الرؤية كمرجع رئيسي (`docs/BZNSS_MASTER_PRODUCT_VISION.md` — هذه الوثيقة).
حدّث الوثائق المناسبة دون تكرار. التغطية المطلوبة: Current/Target Architecture ·
Agent Runtime · Framework Decision ADR · Provider Gateway · Integration Gateway ·
Anthropic Integration · Workforce and HR · Organization · Memory and Company Brain
· Skills and MCP · Durable Execution · Scheduling · Communication · Entitlements ·
Billing and Credits · Pricing and FinOps · Workspaces and Deliverables · Command
Center · Security · Database Migration · Testing · Implementation Roadmap ·
Production Runbook. **حدّد مصدر الحقيقة لكل وثيقة وتجنّب التعارض.**

## 38. IMMEDIATE NEXT ACTION
لا تبدأ تنفيذ كل المتطلبات دفعة واحدة. ابدأ بـ:
1. احفظ الوثيقة داخل المستودع. ✅ (هذه الوثيقة)
2. راجع كل الدراسات السابقة.
3. نفّذ تدقيقًا تكميليًا للموديولات التي لم تشملها دراسة محرك الوكلاء.
4. أنشئ **Requirements Traceability Matrix** تغطي كل متطلبات هذه الوثيقة.
5. صنّف كل متطلب: VERIFIED_WORKING · IMPLEMENTED_UNVERIFIED · PARTIALLY_IMPLEMENTED
   · UI_ONLY · STUB_OR_MOCK · NOT_IMPLEMENTED · BROKEN · UNVERIFIED.
6. اربط كل نتيجة بالأدلة ومسارات الملفات والاختبارات.
7. حدّد ما نحتفظ به/نرمّمه/نضيفه.
8. حدّد الثغرات الحرجة.
9. راجع توصية Vercel AI SDK في ضوء الرؤية الكاملة.
10. جهّز ADR مبدئيًا وخطة تحقق حي.
11. أعد Target Architecture.
12. أعد Database Evolution Plan.
13. أعد Security Model.
14. أعد خطة تنفيذ مرحلية بـPRs صغيرة.
15. أعد Acceptance Criteria لكل مرحلة.
16. حدّد القرارات التي تحتاج اعتماد المالك.
17. قدّم ملخصًا تنفيذيًا بالعربية.

**لا تثبّت حزمًا أو تغيّر معمارية الإنتاج أو تبدأ اختبارًا مدفوعًا قبل تقديم الخطة
واعتماد القرارات الضرورية. لا تعتبر وجود كود/وثيقة/واجهة دليلًا على اكتمال الميزة.**
بعد اعتماد الخطة، نفّذ المراحل تدريجيًا باختبارات فعلية وتوثيق واضح وإمكانية تراجع.
الهدف: نظام تشغيل تجاري موثوق تعمل فيه موظفو AI فعليًا، يتعاونون ويحققون أهدافًا
ويحفظون نتائجهم ويخضعون لصلاحيات وميزانيات ومحاسبة دقيقة — **منتج SaaS حقيقي قابل
للبيع والتوسع، لا Demo أو محاكاة بصرية.**
