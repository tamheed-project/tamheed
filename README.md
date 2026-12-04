# تمهيد (Tamheed)

نظام مقابلة طبية أولية قبل الموعد. يصف المريض حالته بحرية، بالكتابة أو بصوته وبلهجته، ثم يسأله الذكاء الاصطناعي عمّا ينقص سؤالًا بعد سؤال. وقبل أن يدخل المريض يجد الطبيب ملخصًا منظمًا، كل جملة فيه مربوطة بكلام المريض الأصلي.

> القرار الطبي والتشخيص بيد الطبيب دائمًا. النظام لا يشخّص ولا ينصح المريض.

## الحالة الحالية

هذا **هيكل البداية** للمشروع. فيه قاعدة البيانات وسياساتها، ودوال الخادم الأساسية، وموجّه الذكاء الاصطناعي، وهيكل الواجهة، وأدوات المرحلة صفر. ما جُرِّب منه وما لم يُجرَّب مكتوب في [CURRENT_STATUS_HANDOVER.md](CURRENT_STATUS_HANDOVER.md).

## اقرأ أولًا

| الملف | لمن | ماذا فيه |
| --- | --- | --- |
| [AI_PROJECT_CONTEXT.md](AI_PROJECT_CONTEXT.md) | أي مطوّر أو مساعد ذكاء اصطناعي | السياق الكامل والقرارات والقيود |
| [AGENTS.md](AGENTS.md) | وكلاء البرمجة (Claude Code، Codex…) | قواعد العمل في هذا المستودع |
| [CURRENT_STATUS_HANDOVER.md](CURRENT_STATUS_HANDOVER.md) | من يستلم العمل | أين توقفنا وما الخطوة التالية |
| [docs/PHASES.md](docs/PHASES.md) | الجميع | خطة المراحل البرمجية بالتفصيل |

## التقنيات

- **الواجهة:** React + Vite + TypeScript، تطبيق ويب قابل للتثبيت (PWA)، Tailwind CSS، أيقونات lucide-react. تُستضاف كملفات ثابتة (Cloudflare).
- **الخادم والبيانات:** Supabase: قاعدة PostgreSQL مع RLS، والدخول (Auth)، ودوال Edge Functions (Deno).
- **الذكاء الاصطناعي:** Groq (GPT-OSS 120B وQwen 3.8 27B وWhisper Large v3)، وCloudflare Workers AI احتياطيًا للصوت. لا OpenAI API.

## البدء السريع (تطوير محلي)

المتطلبات: Node.js 22، و[Supabase CLI](https://supabase.com/docs/guides/local-development)، وDocker (لتشغيل Supabase محليًا).

```bash
# 1. الاعتماديات
npm install

# 2. Supabase محليًا (يطبّق الترحيلات تلقائيًا)
supabase start

# 3. متغيرات البيئة
cp .env.example apps/web/.env.local                       # ضع فيه URL والمفتاح العام من مخرجات supabase start
cp supabase/functions/.env.example supabase/functions/.env  # ضع GROQ_API_KEY

# 4. دوال الخادم
supabase functions serve --env-file supabase/functions/.env

# 5. الواجهة
npm run dev
```

ثم افتح `http://localhost:5173/clinic/login`، وأنشئ حساب الطبيب الأول من لوحة Supabase المحلية (Studio)، وسجّل الدخول، وأكمل «إعداد العيادة».

## الأوامر

| الأمر | ماذا يفعل |
| --- | --- |
| `npm run dev` | تشغيل الواجهة محليًا |
| `npm run build` | بناء الواجهة للنشر |
| `npm run typecheck` | فحص الأنواع في الواجهة |
| `npm run test:shared` | اختبارات منطق الخادم المشترك (العربية، علامات الخطر، فحص الأسئلة) |
| `npm run prompt-lab` | تجربة تعليمات المقابلة في الطرفية مع Groq |
| `npm run stt-eval` | تقييم دقة تفريغ الصوت على تسجيلاتك |

### مقارنة Gemini بحالات وهمية

ضع `GEMINI_API_KEY` في ملف محلي متجاهل من Git باسم `.env.gemini` في جذر المشروع. النموذج الافتراضي هو `gemini-3.1-flash-lite` ويمكن اختياريًا تحديده بـ `GEMINI_LAB_MODEL`. أنشئ مجلد `supabase/.temp` إن لم يوجد، واختر حالة من مجموعة الاختبار المدمجة باستخدام `--case-id`.

```bash
deno run --config supabase/functions/deno.json --node-modules-dir=none --allow-env --allow-read=. --allow-write=supabase/.temp --allow-net=generativelanguage.googleapis.com --env-file=.env.gemini scripts/prompt-lab/run.mjs --provider gemini --acceptance --case-id negation-headache-not-sudden --results supabase/.temp/gemini-comparison.jsonl
```

يدعم مسار Gemini الحالات الوهمية المدمجة بأجوبتها الثابتة فقط. تحفظ نتائجه باسم وبصمة منفصلين عن نتائج قبول Groq، وتبقى وظائف المرضى على المزوّد الحالي. استخدم `--dry-run` لفحص الاختيار والبصمة دون اتصال.

## هيكل المستودع

```text
apps/web/                 الواجهة: شاشات المريض ولوحة الطبيب
supabase/migrations/      الجداول والسياسات والدوال (SQL)
supabase/functions/       دوال الخادم: patient-session, interview-turn, transcribe, summarize
supabase/functions/_shared/  الموجّه، التعليمات، علامات الخطر، الفحص، المخططات
scripts/stt-eval/         تقييم تفريغ اللهجات (المرحلة 0)
scripts/prompt-lab/       مختبر تعليمات المقابلة (المرحلة 0)
tests/                    اختبارات Node للمنطق المشترك
docs/                     الخطة، المعمارية، تصميم الذكاء، الهوية، الخصوصية، القرارات
```

## روابط

- مقترح المشروع الكامل: <https://claude.ai/artifact/2BWRuvMrb8trCXNizVGjpw>
- الهوية والشاشات (لوحة التصميم): <https://claude.ai/artifact/VHPfQ4nkxQBAJ9G6CjVDMm>
