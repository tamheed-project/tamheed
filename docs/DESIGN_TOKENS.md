# الهوية البصرية

المرجع المرئي: لوحة التصميم <https://claude.ai/artifact/VHPfQ4nkxQBAJ9G6CjVDMm>. القيم هنا هي نفسها في `apps/web/src/styles.css`.

## الشعار

فقاعة حوار تحتضن حرف «ت». النقطة البيضاء صوت المريض، والمرجانية مساعدة الذكاء. الملفات: `apps/web/public/favicon.svg` و`apps/web/src/components/Logo.tsx` وأيقونات PNG في `apps/web/public/icons/`.

## الألوان

| الرمز في Tailwind | القيمة | الاستخدام |
| --- | --- | --- |
| `primary` | #0E7C72 | الأزرار، الروابط، شريط الاكتمال |
| `deep` | #0B3B37 | العناوين، القائمة الجانبية، رأس الترحيب |
| `coral` | #F2765A | لمسات فقط، لا نصوص |
| `ai` | #6D4AE0 | كل ما يولّده الذكاء |
| `mint` | #E8F6F3 | الخيار المحدد، خلفيات الأيقونات |
| `ground` | #F6F8F7 | خلفية الصفحات |
| `ink` | #102A27 | النص الرئيسي |
| `muted` | #4F6662 | النص الثانوي |
| `line` | #DCE5E3 | الحدود |
| `danger` | #C62828 | علامات الخطر فقط |
| `warning` | #B45309 | يحتاج توضيحًا، كلمة غير مؤكدة |
| `success` | #15803D | تم، مكتملة |

## الخطوط

- العناوين والشعار: Readex Pro (600–700).
- النصوص: IBM Plex Sans Arabic (400–600). المريض 18px فأكثر، الطبيب 15–16px.

## الأيقونات

lucide-react بسماكة 1.8. الربط المعتمد:

| المعنى | الأيقونة |
| --- | --- |
| وصف الحالة | `MessageSquareText` |
| تسجيل صوتي | `Mic` |
| كتابة | `Keyboard` |
| مولّد بالذكاء | `Sparkles` |
| إعادة التسجيل | `RotateCcw` |
| التالي / رجوع | `ArrowLeft` / `ArrowRight` |
| تم | `CircleCheck` |
| علامة خطر | `TriangleAlert` |
| اتصال طوارئ | `Phone` |
| يحتاج توضيحًا | `CircleHelp` |
| الملخص | `FileText` |
| كلام المريض | `Quote` |
| اعتماد | `ShieldCheck` |
| تعديل / طباعة | `PenLine` / `Printer` |
| المواعيد | `CalendarClock` |
| إرسال / نسخ الرابط | `Send` / `Link` |
| المريض / الطبيب / الاستقبال | `User` / `Stethoscope` / `Users` |
| أسئلة إلزامية | `ListChecks` |
| الاستهلاك / الإعدادات | `Gauge` / `SlidersHorizontal` |
