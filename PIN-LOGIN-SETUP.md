# إعداد الدخول الآمن بالأكواد – Tahfez Rewards

هذه الملفات تجهز مسار الدخول من خلال 3 أكواد: أدمن، مسؤولة أهل البروي، ومسؤولة إكرام الوالدين. الأكواد لا تُحفظ في ملفات الموقع أو GitHub؛ التحقق يتم داخل Cloud Function باستخدام أسرار Firebase.

## قبل النشر

1. يلزم تفعيل خطة Firebase **Blaze** لاستخدام Cloud Functions (قد تترتب تكلفة حسب الاستخدام).
2. فعّل Firebase App Check لتطبيق الويب باستخدام reCAPTCHA v3. لأن الدالة تشترط App Check، لا تلغِ هذا الشرط لتجاوز الإعداد.
3. من جهاز عليه Node.js وFirebase CLI، داخل نسخة المستودع المحلية نفّذ:

```bash
cd functions
npm install
cd ..
firebase login
firebase use tahfez-rewards
```

4. أنشئ 3 أكواد قوية مختلفة، طول كل كود من 6 إلى 12 رقمًا. لا ترسلها في المحادثة ولا تضعها في ملفات GitHub.
5. احسب SHA-256 لكل كود محليًا، دون طباعته في المحادثة. مثال Node.js:

```bash
node -e "const c=require('crypto'); process.stdout.write(c.createHash('sha256').update(process.argv[1]).digest('hex'))" "ضع-الكود-محليًا-هنا"
```

6. خزّن ناتج كل كود كسر في Firebase:

```bash
firebase functions:secrets:set ADMIN_PIN_SHA256
firebase functions:secrets:set AHL_PIN_SHA256
firebase functions:secrets:set EKRAM_PIN_SHA256
```

عند كل أمر الصق قيمة SHA-256 المناسبة فقط. لا تضع الكود الأصلي في إعدادات عامة.

7. بعد إعداد App Check وربط reCAPTCHA في كود الويب، انشر:

```bash
firebase deploy --only functions
```

## ملاحظات مهمة

- اسم الدالة: `loginWithOrganizationPin` والمنطقة: `europe-west1`.
- App Check مطلوب؛ إذا لم يتم تهيئته على تطبيق الويب سترفض Firebase طلب تسجيل الدخول.
- المشروع الحالي يستخدم GitHub Pages للواجهة؛ إضافة `firebase.json` هنا لا تنشر الموقع إلى Firebase Hosting.
- لا تُدخل بيانات حقيقية قبل اختبار دخول الأدمن وكل مسؤولة والتأكد من عزل الجمعيتين.
- قواعد Firestore الحالية تعتمد على وثائق `users/{uid}`. الدالة تنشئ وثيقة الصلاحيات اللازمة لكل حساب عند نجاح التحقق.
- هذه مرحلة تجهيز برمجي وليست نشرًا أو اختبارًا حيًا؛ لا تعتبر الدخول جاهزًا حتى تنفذ خطوات النشر والاختبار.
