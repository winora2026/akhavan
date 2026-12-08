/**
 * بررسی فقط-خواندنی دیتابیس سپیدار برای فاکتورهای معیوب
 *
 * اجرا (روی شبکه‌ای که به سرور سپیدار دسترسی دارد):
 *   SEPIDAR_DB_HOST=... SEPIDAR_DB_PORT=1433 \
 *   SEPIDAR_DB_USER=... SEPIDAR_DB_PASSWORD=... SEPIDAR_DB_NAME=... \
 *   node scripts/sepidar/inspect-invoice.js --numbers=75280,75343,75373,75422,75584,75596,75649,75666,75672 \
 *     --out=sepidar-inspect.json
 *
 * این اسکریپت هیچ چیزی را تغییر نمی‌دهد؛ فقط SELECT می‌زند.
 * هدف: برای هر شماره فاکتور، سربرگ فاکتور، ردیف‌های کالا، سند حسابداری،
 * ردیف‌های سند و حرکات انبار را پیدا کند تا قبل از حذف بدانیم دقیقاً چه چیزی پاک می‌شود.
 */
const sql = require("mssql")
const fs = require("fs")

const arg = (name, def) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`))
  return hit ? hit.slice(name.length + 3) : def
}

const toList = (s) =>
  String(s || "")
    .split(",")
    .map((n) => Number(n.trim()))
    .filter((n) => Number.isFinite(n) && n > 0)

// فاکتورهای مودیان‌ثبت‌شده با --exclude کنار گذاشته می‌شوند (فعلاً آرین پارس توربو)
const EXCLUDE = toList(arg("exclude", ""))
const NUMBERS = toList(
  arg("numbers", "75280,75343,75373,75422,75584,75596,75649,75666,75672")
).filter((n) => !EXCLUDE.includes(n))

const OUT = arg("out", "")

const config = {
  server: process.env.SEPIDAR_DB_HOST || "127.0.0.1",
  port: Number(process.env.SEPIDAR_DB_PORT || 1433),
  user: process.env.SEPIDAR_DB_USER || "",
  password: process.env.SEPIDAR_DB_PASSWORD || "",
  database: process.env.SEPIDAR_DB_NAME || "",
  options: { trustServerCertificate: true, encrypt: false },
  connectionTimeout: 15_000,
  requestTimeout: 120_000,
}

const q = (id) => `[${String(id).replace(/]/g, "]]")}]`

const plain = (v) =>
  v instanceof Date ? v.toISOString().replace("T", " ").slice(0, 19) : v
const rowText = (r) =>
  Object.entries(r)
    .filter(([, v]) => v !== null && v !== undefined && v !== "")
    .map(([k, v]) => `${k}=${plain(v)}`)
    .join(" | ")

async function main() {
  if (!config.user || !config.password || !config.database) {
    console.error(
      "SEPIDAR_DB_HOST / SEPIDAR_DB_USER / SEPIDAR_DB_PASSWORD / SEPIDAR_DB_NAME را تنظیم کنید."
    )
    process.exit(2)
  }

  const pool = await sql.connect(config)
  const report = { at: new Date().toISOString(), numbers: NUMBERS, excluded: EXCLUDE, tables: {}, invoices: [] }
  console.log(`numbers: ${NUMBERS.join(", ")}`)
  if (EXCLUDE.length) console.log(`کنار گذاشته شد (مودیان): ${EXCLUDE.join(", ")}`)

  const meta = await pool.request().query("SELECT DB_NAME() AS db, @@VERSION AS ver")
  console.log(`db: ${meta.recordset[0].db}`)
  console.log(`server: ${String(meta.recordset[0].ver).split("\n")[0]}`)

  // ── همهٔ جدول‌ها و ستون‌ها (برای پیدا کردن نام دقیق) ──
  const cols = (
    await pool.request().query(`
      SELECT t.name AS tbl, c.name AS col
      FROM sys.tables t JOIN sys.columns c ON c.object_id = t.object_id
      ORDER BY t.name, c.column_id
    `)
  ).recordset

  const byTable = new Map()
  for (const r of cols) {
    if (!byTable.has(r.tbl)) byTable.set(r.tbl, [])
    byTable.get(r.tbl).push(r.col)
  }

  const related = [...byTable.keys()].filter((t) =>
    /invoice|voucher|stock|journal|sanad|returned|receipt|settle|moadian|tax|electronic|fiscal|period/i.test(
      t
    )
  )
  console.log(`\n=== جدول‌های مرتبط (${related.length}) ===`)
  for (const name of related) {
    const list = byTable.get(name)
    report.tables[name] = list
    console.log(`${name}: ${list.slice(0, 25).join(", ")}${list.length > 25 ? " ..." : ""}`)
  }

  // ── جدول‌هایی که ستون شماره دارند ──
  const numberCols = cols.filter((c) =>
    /^(number|invoicenumber|factornumber|number_|salenumber)$/i.test(c.col)
  )

  console.log("\n=== ردیف‌های این شماره‌ها ===")
  for (const c of numberCols) {
    const req = pool.request()
    const ph = NUMBERS.map((n, i) => {
      req.input(`n${i}`, sql.Int, n)
      return `@n${i}`
    })
    let rows = []
    try {
      rows = (
        await req.query(
          `SELECT TOP 200 * FROM ${q(c.tbl)} WHERE ${q(c.col)} IN (${ph.join(",")})`
        )
      ).recordset
    } catch (e) {
      console.log(`${c.tbl}.${c.col}: خطا (${e.message})`)
      continue
    }
    if (!rows.length) continue
    console.log(`\n${c.tbl}.${c.col}: ${rows.length} ردیف`)
    for (const r of rows) console.log("  " + rowText(r))
  }

  // ── فاکتورها و سند حسابداری هرکدام ──
  const invoiceTable = [...byTable.keys()].find((t) => /^invoice$/i.test(t))
  if (!invoiceTable) {
    console.log("\nجدول [Invoice] پیدا نشد؛ نام جدول فاکتور را از فهرست بالا بگویید.")
    await pool.close()
    return
  }

  const invCols = byTable.get(invoiceTable)
  const idCol =
    invCols.find((c) => /^invoice(id|ref)?$/i.test(c)) ||
    invCols.find((c) => /id$/i.test(c)) ||
    "InvoiceID"
  const numCol = invCols.find((c) => /^(number)$/i.test(c)) || "Number"
  const voucherCol = invCols.find((c) => /voucher/i.test(c))

  const invoices = (
    await pool.request().query(
      `SELECT * FROM ${q(invoiceTable)} WHERE ${q(numCol)} IN (${NUMBERS.join(",")})`
    )
  ).recordset

  console.log(`\n=== ${invoiceTable}: ${invoices.length} ردیف از ${NUMBERS.length} شمارهٔ خواسته‌شده ===`)
  for (const inv of invoices) {
    const id = inv[idCol]
    const entry = { number: inv[numCol], id, invoice: JSON.parse(JSON.stringify(inv, (_k, v) => plain(v))), children: {} }

    // ردیف‌های وابسته (ردیف کالا، extras و ...)
    const childCols = cols.filter((c) =>
      /^(invoiceref|invoiceid|invoiceitemref)$/i.test(c.col)
    )
    for (const c of childCols) {
      if (c.tbl === invoiceTable) continue
      try {
        const n = (
          await pool.request().input("id", sql.Int, id)
            .query(`SELECT COUNT(*) AS n FROM ${q(c.tbl)} WHERE ${q(c.col)} = @id`)
        ).recordset[0].n
        if (n > 0) entry.children[`${c.tbl}.${c.col}`] = n
      } catch {
        // ستون از نوع دیگری است؛ رد می‌شویم
      }
    }

    // سند حسابداری
    if (voucherCol && inv[voucherCol]) {
      const voucherId = inv[voucherCol]
      entry.voucherRef = voucherId
      const voucherTable = [...byTable.keys()].find((t) => /^voucher$/i.test(t))
      if (voucherTable) {
        const vCols = byTable.get(voucherTable)
        const vIdCol =
          vCols.find((c) => /^voucher(id|ref)?$/i.test(c)) || "VoucherID"
        try {
          const v = (
            await pool.request().input("id", sql.Int, voucherId)
              .query(`SELECT * FROM ${q(voucherTable)} WHERE ${q(vIdCol)} = @id`)
          ).recordset
          entry.voucher = v.map((r) => JSON.parse(JSON.stringify(r, (_k, x) => plain(x))))
          const vItemTable = [...byTable.keys()].find((t) => /^voucheritem$/i.test(t))
          if (vItemTable) {
            const viCols = byTable.get(vItemTable)
            const vRefCol = viCols.find((c) => /voucher(ref|id)?$/i.test(c)) || "VoucherRef"
            const n = (
              await pool.request().input("id", sql.Int, voucherId)
                .query(`SELECT COUNT(*) AS n FROM ${q(vItemTable)} WHERE ${q(vRefCol)} = @id`)
            ).recordset[0].n
            entry.voucherItems = n
          }
        } catch (e) {
          entry.voucherError = e.message
        }
      }
    }

    console.log(
      `\n#${inv[numCol]} (${idCol}=${id})` +
        (entry.voucherRef ? ` | سند: ${entry.voucherRef}` : " | بدون سند") +
        `\n  ${rowText(inv)}`
    )
    for (const [k, v] of Object.entries(entry.children)) console.log(`  ${k}: ${v}`)
    if (entry.voucherItems != null) console.log(`  VoucherItem: ${entry.voucherItems}`)
    if (entry.voucher?.[0]) console.log(`  سند: ${rowText(entry.voucher[0])}`)

    report.invoices.push(entry)
  }

  const missing = NUMBERS.filter((n) => !invoices.some((i) => Number(i[numCol]) === n))
  if (missing.length) console.log(`\nپیدا نشد: ${missing.join(", ")}`)

  if (OUT) {
    fs.writeFileSync(OUT, JSON.stringify(report, null, 2), "utf8")
    console.log(`\nگزارش ذخیره شد: ${OUT}`)
  }

  await pool.close()
}

main().catch((e) => {
  console.error("خطا:", e.message)
  process.exit(1)
})
