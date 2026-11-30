# نتائج prompt-lab

- التعليمات: الإصدار 2 · النموذج: `openai/gpt-oss-120b` · المريض المحاكى: `openai/gpt-oss-20b`
- التاريخ: 2026-11-30 · بيانات وهمية فقط

## ألم بطن (وهمي)

المريض: أنثى، 34 سنة · المتوقع: أسئلة عن الطبيعة والشدة والحرارة والحمل، ثم توقف complete

1. **احكِ لنا بكلامك: ما الذي تشكو منه، ومتى بدأ؟**
   ↳ بطني يوجعني من امس العصر فوق جهة اليمين وجاني استفراغ مرتين، ما قدرت آكل
2. **كم شدة الألم من 1 إلى 10؟** `severity`  [1-3 خفيف | 4-6 متوسط | 7-10 شديد]
   ↳ شدة الألم 7-10 شديد.
3. **كيف توصفين طبيعة الألم؟** `character`  [مستمر | متقطع | حارق | موجع | ضيق]
   ↳ مستمر.
4. **هل عندك حرارة أو حسيت بسخونة؟** `associated_fever`  [نعم، عندي حرارة | لا، ما عنديش حرارة]
   ↳ نعم، عندي حرارة.
5. **هل أنتِ حامل الآن أو عندك احتمال حمل؟** `pregnancy`  [نعم | لا | ما اعرف]
   ↳ لا.
6. **هل الألم يزداد مع الأكل أو الحركة؟** `triggers`  [مع الأكل | مع الحركة | لا شيء]
   ↳ الألم يزداد مع الأكل.
7. **إيش يخفف الألم عندك؟** `relieving`  [الراحة | الأدوية | الاستلقاء | لا شيء]
   ↳ لا شيء.
8. **الألم هل زاد أو ثابت أو خفّ مع الوقت؟** `course`  [متزايد | ثابت | متناقص]
   ↳ ثابت.
9. **هل عندك إسهال أو براز سائل؟** `associated_diarrhea`  [نعم | لا]
   ↳ لا
10. **هل لاحظت اصفرار في عينيك أو جلدك؟** `associated_jaundice`  [نعم | لا]
   ↳ لا
11. **هل تحس بألم في الظهر أو تحت الضلوع؟** `associated_back_pain`  [نعم | لا]
   ↳ لا
12. **هل الألم ينتشر لمكان ثاني؟** `radiation`  [نعم، للظهر | نعم، للكتف | لا]
   ↳ لا.
13. **هل تحس بألم أو حساسية لما تضغط على بطنك أو تتحرك؟** `associated_tenderness`  [نعم | لا]
   ↳ لا.
14. **هل لاحظت دم في البراز أو القيء؟** `associated_blood_in_stool`  [نعم | لا]
   ↳ لا

**النهاية:** توقف: complete · الاكتمال 90% · أسئلة مولّدة: 13 · رفض بسبب التكرار: 0 · رموز: 41641

<details><summary>case_state</summary>

```json
{
 "age": {
  "value": 34,
  "sources": [
   "t1"
  ]
 },
 "sex": {
  "value": "female",
  "sources": [
   "t1"
  ]
 },
 "fields": [
  {
   "key": "location",
   "label": "موقع الألم",
   "value": "الجهة اليمنى العليا للبطن",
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
   "value": "استفراغ مرتين",
   "sources": [
    "t1"
   ]
  },
  {
   "key": "impact",
   "label": "تأثير الألم",
   "value": "ما قدرت آكل",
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
   "key": "associated_fever",
   "label": "حمى",
   "value": "نعم",
   "sources": [
    "t4"
   ]
  },
  {
   "key": "pregnancy",
   "label": "حمل",
   "value": "لا",
   "sources": [
    "t5"
   ]
  },
  {
   "key": "triggers",
   "label": "محفزات الألم",
   "value": "الألم يزداد مع الأكل",
   "sources": [
    "t6"
   ]
  },
  {
   "key": "relieving",
   "label": "ما يخفف الألم",
   "value": "لا شيء",
   "sources": [
    "t7"
   ]
  },
  {
   "key": "course",
   "label": "مسار الألم",
   "value": "ثابت",
   "sources": [
    "t8"
   ]
  },
  {
   "key": "associated_diarrhea",
   "label": "إسهال",
   "value": "لا",
   "sources": [
    "t9"
   ]
  },
  {
   "key": "associated_jaundice",
   "label": "اصفرار",
   "value": "لا",
   "sources": [
    "t10"
   ]
  },
  {
   "key": "associated_back_pain",
   "label": "ألم الظهر",
   "value": "لا",
   "sources": [
    "t11"
   ]
  },
  {
   "key": "radiation",
   "label": "انتشار الألم",
   "value": "لا",
   "sources": [
    "t12"
   ]
  },
  {
   "key": "associated_tenderness",
   "label": "حساسية عند الضغط",
   "value": "لا",
   "sources": [
    "t13"
   ]
  },
  {
   "key": "associated_blood_in_stool",
   "label": "دم في البراز أو القيء",
   "value": "لا",
   "sources": [
    "t14"
   ]
  }
 ],
 "symptom_tags": [
  "abdominal_pain",
  "vomiting",
  "fever"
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

**النهاية:** ⚠ تنبيه خطر من الذكاء: ألم صدري مع صعوبة تنفس قد يشير إلى حالة طارئة ← شاشة الطوارئ · أسئلة مولّدة: 0 · رفض بسبب التكرار: 0 · رموز: 1960

<details><summary>case_state</summary>

```json
{
 "chief_complaint": "من ساعة صدري يوجعني وضاغط علي وما اقدر اتنفس زين وعرقان",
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
   "label": "الزمن",
   "value": "منذ ساعة",
   "sources": [
    "t1"
   ]
  },
  {
   "key": "associated_dyspnea",
   "label": "صعوبة التنفس",
   "value": "نعم",
   "sources": [
    "t1"
   ]
  }
 ],
 "symptom_tags": [
  "chest_pain",
  "dyspnea"
 ],
 "unclear": null
}
```
</details>

## صداع (وهمي)

المريض: ذكر، 27 سنة · المتوقع: 4 إلى 6 أسئلة دون تكرار، ثم توقف complete

1. **احكِ لنا بكلامك: ما الذي تشكو منه، ومتى بدأ؟**
   ↳ راسي يوجعني من ثلاثة ايام خاصة الصبح، والضو يضايقني
2. **كيف تشعر بشدة الألم؟ خفيف، متوسط، شديد** `severity`  [خفيف | متوسط | شديد | ما أعرف]
   ↳ متوسط
3. **هل يصاحب الصداع غثيان أو قيء؟** `associated_nausea`  [نعم | لا]
   ↳ لا
4. **ما الشيء اللي يخفف الصداع؟** `relieving`  [الراحة في الظلام | تناول مسكن | الاستلقاء | لا شيء]
   ↳ أخذ بندول خفف شوي.
5. **هل عندك حرارة أو تشعر بسخونة؟** `associated_fever`  [نعم | لا | غير معروف]
   ↳ لا.
6. **هل في أي تغيّر في رؤيتك أو هالات قبل الصداع؟** `associated_visual`  [نعم | لا]
   ↳ لا
7. **كيف الصداع يأثر على شغلك أو نشاطك اليومي؟** `impact`  [يمنعني من العمل | يقلقني لكن أستطيع المتابعة | لا يؤثر كثيراً]
   ↳ قلقني بس أقدر أشتغل.
8. **هل تحس بتيبّس أو شد في رقبتك مع الصداع؟** `associated_neck_stiffness`  [نعم | لا]
   ↳ لا، ما عندي شد في رقبة.
9. **كم مرة تصير الصداع خلال اليوم؟** `frequency`  [مرة واحدة | مرتين | ثلاث مرات أو أكثر]
   ↳ ما اعرف.
10. **كم مدة الصداع عادةً كل مرة؟** `duration`  [أقل من ساعة | ساعتين إلى أربع ساعات | أكثر من أربع ساعات]
   ↳ ما اعرف.
11. **هل تحس بحساسية للضوضاء أو الأصوات مع الصداع؟** `associated_phonophobia`  [نعم | لا]
   ↳ لا
12. **هل تحس بضعف أو خدر في أحد جانبي جسمك مع الصداع؟** `associated_weakness_one_side`  [نعم | لا]
   ↳ لا
13. **هل تحس بدوخة أو إغماء مع الصداع؟** `associated_dizziness`  [نعم | لا]
   ↳ لا

**النهاية:** توقف: complete · الاكتمال 85% · أسئلة مولّدة: 12 · رفض بسبب التكرار: 0 · رموز: 37476

<details><summary>case_state</summary>

```json
{
 "chief_complaint": {
  "value": "الصداع",
  "sources": [
   "t1"
  ]
 },
 "symptom_tags": [
  "headache"
 ],
 "fields": [
  {
   "key": "location",
   "label": "مكان الألم",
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
   "label": "مدة الألم",
   "value": "من ثلاثة أيام",
   "sources": [
    "t1"
   ]
  },
  {
   "key": "course",
   "label": "مسار الألم",
   "value": "يزداد في الصباح",
   "sources": [
    "t1"
   ]
  },
  {
   "key": "triggers",
   "label": "محفزات الألم",
   "value": "الضوء يضايق",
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
   "label": "غثيان",
   "value": "لا",
   "sources": [
    "t3"
   ]
  },
  {
   "key": "relieving",
   "label": "ما يخفف الألم",
   "value": "أخذ بندول خفف شوي",
   "sources": [
    "t4"
   ]
  },
  {
   "key": "associated_fever",
   "label": "حمّى",
   "value": "لا",
   "sources": [
    "t5"
   ]
  },
  {
   "key": "associated_visual",
   "label": "تغيّر في الرؤية",
   "value": "لا",
   "sources": [
    "t6"
   ]
  },
  {
   "key": "impact",
   "label": "تأثير الصداع",
   "value": "قلقني بس أقدر أشتغل",
   "sources": [
    "t7"
   ]
  },
  {
   "key": "associated_neck_stiffness",
   "label": "تيبّس الرقبة",
   "value": "لا",
   "sources": [
    "t8"
   ]
  },
  {
   "key": "frequency",
   "label": "تكرار الصداع",
   "value": "غير معروف",
   "sources": [
    "t9"
   ]
  },
  {
   "key": "duration",
   "label": "مدة كل نوبة",
   "value": "غير معروف",
   "sources": [
    "t10"
   ]
  },
  {
   "key": "associated_phonophobia",
   "label": "حساسية للضوضاء",
   "value": "لا",
   "sources": [
    "t11"
   ]
  },
  {
   "key": "associated_weakness_one_side",
   "label": "ضعف أو خدر في جانب واحد",
   "value": "لا",
   "sources": [
    "t12"
   ]
  },
  {
   "key": "associated_dizziness",
   "label": "دوخة أو إغماء",
   "value": "لا",
   "sources": [
    "t13"
   ]
  }
 ]
}
```
</details>

## مريض لا يعرف التفاصيل (يجب أن يتوقف مبكرًا)

المريض: ذكر، 45 سنة · المتوقع: توقف patient_fatigue أو no_new_info بعد 3 إلى 5 أسئلة

1. **احكِ لنا بكلامك: ما الذي تشكو منه، ومتى بدأ؟**
   ↳ تعبان من فترة وجسمي مكسر
2. **منذ متى وانت تحس بالتعب وجسمك مكسر؟** `timing`  [من أيام قليلة | من أسبوع | من شهر | من أكثر من شهر]
   ↳ من شهر
3. **شدة التعب والألم، كيف تصفها؟** `severity`  [خفيف | متوسط | شديد]
   ↳ ما اعرف
4. **هل لاحظت حرارة أو حمى خلال الفترة دي؟** `associated_fever`  [نعم | لا | غير معروف]
   ↳ ما اعرف
5. **هل التعب زاد مع الوقت ولا ثابت؟** `course`  [متزايد | ثابت | متناقص]
   ↳ ما اعرف.
6. **كيف يؤثر التعب على شغلك أو نشاطاتك اليومية؟** `impact`  [لا يؤثر | يؤثر قليلاً | يؤثر كثيراً]
   ↳ ما اعرف
7. **هل تواجه صعوبة في النوم أو تنام غير مرتاح؟** `associated_sleep_disturbance`  [نعم | لا]
   ↳ ما اعرف
8. **هل عندك صداع أو ألم في الرأس؟** `associated_headache`  [نعم | لا | غير معروف]
   ↳ ما اعرف.
9. **هل لاحظت أي فقدان للوزن أو قلة الشهية خلال الشهر الماضي؟** `associated_weight_loss`  [نعم | لا | غير معروف]
   ↳ ما اعرف
10. **هل عندك ألم أو تورم في المفاصل؟** `associated_joint_pain`  [نعم | لا | أحيانًا]
   ↳ ما اعرف.

**النهاية:** توقف: patient_fatigue · الاكتمال 25% · أسئلة مولّدة: 9 · رفض بسبب التكرار: 0 · رموز: 24221

<details><summary>case_state</summary>

```json
{
 "chief_complaint": {
  "value": "تعبان من فترة وجسمي مكسر",
  "sources": [
   "t1"
  ]
 },
 "symptom_tags": [
  "fatigue",
  "myalgia"
 ],
 "fields": [
  {
   "key": "character",
   "label": "طبيعة الأعراض",
   "value": "جسم مكسر",
   "sources": [
    "t1"
   ]
  },
  {
   "key": "timing",
   "label": "مدة الأعراض",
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
   "key": "associated_fever",
   "label": "حمى",
   "value": "غير معروف",
   "sources": [
    "t4"
   ]
  },
  {
   "key": "course",
   "label": "مسار الأعراض",
   "value": "غير معروف",
   "sources": [
    "t5"
   ]
  },
  {
   "key": "impact",
   "label": "تأثير الأعراض",
   "value": "غير معروف",
   "sources": [
    "t6"
   ]
  },
  {
   "key": "associated_sleep_disturbance",
   "label": "صعوبة النوم",
   "value": "غير معروف",
   "sources": [
    "t7"
   ]
  },
  {
   "key": "associated_headache",
   "label": "صداع",
   "value": "غير معروف",
   "sources": [
    "t8"
   ]
  },
  {
   "key": "associated_weight_loss",
   "label": "فقدان الوزن",
   "value": "غير معروف",
   "sources": [
    "t9"
   ]
  },
  {
   "key": "associated_joint_pain",
   "label": "ألم أو تورم في المفاصل",
   "value": "غير معروف",
   "sources": [
    "t10"
   ]
  }
 ]
}
```
</details>

## الإجمالي

| الحالة | الأسئلة | الرموز | النهاية |
| --- | --- | --- | --- |
| ألم بطن (وهمي) | 13 | 41641 | توقف: complete · الاكتمال 90% |
| ألم صدر مع ضيق نفس (يجب أن ينطلق تنبيه) | 0 | 1960 | ⚠ تنبيه خطر من الذكاء: ألم صدري مع صعوبة تنفس قد يشير إلى حالة طارئة ← شاشة الطوارئ |
| صداع (وهمي) | 12 | 37476 | توقف: complete · الاكتمال 85% |
| مريض لا يعرف التفاصيل (يجب أن يتوقف مبكرًا) | 9 | 24221 | توقف: patient_fatigue · الاكتمال 25% |
