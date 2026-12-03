# Menubook

Digital menu back office (Payload CMS) and public pages, built on Next.js 16 and PostgreSQL.

## Requirements

- Node.js `^22.23.5 || ^24.22.3 || >=26.13.1` (the `engines` field in `package.json`)
- npm (do not use yarn or pnpm)
- Docker (for the development database)

## Getting started

```bash
npm install
cp .env.example .env        # then set PAYLOAD_SECRET to a random 32-byte hex string
docker compose up -d        # Postgres 17 on 127.0.0.1:5433 (databases: menubook, menubook_test)
npm run dev                 # http://localhost:3000, admin at /admin
```

The first administrator: open `/admin` on an empty database and register. The first user registered
becomes an administrator (`admin`); every later user is created by an administrator and is an
editor (`editor`) unless the administrator chooses otherwise. The last administrator can be neither
deleted nor changed to an editor.

## Commands

```bash
npm run typecheck           # TypeScript, no output files
npm run lint                # ESLint (must report no errors and no warnings)
npm run generate:types      # after a collection or field change: rewrites src/payload-types.ts
npm run generate:importmap  # after adding an admin component: rewrites the admin import map
npm run build               # production build
```

## Tests

Tests use the `menubook_test` database (settings in `test.env`).

```bash
npm run test:int            # Vitest integration tests
npx playwright install chromium   # once
npm run test:e2e            # Playwright e2e tests (starts its own dev server on port 3000)
```

## นำเข้าข้อมูลจากเว็บเดิม (`migrate:legacy`)

คำสั่งนี้อ่านเว็บเดิม (ไฟล์ HTML แบบ static) แล้วสร้างเนื้อหาทั้งหมดในหลังบ้านผ่าน Payload: สมุด เมนู หน้าแรก
หน้าสไลด์ หน้ารีวิว หน้าตำแหน่ง หน้าแบบฟอร์ม และรูปทุกรูปในคลังรูป รันจากโฟลเดอร์ `menubook-app`
ฐานข้อมูลที่ใช้คือฐานใน `DATABASE_URL` ของ `.env` (`payload run` อ่าน `.env` เอง ถ้า `DATABASE_URL`
ถูกตั้งไว้ในสภาพแวดล้อมอยู่แล้ว ค่านั้นมาก่อน `.env`)

```bash
npm run migrate:legacy -- --legacy .. --dry-run                          # ตรวจอย่างเดียว ไม่เขียนฐานข้อมูล
npm run migrate:legacy -- --legacy .. --wp-uploads .tmp/wp-uploads      # นำเข้าลงฐานข้อมูลที่ยังไม่มีเนื้อหา
npm run migrate:legacy -- --legacy .. --fresh --confirm-wipe menubook    # ล้างเนื้อหาเดิมแล้วนำเข้าใหม่
```

ต้องมี `--` หลัง `migrate:legacy` เสมอ เพื่อให้ npm ส่งอาร์กิวเมนต์ต่อให้สคริปต์ (ใน `package.json` สคริปต์ลงท้ายด้วย
`--` อีกตัวหนึ่ง เพราะ `payload run` ส่งให้สคริปต์เฉพาะอาร์กิวเมนต์ที่อยู่หลัง `--`)
path แบบสัมพัทธ์คิดจากโฟลเดอร์ที่รันคำสั่ง (`npm run` รันสคริปต์จากโฟลเดอร์ `menubook-app` ซึ่งมี `package.json` เสมอ)

| อาร์กิวเมนต์ | ความหมาย |
|---|---|
| `--legacy <path>` | (บังคับ) โฟลเดอร์ของเว็บเดิมที่มีอยู่ ที่มี `index.html`, `assets/`, `en/`, `cn/` ฯลฯ |
| `--wp-uploads <path>` | สำเนาโฟลเดอร์ `wp-content/uploads` ของเว็บ WordPress (รูปรีวิวของสมุดหลักอยู่ที่นั่น) ถ้าระบุ ต้องเป็นโฟลเดอร์ที่มีอยู่ ถ้าไม่ระบุ รูปจาก WordPress ทุกรูปนับเป็นไฟล์ที่ขาด และรีวิวที่ใช้รูปเหล่านั้นถูกข้าม |
| `--dry-run` | อ่านเว็บเดิม ตรวจข้อมูล และหาไฟล์รูปบนดิสก์ แต่ไม่เขียนอะไรลงฐานข้อมูล ใช้ได้ทุกเมื่อ |
| `--fresh` | ลบเนื้อหาเดิมก่อนนำเข้า ต้องใช้คู่กับ `--confirm-wipe` |
| `--confirm-wipe <ชื่อฐานข้อมูล>` | ยืนยัน `--fresh` ด้วยชื่อฐานข้อมูลที่กำลังต่ออยู่ (ชื่อท้าย `DATABASE_URL` เช่น `menubook`) ถ้าชื่อไม่ตรง คำสั่งไม่ลบอะไร |
| `--strict` | ออกด้วยรหัส 2 เมื่อมีไฟล์รูปที่ขาดหรือมีรายการที่ถูกข้าม |
| `--report-dir <path>` | โฟลเดอร์ของไฟล์รายงาน ค่าเริ่มต้น `.tmp/migration` (git ไม่เก็บโฟลเดอร์ `.tmp/`) |

ก่อนต่อฐานข้อมูล คำสั่งตรวจว่าโฟลเดอร์ `--legacy` และ `--wp-uploads` (ถ้าระบุ) มีอยู่จริง และสร้างโฟลเดอร์รายงานไว้
ถ้าไม่ผ่าน คำสั่งหยุดพร้อมบอก path ที่ใช้ (หลังคิด path สัมพัทธ์แล้ว) และไม่แตะฐานข้อมูล
พิมพ์ path ผิดจึงไม่กลายเป็นการนำเข้าที่ "ไฟล์รูปขาดทุกไฟล์"

> **คำเตือน:** `--fresh` ลบเนื้อหาทั้งหมด (สมุด หน้าทุกชนิด รีวิว หมวดรีวิว) และรูปทั้งหมดในคลังรูปของฐานข้อมูลที่ต่ออยู่
> รวมถึงรูปโลโก้ favicon และรูปสำหรับแชร์ในการตั้งค่าเว็บ แต่ไม่ลบผู้ใช้ ตรวจชื่อฐานข้อมูลใน `.env` ก่อนทุกครั้ง

**รันซ้ำได้:** คำสั่งไม่นำเข้าซ้อนทับเนื้อหาที่มีอยู่ ถ้าฐานข้อมูลมีเนื้อหาหรือรูปแล้วและไม่ได้ใส่ `--fresh`
คำสั่งหยุดโดยไม่เขียนอะไร เมื่อได้รูปเพิ่มหรือเว็บเดิมถูกแก้ ให้รันใหม่ด้วย `--fresh --confirm-wipe <ชื่อฐานข้อมูล>`
ซึ่งล้างแล้วนำเข้าทั้งหมดใหม่ ส่วน `--dry-run` รันกี่ครั้งก็ได้

ถ้าพบปัญหาระดับร้ายแรงในข้อมูลเว็บเดิม (เช่น จำนวนรีวิวของแต่ละภาษาไม่ตรงกัน) คำสั่งหยุดก่อนเขียนฐานข้อมูล
แล้วบอกปัญหาในรายงาน

### รหัสออก

| รหัส | ความหมาย |
|---|---|
| `0` | เรียบร้อย (ถึงจะมีไฟล์รูปที่ขาดหรือรายการที่ถูกข้าม ถ้าไม่ได้ใส่ `--strict`) |
| `1` | ไม่ได้นำเข้าและไม่ได้เขียนฐานข้อมูล: อาร์กิวเมนต์ผิด, ไม่พบโฟลเดอร์ `--legacy` หรือ `--wp-uploads`, สร้างโฟลเดอร์รายงานไม่ได้, ฐานข้อมูลมีเนื้อหาอยู่แล้วโดยไม่ได้ใส่ `--fresh`, `--confirm-wipe` ไม่ตรงกับชื่อฐานข้อมูล หรือพบปัญหาระดับร้ายแรงในข้อมูลเว็บเดิม (ข้อความภาษาไทยบนจอบอกว่าเป็นกรณีใด แก้แล้วรันคำสั่งเดิมอีกครั้ง) — หรือเกิดข้อผิดพลาดอื่นระหว่างนำเข้า (บนจอเป็นข้อความ error ของโปรแกรม ฐานข้อมูลอาจมีเนื้อหาไม่ครบ ให้รันใหม่ด้วย `--fresh`) |
| `2` | ใส่ `--strict` และมีไฟล์รูปที่ขาดหรือมีรายการที่ถูกข้าม (การนำเข้าที่ไม่ใช่ dry run เขียนลงฐานข้อมูลไปแล้ว) |

### ไฟล์รายงาน

เมื่อคำสั่งทำงานจนจบ (รวม dry run และกรณีหยุดเพราะปัญหาร้ายแรงในข้อมูลเว็บเดิม) จะเขียนไฟล์สี่ไฟล์ลงใน `--report-dir`
ทับของครั้งก่อน ถ้าคำสั่งหยุดเพราะอาร์กิวเมนต์ผิด (รวมโฟลเดอร์ที่ไม่มีอยู่) เพราะฐานข้อมูลไม่พร้อมให้เขียน หรือเพราะข้อผิดพลาดอื่น
จะพิมพ์เหตุผลบนจอและไม่เขียนไฟล์รายงาน (ไฟล์ของครั้งก่อนยังอยู่)

| ไฟล์ | เนื้อหา |
|---|---|
| `report.txt` | สรุปภาษาไทยชุดเดียวกับที่พิมพ์บนจอ |
| `report.json` | รายงานฉบับเต็ม: จำนวนที่สร้าง, ทุกหน้าของเว็บเดิมพร้อมจำนวนสไลด์หรือรีวิวเทียบกับที่นำเข้าได้, ไฟล์ที่ขาด, รายการที่ถูกข้ามทั้งหมด, ปัญหาที่พบ |
| `missing-legacy-files.txt` | ไฟล์รูปที่เว็บเดิมอ้างถึงแต่หาไม่เจอในโฟลเดอร์ `--legacy` หนึ่ง path ต่อบรรทัด คิดจากโฟลเดอร์ของเว็บเดิม |
| `missing-wp-uploads.txt` | ไฟล์รูปจาก WordPress ที่หาไม่เจอใน `--wp-uploads` หนึ่ง path ต่อบรรทัด คิดจาก `wp-content/uploads` (เช่น `2024/04/รูป.jpg`) |

สรุปบนจอและใน `report.txt` แสดงอย่างมาก 20 รายการต่อรายการยาวแต่ละชุด (ไฟล์ที่ขาดแต่ละชนิด และรายการที่ถูกข้าม)
แล้วบอกว่ามีอีกกี่รายการ รายการไฟล์ที่ขาดฉบับเต็มอยู่ใน `missing-legacy-files.txt` และ `missing-wp-uploads.txt`
ส่วนรายการที่ถูกข้ามฉบับเต็มมีเฉพาะใน `report.json` (`skipped`)

ไฟล์รายชื่อทั้งสองไม่มีบรรทัดหัว และเป็นไฟล์ว่างเมื่อไม่มีไฟล์ที่ขาด จึงใช้เป็นรายการคัดลอกไฟล์ได้ทันที
ตัวอย่างการเอารูปที่ขาดจากเซิร์ฟเวอร์ WordPress:

```bash
# บนเซิร์ฟเวอร์ WordPress (คัดลอก missing-wp-uploads.txt ขึ้นไปก่อน): รวมเฉพาะไฟล์ในรายการเป็นไฟล์เดียว
cd /path/to/wp-content/uploads
tar -czf ~/missing-wp-uploads.tar.gz -T ~/missing-wp-uploads.txt

# หรือดึงจากเครื่องนี้ด้วย rsync โดยใช้รายการเป็นตัวกำหนดไฟล์
rsync -av --files-from=.tmp/migration/missing-wp-uploads.txt user@server:/path/to/wp-content/uploads/ .tmp/wp-uploads/
```

แตกไฟล์หรือวางไฟล์ไว้ในโฟลเดอร์เดียวโดยคงโครงสร้างโฟลเดอร์ย่อยเดิม (เช่น `.tmp/wp-uploads/2024/04/รูป.jpg`)
แล้วรัน `--dry-run --wp-uploads .tmp/wp-uploads` อีกครั้ง: `missing-wp-uploads.txt` ควรว่าง

## Notes for later plans

- Pages have a read-only `title`, `<slug> (<book name>)`, written on every save of the page and used in link pickers. Renaming a book does not update the titles of its pages until each page is saved again.
- `reviews` uses Payload's `orderable: true`. The order key is the hidden text field `_order` (fractional index); new reviews are added at the end. Sort with `sort: '_order'`.
