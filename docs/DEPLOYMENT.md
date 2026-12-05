# Deployment Guide

> Shesha Cafe POS — Production Deployment
> Stack: React + Node.js/Express + PostgreSQL (Neon) hosted on Render

---

## Architecture Overview

```
Browser → Render Web Service (Express)
                ↓
         serves /dist (React build)
                ↓
         /api/* routes → Neon PostgreSQL
```

ทั้ง frontend และ backend รันบน Express process เดียวบน Render
Neon ให้บริการ PostgreSQL แบบ serverless ฟรีถาวร

---

## 1. Database — Neon PostgreSQL

**URL:** https://console.neon.tech

### สิ่งที่ต้องรู้
- Free tier: storage 0.5 GB (เพียงพอสำหรับ cafe POS)
- ไม่มีวันหมดอายุ ฟรีถาวร
- Region: ap-southeast-1 (Singapore)
- SSL required: ต้องมี `?sslmode=require` ต่อท้าย connection string เสมอ

### Connection String
```
postgresql://neondb_owner:<password>@<host>.ap-southeast-1.aws.neon.tech/neondb?sslmode=require
```

### Schema
Schema ถูกสร้างและ migrate อัตโนมัติโดย `initDB()` ใน `server/db.js` ตอน server startup
ไม่มี migration files และไม่มี migration CLI — ทุกคำสั่งเขียนให้รันซ้ำได้ปลอดภัย
ดังนั้นแค่ deploy ใหม่ schema ก็ตามขึ้นมาเอง

`db.js` มี 3 บล็อกที่รันเรียงกันทุกครั้งที่ start:

| บล็อก | ทำอะไร |
|---|---|
| `CREATE_TABLES` | `CREATE TABLE IF NOT EXISTS` ทั้ง 5 ตาราง + sequence |
| `MIGRATE` | `ADD COLUMN IF NOT EXISTS`, backfill, `SET NOT NULL`, `CREATE INDEX IF NOT EXISTS` |
| `CONSTRAINTS` | CHECK constraint 9 ตัว (เช็คใน `pg_constraint` ก่อนเพิ่ม) |

ถ้าจะเพิ่ม column: ใส่ใน `CREATE_TABLES` สำหรับ DB ใหม่ **และ**
`ALTER TABLE ... ADD COLUMN IF NOT EXISTS` ใน `MIGRATE` สำหรับ DB เดิม
รายละเอียดดู [DATABASE.md](./DATABASE.md#how-schema-changes-are-applied)

> ⚠️ ถ้า upgrade DB ที่มีข้อมูลเก่าอยู่ ให้ดู log ตอน start หาคำว่า
> `Skipped constraint` — หมายความว่ามีข้อมูลเดิมที่ขัดกับ constraint นั้น
> ระบบจะข้ามไปแทนที่จะ crash เพื่อให้ร้านเปิดขายได้ก่อน แล้วค่อยตามไปล้างข้อมูล

### Default Seed Data
ตอน startup ครั้งแรก (ถ้าตารางว่าง) จะ seed:
- **เมนู 26 รายการ** จาก `server/lib/seed-menu.js` — แก้ไฟล์นี้ก่อน deploy
  ถ้าจะใช้เมนูของร้านตัวเอง (พอตารางมีข้อมูลแล้วไฟล์นี้จะไม่ถูกอ่านอีก)
- **บัญชี Manager** ชื่อ `Manager` PIN `1234`

> ⚠️ **เปลี่ยน PIN ทันทีหลัง deploy ครั้งแรก** หรือตั้ง env var
> `SEED_MANAGER_PIN` ไว้ล่วงหน้าเพื่อไม่ให้ใช้ `1234` เลย

### วิธีดู/แก้ไขข้อมูลโดยตรง
1. ไปที่ [console.neon.tech](https://console.neon.tech)
2. เลือก project → แท็บ **SQL Editor**
3. รัน query ได้เลย เช่น:
```sql
SELECT * FROM staff;
SELECT * FROM orders ORDER BY created_at DESC LIMIT 10;
```

---

## 2. Web Service — Render

**URL:** https://dashboard.render.com

### สิ่งที่ต้องรู้
- Free tier: ฟรีถาวร แต่ **sleep หลัง 15 นาทีไม่มีคนใช้**
- ครั้งแรกที่เปิดหลัง sleep จะช้าประมาณ 30 วินาที (cold start)
- Auto-deploy ทุกครั้งที่ push ไป branch `main`
- Region: Singapore

### Build & Start
| | Command |
|---|---|
| **Build Command** | `npm install --include=dev && npm run build` |
| **Start Command** | `node server/server.js` |
| **Health Check Path** | `/api/health` |

`--include=dev` จำเป็นเพราะ `npm run build` ต้องใช้ `typescript` และ `vite`
ซึ่งอยู่ใน devDependencies แต่ `NODE_ENV=production` จะทำให้ npm ข้าม devDependencies

Render รัน `npm install` ที่ root เท่านั้น ไม่เข้าไปใน `server/`
dependencies ของ server จึงถูกประกาศซ้ำไว้ใน `package.json` ที่ root ด้วย —
**อัปเกรดเวอร์ชันต้องแก้ทั้งสองไฟล์ให้ตรงกัน**

### Environment Variables (ตั้งใน Render Dashboard)

| Variable | ค่า | จำเป็น | หมายเหตุ |
|---|---|:---:|---|
| `DATABASE_URL` | connection string จาก Neon | ✅ | รวม `?sslmode=require` · server ไม่ start ถ้าไม่มี |
| `JWT_SECRET` | random hex string | ✅ | generate ด้วย `openssl rand -hex 32` · server ไม่ start ถ้าไม่มี · เปลี่ยนแล้ว session ทุกคนหลุด |
| `NODE_ENV` | `production` | ✅ | ให้ Express serve static files และตั้ง cookie เป็น `secure` (HTTPS only) |
| `PORT` | เลข port | — | Render ตั้งให้เอง · default `3001` |
| `SEED_MANAGER_PIN` | PIN 4–12 หลัก | — | PIN ของบัญชี Manager ตัวแรก แทน `1234` · มีผลแค่ตอน staff table ว่าง |
| `REPORT_TIMEZONE` | ชื่อ IANA timezone | — | timezone ที่ใช้คำนวณหน้า Summary · default `Asia/Bangkok` |

> `REPORT_TIMEZONE` สำคัญกว่าที่ดู — มันกำหนดว่า "วันนี้" เริ่มกี่โมง และยอดขาย
> ตกอยู่ชั่วโมงไหนบนกราฟ Neon รันเป็น UTC ถ้าไม่ตั้งค่านี้ยอดขายช่วงเย็น
> จะไปโผล่เป็นของวันถัดไป ต้องเป็นค่าฝั่ง server ไม่ใช่ timezone ของเบราว์เซอร์
> ไม่งั้นสองเครื่องที่อยู่ต่าง timezone จะเห็นยอดวันนี้ไม่ตรงกัน

> ถ้าลืมตั้ง `JWT_SECRET` หรือ `DATABASE_URL` server จะ exit ทันทีพร้อมข้อความบอกว่าขาดตัวไหน
> ไม่ใช่ start แล้วพังทีหลัง

---

## 3. การ Deploy ครั้งแรก (Initial Setup)

### ขั้นตอน Neon
1. สมัครที่ [neon.com](https://neon.com) → สร้าง Project ใหม่
2. เลือก Region: **ap-southeast-1 (Singapore)**
3. Copy **Connection String** (กด Show password ก่อน)
4. ใส่ใน `server/.env` (สำหรับ local dev)

### ขั้นตอน Render
1. สมัครที่ [render.com](https://render.com) → Sign up with GitHub
2. **New +** → **Web Service** → เชื่อม GitHub repo
3. ตั้งค่าตามนี้:

| Field | ค่า |
|---|---|
| Name | shesha-cafe-pos |
| Region | Singapore |
| Branch | main |
| Runtime | Node |
| Build Command | `npm install --include=dev && npm run build` |
| Start Command | `node server/server.js` |
| Instance Type | **Free** |

4. เพิ่ม Environment Variables: `DATABASE_URL`, `JWT_SECRET`, `NODE_ENV=production`
   (และ `SEED_MANAGER_PIN` ถ้าไม่อยากให้ PIN แรกเป็น `1234`)
5. ตั้ง **Health Check Path** เป็น `/api/health`
6. กด **Deploy Web Service**

### ตรวจว่า deploy สำเร็จ

```bash
curl https://<your-app>.onrender.com/api/health
# {"status":"ok","database":"connected","version":"2.0.0","liveClients":0}
```

`liveClients` คือจำนวนเครื่องที่กำลังต่อ live feed อยู่ ใช้เช็คว่าจอครัวยังเชื่อมต่ออยู่จริงไหม

ถ้าได้ `{"status":"degraded","database":"unreachable"}` (HTTP 503) แปลว่า
Express ขึ้นแล้วแต่ต่อ Neon ไม่ได้ — ตรวจ `DATABASE_URL` ว่ามี `?sslmode=require`

### หลัง deploy ครั้งแรก — 3 อย่างที่ต้องทำทันที

1. Login ด้วย `Manager` / PIN `1234` → **Settings → Change PIN** เปลี่ยนทันที
2. สร้างบัญชีให้พนักงานแต่ละคน (เลือก Cashier หรือ Manager)
3. **Menu** → แก้เมนูและราคาให้ตรงกับร้านจริง (ลบของที่ไม่ขาย หรือกดปิดการขายไว้)

### Backup

Neon มี point-in-time restore ให้ — เปิดใช้ที่ Neon Console → **Branches** →
ตั้ง history retention ตามแผนที่ใช้ ระบบนี้ **ไม่มี backup ของตัวเอง**
การสำรองข้อมูลเป็นหน้าที่ของ database host
ถ้าใช้ Postgres ที่ host เอง ให้ตั้ง `pg_dump` เป็น cron job

---

## 4. การ Deploy ครั้งถัดไป (Update)

ไม่ต้องทำอะไรใน Render เลยค่ะ แค่:

```bash
git add .
git commit -m "feat: your changes"
git push origin main
```

Render จะ auto-deploy ให้อัตโนมัติภายใน 2-3 นาที

---

## 5. Troubleshooting

### Build failed: Cannot find module @types/react
**สาเหตุ:** npm ไม่ install devDependencies เพราะ NODE_ENV=production
**แก้:** ตรวจสอบ Build Command ว่าใช้ `npm install --include=dev`

### Server error: JWT_SECRET environment variable is required
**สาเหตุ:** ลืมตั้ง JWT_SECRET ใน Render
**แก้:** ไป Render Dashboard → Environment → เพิ่ม JWT_SECRET

### Server error: DATABASE_URL is required
**สาเหตุ:** ลืมตั้ง `DATABASE_URL` ใน Render
**แก้:** ไป Render Dashboard → Environment → เพิ่ม `DATABASE_URL` (ต้องมี `?sslmode=require`)

### Login ไม่ได้ / staff ไม่มีในระบบ
**สาเหตุ:** DB ใหม่ มีแค่ Manager seed account
**แก้:** Login ด้วย Manager (PIN: 1234) → Settings → สร้าง staff เพิ่ม

### ลืม PIN ของ Manager คนสุดท้าย — เข้าระบบไม่ได้เลย
ระบบกันไม่ให้ปิดบัญชี Manager คนสุดท้ายไว้แล้ว แต่ถ้าลืม PIN ต้องรีเซ็ตที่ DB
วิธีที่ปลอดภัยที่สุดคือสร้างบัญชีใหม่ขึ้นมาแทน ไม่ใช่เดา hash

รัน local (ที่มี `server/node_modules` และ `server/.env` ชี้ไป DB เดียวกัน):

```bash
cd server && node -e '
require("dotenv").config()
const bcrypt = require("bcrypt")
const { Pool } = require("pg")
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL.includes("neon.tech") ? { rejectUnauthorized: false } : false,
})
;(async () => {
  const hash = await bcrypt.hash("4321", 10)   // ← PIN ใหม่
  const r = await pool.query(
    "UPDATE staff SET pin_hash=$1, active=true WHERE name=$2 RETURNING name, role",
    [hash, "Manager"]                           // ← ชื่อบัญชีที่จะรีเซ็ต
  )
  console.log(r.rowCount ? "reset:" : "ไม่พบบัญชีชื่อนี้", r.rows)
  await pool.end()
})()'
```

แล้ว login ด้วย PIN ใหม่ → ไปเปลี่ยน PIN ที่หน้า Settings ทันที

> ห้าม `UPDATE staff SET pin_hash='1234'` — คอลัมน์นี้เก็บ bcrypt hash
> ใส่ plaintext ลงไปจะทำให้ bcrypt.compare() ไม่ผ่าน และ login ไม่ได้ตลอด

### กดปุ่มแล้วได้ 403 "This action requires manager access"
**สาเหตุ:** บัญชีที่ล็อกอินเป็น Cashier — ตั้งแต่ v1.0 สิทธิ์ถูกบังคับฝั่ง server
ไม่ใช่แค่ซ่อนเมนู
**แก้:** ให้ Manager ทำให้ หรือเปลี่ยน role บัญชีนั้นที่ Settings

### ขึ้น "Something went wrong. Please try again."
**สาเหตุ:** error ที่ไม่คาดคิดฝั่ง server — ใน production ระบบไม่ส่งรายละเอียดกลับ
มาที่ browser โดยตั้งใจ (กันข้อมูล schema หลุด)
**แก้:** ดู Render Dashboard → **Logs** หา `Unhandled error:` จะมี stack trace เต็ม

### App ช้าตอนเปิดครั้งแรก
**สาเหตุ:** Render Free tier sleep หลัง 15 นาที idle
**ปกติ:** รอ ~30 วินาที สำหรับ portfolio/demo ถือว่าโอเค

> ตั้งแต่ v1.1 ที่มี live feed ถ้ามีเครื่องเปิดแอปค้างไว้ connection จะค้างอยู่
> และ Render **จะไม่ sleep** — ดีสำหรับร้านที่เปิดทั้งวัน แต่แปลว่า instance
> ไม่ได้ idle ฟรีเหมือนเดิม ถ้าใช้ Free tier แล้วชั่วโมงไม่พอ ให้ปิดแท็บตอนปิดร้าน

### จุดสีข้างชื่อพนักงานไม่เป็นสีเขียว
- **เขียว** = ต่อ live feed อยู่ ออเดอร์จากเครื่องอื่นเข้ามาเอง
- **เหลือง** = กำลังเชื่อมต่อใหม่ (เน็ตสะดุด) เดี๋ยวกลับมาเอง
- **แดง** = หลุด ต้องรีเฟรชหน้าเพื่อดูออเดอร์ใหม่

ถ้าแดงค้างนาน ตรวจว่า reverse proxy หรือ CDN หน้าเซิร์ฟเวอร์ไม่ได้ buffer
`text/event-stream` ไว้ (Render และ Neon ไม่มีปัญหานี้) แอปยังใช้งานได้ปกติ
ตอนหลุด แค่ต้องรีเฟรชเอง

### ปริ้นใบเสร็จแล้วหน้าตาเพี้ยน
ใบเสร็จออกแบบไว้ที่ความกว้าง 80 มม. (กระดาษความร้อนมาตรฐาน)
ในหน้าต่าง print ของเบราว์เซอร์ให้ตั้ง Margins = **None**, Scale = **100%**
และปิด **Headers and footers**

ถ้าใช้ A4 จะได้ใบเสร็จแคบๆ กลางหน้า ซึ่งเป็นพฤติกรรมที่ถูกต้อง
แก้ข้อมูลร้าน (ชื่อ ที่อยู่ เบอร์โทร เลขผู้เสียภาษี ข้อความท้ายใบ) ที่
`src/shop.ts` แล้ว `npm run build` ใหม่

---

## 6. Local Development

```bash
# ติดตั้ง dependencies
npm install
cd server && npm install && cd ..

# สร้างไฟล์ .env สำหรับ local
cp server/.env.example server/.env
# แก้ DATABASE_URL ใส่ Neon connection string หรือ local PostgreSQL

# รัน dev server
npm run dev:all
# Frontend: http://localhost:5173 (หรือ 5174 ถ้า port ชน)
# Backend:  http://localhost:3001
```

---

## 7. Deployment Checklist

ก่อนส่งมอบให้ลูกค้า

- [ ] `JWT_SECRET` เป็น random string ยาว ไม่ใช่ค่าตัวอย่างจาก `.env.example`
- [ ] `NODE_ENV=production` ตั้งแล้ว (ไม่งั้น cookie จะไม่เป็น `secure` และ error จะหลุดรายละเอียดออกมา)
- [ ] เปลี่ยน PIN ของบัญชี Manager เรียบร้อย ไม่ใช่ `1234`
- [ ] เมนูและราคาตรงกับร้านจริง
- [ ] สร้างบัญชีพนักงานครบทุกคน และ role ถูกต้อง
- [ ] Health Check Path ตั้งเป็น `/api/health`
- [ ] เปิด point-in-time restore / ตั้ง backup ที่ฝั่ง database แล้ว
- [ ] `curl /api/health` ได้ `"status":"ok"`
- [ ] ทดลองปิดออเดอร์จริง 1 รายการ แล้วเช็คที่หน้า Summary ว่ายอดขึ้นถูก
- [ ] แก้ข้อมูลร้านใน `src/shop.ts` แล้ว **ทดลองปริ้นใบเสร็จจริง 1 ใบ** กับเครื่องพิมพ์ที่จะใช้
- [ ] เปิดแอป 2 เครื่อง สั่งออเดอร์ที่เครื่องแรก เช็คว่าเครื่องที่สองเห็นเองโดยไม่ต้องรีเฟรช
- [ ] จุดสถานะข้างชื่อพนักงานเป็นสีเขียวทั้งสองเครื่อง

---

_Last updated: 2026-12-05 (v2.0)_
