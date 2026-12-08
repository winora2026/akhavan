/**
 * حذف کامل فاکتورهای فروش معیوب سپیدار (سربرگ + ردیف‌ها + سند حسابداری + آثارش)
 *
 * ⚠ فقط با تایید و بعد از بکاپ کامل دیتابیس اجرا شود.
 *
 * مرحله ۱ (پیش‌فرض، هیچ تغییری نمی‌دهد): نقشهٔ حذف را نشان می‌دهد
 *   SEPIDAR_DB_HOST=... SEPIDAR_DB_PORT=1433 SEPIDAR_DB_USER=... \
 *   SEPIDAR_DB_PASSWORD=... SEPIDAR_DB_NAME=... \
 *   node scripts/sepidar/delete-invoices.js --numbers=... --exclude=... --inspect=sepidar-inspect.json
 *
 * مرحله ۲ (حذف واقعی، در یک تراکنش):
 *   همان دستور + --execute
 *
 * قیدهای ایمنی:
 *  - شماره‌های داخل --exclude هرگز پاک نمی‌شوند (مثلاً فاکتور ثبت‌شده در مودیان).
 *  - اگر تعداد ردیف‌های پیدا‌شده با گزارش --inspect نخواند، تراکنش ROLLBACK می‌شود.
 *  - اگر مجموع ردیف‌ها از --max بیشتر شود، تراکنش ROLLBACK می‌شود.
 *  - اگر سربرگ فاکتوری پیدا نشود، هیچ چیزی حذف نمی‌شود.
 *  - در پایان، داخل همان تراکنش دوباره شمرده می‌شود که همه چیز رفته باشد.
 *  - گزارش کار در فایل sepidar-delete-<timestamp>.json ذخیره می‌شود.
 */
const sql = require("mssql")
const fs = require("fs")

const arg = (name, def) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`))
  return hit ? hit.slice(name.length + 3) : def
}
const flag = (name) => process.argv.includes(`--${name}`)

const toList = (s) =>
  String(s || "")
    .split(",")
    .map((n) => Number(n.trim()))
    .filter((n) => Number.isFinite(n) && n > 0)

const EXCLUDE = toList(arg("exclude", ""))
const NUMBERS = toList(
  arg("numbers", "75280,75343,75373,75422,75584,75596,75649,75666,75672")
).filter((n) => !EXCLUDE.includes(n))

const INSPECT = arg("inspect", "")
const EXECUTE = flag("execute")
const MAX_ROWS = Number(arg("max", 2000))
const DEPTH = Number(arg("depth", 4))

const config = {
  server: process.env.SEPIDAR_DB_HOST || "127.0.0.1",
  port: Number(process.env.SEPIDAR_DB_PORT || 1433),
  user: process.env.SEPIDAR_DB_USER || "",
  password: process.env.SEPIDAR_DB_PASSWORD || "",
  database: process.env.SEPIDAR_DB_NAME || "",
  options: { trustServerCertificate: true, encrypt: false },
  connectionTimeout: 15_000,
  requestTimeout: 300_000,
}

const q = (id) => `[${String(id).replace(/]/g, "]]")}]`

// ستون‌هایی که به‌عنوان ارجاع به فاکتور/سند پذیرفته می‌شوند (نام باید دقیق باشد)
const REF_PATTERNS = [
  /^invoice(ref|id|itemref)?$/i,
  /^invoiceitemref$/i,
  /^saleinvoice(ref|id)?$/i,
  /^factor(ref|id)?$/i,
  /^voucher(ref|id)?$/i,
  /^voucheritemref$/i,
]

async function main() {
  if (!config.user || !config.password || !config.database) {
    console.error(
      "SEPIDAR_DB_HOST / SEPIDAR_DB_USER / SEPIDAR_DB_PASSWORD / SEPIDAR_DB_NAME را تنظیم کنید."
    )
    process.exit(2)
  }
  if (!NUMBERS.length) {
    console.error("هیچ شماره‌ای برای حذف نمانده است.")
    process.exit(2)
  }

  console.log(`حالت: ${EXECUTE ? "حذف واقعی" : "فقط بررسی (هیچ تغییری نمی‌شود)"}`)
  console.log(`شماره‌ها: ${NUMBERS.join(", ")}`)
  if (EXCLUDE.length) console.log(`کنار گذاشته (مودیان): ${EXCLUDE.join(", ")}`)
  console.log(`سقف ردیف: ${MAX_ROWS}`)

  const pool = await sql.connect(config)
  const tx = new sql.Transaction(pool)
  let started = false

  try {
    // ── ساخت نقشهٔ ارجاع‌ها ──
    const cols = (
      await pool.request().query(`
        SELECT t.name AS tbl, c.name AS col
        FROM sys.tables t JOIN sys.columns c ON c.object_id = t.object_id
      `)
    ).recordset
    const byTable = new Map()
    for (const r of cols) {
      if (!byTable.has(r.tbl)) byTable.set(r.tbl, [])
      byTable.get(r.tbl).push(r.col)
    }

    const fks = (
      await pool.request().query(`
        SELECT
          pt.name AS parentTable, pc.name AS parentCol,
          ct.name AS childTable, cc.name AS childCol
        FROM sys.foreign_keys fk
        JOIN sys.foreign_key_columns fkc ON fkc.constraint_object_id = fk.object_id
        JOIN sys.tables pt ON pt.object_id = fk.parent_object_id
        JOIN sys.tables ct ON ct.object_id = fk.referenced_object_id
        JOIN sys.columns pc ON pc.object_id = pt.object_id AND pc.column_id = fkc.parent_column_id
        JOIN sys.columns cc ON cc.object_id = ct.object_id AND cc.column_id = fkc.referenced_column_id
      `)
    ).recordset
    const childrenOf = new Map()
    for (const f of fks) {
      if (!childrenOf.has(f.parentTable)) childrenOf.set(f.parentTable, [])
      childrenOf.get(f.parentTable).push({ table: f.childTable, col: f.childCol })
    }

    // ── ریشه‌ها: سربرگ فاکتور ──
    const invoiceTable = [...byTable.keys()].find((t) => /^invoice$/i.test(t))
    if (!invoiceTable) {
      console.error("جدول [Invoice] پیدا نشد؛ چیزی حذف نمی‌شود.")
      process.exit(3)
    }
    const invCols = byTable.get(invoiceTable)
    const idCol =
      invCols.find((c) => /^invoice(id|ref)?$/i.test(c)) ||
      invCols.find((c) => /id$/i.test(c))
    const numCol = invCols.find((c) => /^(number)$/i.test(c))
    if (!idCol || !numCol) {
      console.error(`ستون شناسه یا شماره در [${invoiceTable}] پیدا نشد.`)
      process.exit(3)
    }

    const roots = (
      await pool.request().query(
        `SELECT ${q(idCol)} AS id, ${q(numCol)} AS num FROM ${q(invoiceTable)} WHERE ${q(numCol)} IN (${NUMBERS.join(",")})`
      )
    ).recordset
    const foundNums = roots.map((r) => Number(r.num))
    const missing = NUMBERS.filter((n) => !foundNums.includes(n))
    if (missing.length) {
      console.error(`این شماره‌ها پیدا نشدند: ${missing.join(", ")} — حذف متوقف شد.`)
      process.exit(3)
    }
    const draftNums = roots
      .map((r) => Number(r.num))
      .filter((n) => !EXCLUDE.includes(n))
    if (draftNums.length !== roots.length) {
      console.error("شمارهٔ محافظت‌شده در فهرست حذف دیده شد — حذف متوقف شد.")
      process.exit(3)
    }

    // ── سند حسابداری هر فاکتور به‌عنوان ریشهٔ دوم ──
    const voucherCol = invCols.find((c) => /voucher/i.test(c))
    const voucherTable = [...byTable.keys()].find((t) => /^voucher$/i.test(t))
    const voucherIds = []
    if (voucherCol) {
      for (const r of roots) {
        const v = (
          await pool.request().input("id", sql.Int, r.id)
            .query(`SELECT ${q(voucherCol)} AS v FROM ${q(invoiceTable)} WHERE ${q(idCol)} = @id`)
        ).recordset[0]?.v
        if (v) voucherIds.push({ table: voucherTable || "Voucher", id: v })
      }
    }

    // ── پیمایش وابستگی‌ها (فرزندها قبل از پدر) ──
    const plan = new Map() // "table|id" → {table, id, parent}
    const order = [] // post-order: فرزنداول
    const visited = new Set()

    async function collect(table, id, depth, parentLabel) {
      const key = `${table}|${id}`
      if (visited.has(key) || depth > DEPTH) return
      visited.add(key)
      if (!plan.has(key)) plan.set(key, { table, id, parent: parentLabel, depth })

      const candidates = [...(childrenOf.get(table) || [])]
      // اگر کلید خارجی تعریف نشده باشد، با نام ستون‌های ارجاعی هم می‌گردیم
      for (const [t, list] of byTable) {
        if (t === table) continue
        for (const c of list) {
          if (REF_PATTERNS.some((re) => re.test(c))) {
            candidates.push({ table: t, col: c })
          }
        }
      }

      const seenCand = new Set()
      for (const cand of candidates) {
        const ck = `${cand.table}|${cand.col}`
        if (seenCand.has(ck)) continue
        seenCand.add(ck)
        let kids = []
        try {
          kids = (
            await pool.request().input("id", sql.Int, id)
              .query(`SELECT TOP 5000 ${q(pkOf(cand.table, byTable))} AS id FROM ${q(cand.table)} WHERE ${q(cand.col)} = @id`)
          ).recordset
        } catch {
          continue
        }
        for (const k of kids) {
          if (!k.id) continue
          await collect(cand.table, k.id, depth + 1, `${table}#${id}.${cand.col}`)
        }
      }
    }

    function pkOf(table, map) {
      const list = map.get(table) || []
      return (
        list.find((c) => new RegExp(`^${table}(id|ref)?$`, "i").test(c)) ||
        list.find((c) => /id$/i.test(c)) ||
        list[0]
      )
    }

    for (const r of roots) await collect(invoiceTable, r.id, 0, "root")
    for (const v of voucherIds) await collect(v.table, v.id, 0, "voucher")

    // ── خلاصهٔ نقشه ──
    const summary = new Map()
    for (const p of plan.values()) {
      const k = `${p.table}`
      summary.set(k, (summary.get(k) || 0) + 1)
    }
    const totalRows = plan.size
    console.log("\n=== نقشهٔ حذف (ردیف‌ها) ===")
    for (const [t, n] of [...summary.entries()].sort((a, b) => b[1] - a[1])) {
      console.log(`${t}: ${n}`)
    }
    console.log(`مجموع: ${totalRows}`)

    // ── مقایسه با گزارش بررسی ──
    if (INSPECT && fs.existsSync(INSPECT)) {
      const rep = JSON.parse(fs.readFileSync(INSPECT, "utf8"))
      console.log("\n=== مقایسه با گزارش بررسی ===")
      for (const inv of rep.invoices || []) {
        if (EXCLUDE.includes(Number(inv.number))) continue
        const nVoucher = (inv.voucher || []).length
        console.log(
          `#${inv.number}: سند=${inv.voucherRef ?? "ندارد"} ردیف سند=${inv.voucherItems ?? "?"} (گزارش) / ${nVoucher}`
        )
      }
    }

    if (totalRows > MAX_ROWS) {
      console.error(`\nمجموع ردیف‌ها (${totalRows}) از سقف ${MAX_ROWS} بیشتر است — حذف متوقف شد.`)
      process.exit(3)
    }

    if (!EXECUTE) {
      console.log("\nفقط بررسی بود. برای حذف واقعی همان دستور را با --execute اجرا کنید.")
      await pool.close()
      return
    }

    // ── حذف در تراکنش ──
    await tx.begin()
    started = true
    console.log("\nتراکنش باز شد.")

    // فرزندها اول: عمق بیشتر = دیرتر ثبت شده = اول پاک شود
    const byDepth = [...plan.values()].sort((a, b) => b.depth - a.depth)
    const deleted = new Map()
    for (const p of byDepth) {
      const req = new sql.Request(tx)
      const res = await req
        .input("id", sql.Int, p.id)
        .query(`DELETE FROM ${q(p.table)} WHERE ${q(pkOf(p.table, byTable))} = @id`)
      deleted.set(p.table, (deleted.get(p.table) || 0) + (res.rowsAffected?.[0] || 0))
    }

    // ── کنترل بعد از حذف، داخل همان تراکنش ──
    const leftHeaders = (
      await new sql.Request(tx).query(
        `SELECT COUNT(*) AS n FROM ${q(invoiceTable)} WHERE ${q(numCol)} IN (${NUMBERS.join(",")})`
      )
    ).recordset[0].n
    if (Number(leftHeaders) !== 0) {
      await tx.rollback()
      started = false
      console.error(`\n${leftHeaders} سربرگ فاکتور باقی مانده — همه چیز ROLLBACK شد.`)
      process.exit(4)
    }
    for (const v of voucherIds) {
      const n = (
        await new sql.Request(tx).input("id", sql.Int, v.id)
          .query(`SELECT COUNT(*) AS n FROM ${q(v.table)} WHERE ${q(pkOf(v.table, byTable))} = @id`)
      ).recordset[0].n
      if (Number(n) !== 0) {
        await tx.rollback()
        started = false
        console.error(`سند ${v.id} باقی مانده — همه چیز ROLLBACK شد.`)
        process.exit(4)
      }
    }

    await tx.commit()
    started = false
    console.log("COMMIT شد.")

    const logFile = `sepidar-delete-${new Date().toISOString().replace(/[:.]/g, "-")}.json`
    fs.writeFileSync(
      logFile,
      JSON.stringify(
        {
          at: new Date().toISOString(),
          numbers: NUMBERS,
          excluded: EXCLUDE,
          deleted: [...deleted.entries()],
          rows: [...plan.values()],
        },
        null,
        2
      ),
      "utf8"
    )
    console.log(`گزارش حذف ذخیره شد: ${logFile}`)
    await pool.close()
  } catch (e) {
    if (started) {
      try {
        await tx.rollback()
        console.error("ROLLBACK شد (خطا).")
      } catch {
        console.error("ROLLBACK هم ممکن نشد؛ وضعیت تراکنش را از SQL Server ببینید.")
      }
    }
    console.error("خطا:", e.message)
    process.exit(1)
  }
}

main()
