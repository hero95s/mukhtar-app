import "dotenv/config";
import express from "express";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import path from "path";
import cors from "cors";

const app = express();

// ====== Config ======
const PORT = process.env.PORT || 3000;
const MONGO_URI = process.env.MONGO_URI;
const JWT_SECRET = process.env.JWT_SECRET || "change_me";

// ====== Middleware ======
app.use(cors());
app.use(express.json({ limit: "1mb" }));
app.use(express.static("public"));

// ====== DB ======
if (!MONGO_URI) {
  console.error("Missing MONGO_URI in env");
  process.exit(1);
}

await mongoose.connect(MONGO_URI);

// ====== Schemas ======
const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, unique: true, lowercase: true },
    passwordHash: { type: String, required: true },
  },
  { timestamps: true }
);

const familyMemberSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    birthDate: { type: String, required: true, trim: true }, // YYYY-MM-DD or text
    relation: { type: String, required: true, trim: true },
  },
  { _id: false }
);

const familySchema = new mongoose.Schema(
  {
    serial: { type: String, required: true, trim: true }, // التسلسل (يدخله المستخدم)
    headName: { type: String, required: true, trim: true }, // رب الأسرة
    headBirthDate: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    region: {
      type: String,
      enum: ["الورار الثانية", "الضباط الاولى", "الشقق الحجرية"],
      required: true,
    },
    notes: { type: String, default: "", trim: true },
    familySize: { type: Number, required: true, min: 0, max: 50 },
    members: { type: [familyMemberSchema], default: [] },

    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

familySchema.index({ serial: 1, region: 1 }, { unique: false });

const User = mongoose.model("User", userSchema);
const Family = mongoose.model("Family", familySchema);

// ====== Auth Middleware ======
function auth(req, res, next) {
  const h = req.headers.authorization || "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : null;
  if (!token) return res.status(401).json({ message: "غير مسموح" });

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.user = payload; // { uid, email, name }
    next();
  } catch {
    return res.status(401).json({ message: "جلسة منتهية/توكن غير صالح" });
  }
}

// ====== Routes ======
app.get("/api/health", (req, res) => res.json({ ok: true }));

// Register
app.post("/api/auth/register", async (req, res) => {
  const { name, email, password } = req.body || {};
  if (!name || !email || !password) return res.status(400).json({ message: "املأ الحقول" });
  if (String(password).length < 6) return res.status(400).json({ message: "كلمة المرور 6 أحرف على الأقل" });

  const exists = await User.findOne({ email: String(email).toLowerCase() });
  if (exists) return res.status(409).json({ message: "هذا البريد مستخدم" });

  const passwordHash = await bcrypt.hash(password, 10);
  const u = await User.create({ name, email, passwordHash });

  const token = jwt.sign({ uid: u._id.toString(), email: u.email, name: u.name }, JWT_SECRET, { expiresIn: "7d" });
  res.json({ token, user: { name: u.name, email: u.email } });
});

// Login
app.post("/api/auth/login", async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ message: "املأ الحقول" });

  const u = await User.findOne({ email: String(email).toLowerCase() });
  if (!u) return res.status(401).json({ message: "بيانات غير صحيحة" });

  const ok = await bcrypt.compare(password, u.passwordHash);
  if (!ok) return res.status(401).json({ message: "بيانات غير صحيحة" });

  const token = jwt.sign({ uid: u._id.toString(), email: u.email, name: u.name }, JWT_SECRET, { expiresIn: "7d" });
  res.json({ token, user: { name: u.name, email: u.email } });
});

// Create family
app.post("/api/families", auth, async (req, res) => {
  const b = req.body || {};
  const required = ["serial", "headName", "headBirthDate", "phone", "region", "familySize"];
  for (const k of required) if (!b[k] && b[k] !== 0) return res.status(400).json({ message: `حقل ناقص: ${k}` });

  const familySize = Number(b.familySize);
  if (!Number.isFinite(familySize) || familySize < 0 || familySize > 50) {
    return res.status(400).json({ message: "عدد الأفراد غير صحيح" });
  }

  const members = Array.isArray(b.members) ? b.members : [];
  if (members.length !== familySize) {
    return res.status(400).json({ message: "عدد حقول أفراد الأسرة لا يطابق العدد" });
  }

  const doc = await Family.create({
    serial: String(b.serial),
    headName: String(b.headName),
    headBirthDate: String(b.headBirthDate),
    phone: String(b.phone),
    region: b.region,
    notes: String(b.notes || ""),
    familySize,
    members: members.map(m => ({
      name: String(m.name || ""),
      birthDate: String(m.birthDate || ""),
      relation: String(m.relation || ""),
    })),
    createdBy: req.user.uid,
  });

  res.json(doc);
});

// List / Search
app.get("/api/families", auth, async (req, res) => {
  const q = String(req.query.q || "").trim();
  const region = String(req.query.region || "").trim();

  const filter = { createdBy: req.user.uid };
  if (region) filter.region = region;

  if (q) {
    filter.$or = [
      { serial: { $regex: q, $options: "i" } },
      { headName: { $regex: q, $options: "i" } },
      { phone: { $regex: q, $options: "i" } },
      { "members.name": { $regex: q, $options: "i" } },
    ];
  }

  const items = await Family.find(filter).sort({ createdAt: -1 }).limit(500);
  res.json(items);
});

// Get one
app.get("/api/families/:id", auth, async (req, res) => {
  const doc = await Family.findOne({ _id: req.params.id, createdBy: req.user.uid });
  if (!doc) return res.status(404).json({ message: "غير موجود" });
  res.json(doc);
});

// Update
app.put("/api/families/:id", auth, async (req, res) => {
  const b = req.body || {};
  if (b.familySize != null) {
    const n = Number(b.familySize);
    if (!Number.isFinite(n) || n < 0 || n > 50) return res.status(400).json({ message: "عدد الأفراد غير صحيح" });
    if (Array.isArray(b.members) && b.members.length !== n) return res.status(400).json({ message: "الأفراد لا يطابقون العدد" });
  }

  const doc = await Family.findOneAndUpdate(
    { _id: req.params.id, createdBy: req.user.uid },
    {
      $set: {
        serial: b.serial,
        headName: b.headName,
        headBirthDate: b.headBirthDate,
        phone: b.phone,
        region: b.region,
        notes: b.notes,
        familySize: b.familySize,
        members: b.members,
      },
    },
    { new: true }
  );

  if (!doc) return res.status(404).json({ message: "غير موجود" });
  res.json(doc);
});

// Delete
app.delete("/api/families/:id", auth, async (req, res) => {
  const r = await Family.deleteOne({ _id: req.params.id, createdBy: req.user.uid });
  res.json({ deleted: r.deletedCount === 1 });
});

// SPA fallback (اختياري)
app.get("/", (req, res) => res.sendFile(path.resolve("public/index.html")));

app.listen(PORT, () => console.log(`Server running on :${PORT}`));
