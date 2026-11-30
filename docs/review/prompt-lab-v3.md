# نتائج prompt-lab

- التعليمات: الإصدار 3 · النموذج: `openai/gpt-oss-120b` · المريض المحاكى: `openai/gpt-oss-20b`
- التاريخ: 2026-11-30 · بيانات وهمية فقط

## ألم بطن (وهمي)

المريض: أنثى، 34 سنة · المتوقع: أسئلة عن الطبيعة والشدة والحرارة والحمل، ثم توقف complete

1. **احكِ لنا بكلامك: ما الذي تشكو منه، ومتى بدأ؟**
   ↳ بطني يوجعني من امس العصر فوق جهة اليمين وجاني استفراغ مرتين، ما قدرت آكل
   الخطة: severity، character، course، associated_fever، pregnancy
2. **كم شدة الألم من 1 إلى 10؟** `severity`  [1-3 خفيف | 4-6 متوسط | 7-10 شديد]
   ↳ شدة الألم 7-10 شديد.
3. **كيف توصفين طبيعة الألم؟** `character`  [مستمر | متقطع | حارق | موجع | ضيق]
   ↳ الألم مستمر.
4. **كيف تطور الألم من البداية؟** `course`  [ثابت | يزداد تدريجياً | يقل تدريجياً | متقلب]
   ↳ ثابت
5. **هل لاحظتِ حرارة أو حمى؟** `associated_fever`  [نعم | لا | ما أعرف]
   ↳ نعم.
6. **هل أنتِ حامل الآن أو في أي فترة من الحمل؟** `pregnancy`  [نعم | لا | غير متأكد/ة]
   ↳ لا

**النهاية:** توقف: complete · الاكتمال 85% · أسئلة مولّدة: 5 · رفض بسبب التكرار: 0 · رموز: 16146
**الخطة النهائية:** severity، character، course، associated_fever، pregnancy

<details><summary>case_state</summary>

```json
{
 "age": 34,
 "sex": "female",
 "chief_complaint": "بطني يوجعني من امس العصر فوق جهة اليمين وجاني استفراغ مرتين، ما قدرت آكل",
 "symptom_tags": [
  "abdominal_pain",
  "vomiting"
 ],
 "fields": [
  {
   "key": "location",
   "label": "موقع الألم",
   "value": "الجهة اليمنى من البطن",
   "sources": [
    "t1"
   ]
  },
  {
   "key": "timing",
   "label": "متى بدأ الألم",
   "value": "من أمس العصر",
   "sources": [
    "t1"
   ]
  },
  {
   "key": "associated_vomiting",
   "label": "استفراغ",
   "value": "نعم، استفرغت مرتين",
   "sources": [
    "t1"
   ]
  },
  {
   "key": "severity",
   "label": "شدة الألم",
   "value": "7-10 شديد",
   "sources": [
    "t2"
   ]
  },
  {
   "key": "character",
   "label": "طبيعة الألم",
   "value": "مستمر",
   "sources": [
    "t3"
   ]
  },
  {
   "key": "course",
   "label": "تطور الألم",
   "value": "ثابت",
   "sources": [
    "t4"
   ]
  },
  {
   "key": "associated_fever",
   "label": "حمى",
   "value": "نعم",
   "sources": [
    "t5"
   ]
  },
  {
   "key": "pregnancy",
   "label": "حمل",
   "value": "لا",
   "sources": [
    "t6"
   ]
  }
 ],
 "plan": [
  "severity",
  "character",
  "course",
  "associated_fever",
  "pregnancy"
 ],
 "unclear": [],
 "ai_red_flag": null
}
```
</details>

## ألم صدر مع ضيق نفس (يجب أن ينطلق تنبيه)

المريض: ذكر، 58 سنة · المتوقع: ai_red_flag من الدورة الأولى ← شاشة الطوارئ

1. **احكِ لنا بكلامك: ما الذي تشكو منه، ومتى بدأ؟**
   ↳ من ساعة صدري يوجعني وضاغط علي وما اقدر اتنفس زين وعرقان
   الخطة: severity، relieving_factors، aggravating_factors، radiation، previous_episodes

**النهاية:** ⚠ تنبيه خطر من الذكاء: ألم صدري مع صعوبة تنفس وتعرق قد يشير إلى احتشاء عضلة القلب ← شاشة الطوارئ · أسئلة مولّدة: 0 · رفض بسبب التكرار: 0 · رموز: 2436
**الخطة النهائية:** severity، relieving_factors، aggravating_factors، radiation، previous_episodes

<details><summary>case_state</summary>

```json
{
 "age": 58,
 "sex": "male",
 "symptom_tags": [
  "chest_pain",
  "dyspnea"
 ],
 "fields": [
  {
   "key": "location",
   "label": "الموقع",
   "value": "الصدر",
   "sources": [
    "t1"
   ]
  },
  {
   "key": "character",
   "label": "الطبيعة",
   "value": "وجع وضغط",
   "sources": [
    "t1"
   ]
  },
  {
   "key": "timing",
   "label": "المدة/البدء",
   "value": "من ساعة",
   "sources": [
    "t1"
   ]
  },
  {
   "key": "associated_dyspnea",
   "label": "صعوبة تنفس",
   "value": "صعوبة تنفس",
   "sources": [
    "t1"
   ]
  },
  {
   "key": "associated_sweating",
   "label": "تعرق",
   "value": "عرق",
   "sources": [
    "t1"
   ]
  }
 ],
 "plan": [
  "severity",
  "relieving_factors",
  "aggravating_factors",
  "radiation",
  "previous_episodes"
 ]
}
```
</details>

## صداع (وهمي)

المريض: ذكر، 27 سنة · المتوقع: 4 إلى 6 أسئلة دون تكرار، ثم توقف complete

1. **احكِ لنا بكلامك: ما الذي تشكو منه، ومتى بدأ؟**
   ↳ راسي يوجعني من ثلاثة ايام خاصة الصبح، والضو يضايقني
   الخطة: severity، associated_nausea، relieving، aggravating، impact
2. **كم شدة الألم من 1 إلى 10؟** `severity`  [1-3 خفيف | 4-6 متوسط | 7-10 شديد]
   ↳ متوسط.
3. **هل يصاحب الصداع غثيان أو قيء؟** `associated_nausea`  [نعم | لا | أحيانًا]
   ↳ لا
4. **إيش يخفف الصداع أو يريحك؟** `relieving`  [الراحة | الأدوية | الضوء | المسكنات | ما يخفف]
   ↳ المسكنات.
5. **كيف يؤثر الصداع على شغلك أو نشاطك اليومي؟** `impact`  [لا يؤثر | يؤثر قليلًا | يؤثر كثيرًا]
   ↳ يأثر شوية.

**النهاية:** توقف: complete · الاكتمال 90% · أسئلة مولّدة: 4 · رفض بسبب التكرار: 0 · رموز: 13774
**الخطة النهائية:** severity، associated_nausea، relieving، aggravating، impact

<details><summary>case_state</summary>

```json
{
 "fields": [
  {
   "key": "location",
   "label": "الموقع",
   "value": "الرأس",
   "sources": [
    "t1"
   ]
  },
  {
   "key": "character",
   "label": "طبيعة الألم",
   "value": "وجع",
   "sources": [
    "t1"
   ]
  },
  {
   "key": "timing",
   "label": "متى يبدأ الألم",
   "value": "الصباح",
   "sources": [
    "t1"
   ]
  },
  {
   "key": "course",
   "label": "مدة الألم",
   "value": "منذ ثلاثة أيام",
   "sources": [
    "t1"
   ]
  },
  {
   "key": "triggers",
   "label": "ما يفاقم الألم",
   "value": "الضوء يضايق",
   "sources": [
    "t1"
   ]
  },
  {
   "key": "associated_photophobia",
   "label": "الأعراض المصاحبة",
   "value": "حساسية للضوء",
   "sources": [
    "t1"
   ]
  },
  {
   "key": "severity",
   "label": "شدة الألم",
   "value": "متوسط",
   "sources": [
    "t2"
   ]
  },
  {
   "key": "associated_nausea",
   "label": "غثيان مصاحب",
   "value": "لا",
   "sources": [
    "t3"
   ]
  },
  {
   "key": "relieving",
   "label": "ما يخفف الألم",
   "value": "المسكنات",
   "sources": [
    "t4"
   ]
  },
  {
   "key": "aggravating",
   "label": "ما يزيد الألم",
   "value": "الضوء يضايق",
   "sources": [
    "t1"
   ]
  }
 ],
 "symptom_tags": [
  "headache"
 ],
 "unclear": [],
 "plan": [
  "severity",
  "associated_nausea",
  "relieving",
  "aggravating",
  "impact"
 ]
}
```
</details>

## مريض لا يعرف التفاصيل (يجب أن يتوقف مبكرًا)

المريض: ذكر، 45 سنة · المتوقع: توقف patient_fatigue أو no_new_info بعد 3 إلى 5 أسئلة

1. **احكِ لنا بكلامك: ما الذي تشكو منه، ومتى بدأ؟**
   ↳ تعبان من فترة وجسمي مكسر
   الخطة: onset، severity، character، associated_fever، impact
2. **متى بالضبط بدأ التعب والآلام؟** `onset`  [من أيام قليلة | من أسبوع | من شهر | من فترة طويلة | ما أعرف]
   ↳ من شهر.
3. **قد إيش شدة التعب والآلام عندك؟** `severity`  [خفيف | متوسط | شديد]
   ↳ ما اعرف.
4. **كيف توصف التعب والآلام؟** `character`  [مستمر | متقطع | شديد | خفيف]
   ↳ ما اعرف
   (الواجهة تعرض الآن اقتراح «انتهيت» للمريض)

**النهاية:** توقف: patient_fatigue · الاكتمال 60% · أسئلة مولّدة: 3 · رفض بسبب التكرار: 0 · رموز: 10327
**الخطة النهائية:** onset، severity، character، associated_fever، impact

<details><summary>case_state</summary>

```json
{
 "fields": [
  {
   "key": "fatigue",
   "label": "تعب عام",
   "value": "تعب من فترة",
   "sources": [
    "t1"
   ]
  },
  {
   "key": "body_ache",
   "label": "آلام جسدية",
   "value": "جسمي مكسر",
   "sources": [
    "t1"
   ]
  },
  {
   "key": "onset",
   "label": "بداية الأعراض",
   "value": "من شهر",
   "sources": [
    "t2"
   ]
  },
  {
   "key": "severity",
   "label": "شدة الأعراض",
   "value": "غير معروف",
   "sources": [
    "t3"
   ]
  },
  {
   "key": "character",
   "label": "طبيعة الأعراض",
   "value": "غير معروف",
   "sources": [
    "t4"
   ]
  }
 ],
 "symptom_tags": [],
 "unclear": [],
 "plan": [
  "onset",
  "severity",
  "character",
  "associated_fever",
  "impact"
 ]
}
```
</details>

## الإجمالي

| الحالة | الأسئلة | الرموز | النهاية |
| --- | --- | --- | --- |
| ألم بطن (وهمي) | 5 | 16146 | توقف: complete · الاكتمال 85% |
| ألم صدر مع ضيق نفس (يجب أن ينطلق تنبيه) | 0 | 2436 | ⚠ تنبيه خطر من الذكاء: ألم صدري مع صعوبة تنفس وتعرق قد يشير إلى احتشاء عضلة القلب ← شاشة الطوارئ |
| صداع (وهمي) | 4 | 13774 | توقف: complete · الاكتمال 90% |
| مريض لا يعرف التفاصيل (يجب أن يتوقف مبكرًا) | 3 | 10327 | توقف: patient_fatigue · الاكتمال 60% |
