# إدارة بيانات المختار ماجد حميد (MongoDB Atlas + Node.js)

## تشغيل محلياً
1) ثبّت Node.js (إصدار حديث)
2) داخل المجلد:

```bash
npm install
```

3) انسخ ملف البيئة:

```bash
copy .env.example .env
```

ثم افتح `.env` وضع رابط MongoDB Atlas داخل `MONGO_URI`.

4) التشغيل:

```bash
npm start
```

افتح المتصفح:
`http://localhost:3000`

## نشر على Wasmer
- اربط مستودع GitHub بالمشروع على Wasmer
- أضف Secrets/Env Vars:
  - `MONGO_URI`
  - `JWT_SECRET`
  - (اختياري) `PORT`
- أمر التشغيل: `npm start`

> ملاحظة: لا ترفع ملف `.env` إلى GitHub.
