/**
 * حذف ۸ فاکتور معیوب سپیدار (Sepidar01) همراه با سندهای حسابداری (فقط سندهای غیرمشترک).
 * شناسه‌ها InvoiceId هستند (نه Number).
 * پیش‌فرض: فقط بررسی (هیچ تغییری). برای حذف واقعی: --execute
 */
const sql = require("mssql")
const fs = require("fs")

const flag = (n) => process.argv.includes(`--${n}`)
const EXECUTE = flag("execute")

const envIds = process.env.INVOICE_IDS ? process.env.INVOICE_IDS.split(",").map((s) => Number(s.trim())).filter((n) => Number.isFinite(n)) : null
const TARGET_IDS = envIds && envIds.length ? envIds : [75280, 75343, 75373, 75422, 75584, 75596, 75649, 75666] // 75672 (آرین پارس توربو) کنار گذاشته شد

const config = {
  server: process.env.SEPIDAR_DB_HOST || "192.168.10.65",
  port: Number(process.env.SEPIDAR_DB_PORT || 49907),
  user: process.env.SEPIDAR_DB_USER || "damavand",
  password: process.env.SEPIDAR_DB_PASSWORD || "damavand",
  database: process.env.SEPIDAR_DB_NAME || "Sepidar01",
  options: { trustServerCertificate: true, encrypt: false },
  connectionTimeout: 15_000,
  requestTimeout: 300_000,
}

const q = (id) => `[${String(id).replace(/]/g, "]]")}]`

const REF_COL_PATTERNS = [
  /invoice.*ref$/i,
  /saleinvoice.*ref$/i,
  /factor.*ref$/i,
  /voucher.*ref$/i,
  /accountingvoucher.*ref$/i,
]

async function main() {
  console.log(`حالت: ${EXECUTE ? "حذف واقعی" : "فقط بررسی (هیچ تغییری نمی‌شود)"}`)
  console.log(`شناسه‌ها: ${TARGET_IDS.join(", ")}`)

  const pool = await sql.connect(config)
  const tx = new sql.Transaction(pool)
  let started = false

  try {
    const colsRaw = (await pool.request().query(`
      SELECT s.name AS sch, t.name AS tbl, c.name AS col
      FROM sys.columns c
      JOIN sys.tables t ON t.object_id = c.object_id
      JOIN sys.schemas s ON s.schema_id = t.schema_id
    `)).recordset
    const byTableCols = new Map()
    const tableObj = new Map()
    const objToTable = new Map()
    const tables = (await pool.request().query(`
      SELECT s.name AS sch, t.name AS tbl, t.object_id AS oid
      FROM sys.tables t JOIN sys.schemas s ON s.schema_id = t.schema_id
    `)).recordset
    for (const t of tables) {
      const key = `${t.sch}.${t.tbl}`
      tableObj.set(key, t.oid)
      objToTable.set(t.oid, key)
      byTableCols.set(key, [])
    }
    for (const c of colsRaw) {
      const key = `${c.sch}.${c.tbl}`
      if (byTableCols.has(key)) byTableCols.get(key).push(c.col)
    }

    const fkRows = (await pool.request().query(`
      SELECT fk.referenced_object_id AS parentOid, fk.parent_object_id AS childOid,
             cc.name AS childCol
      FROM sys.foreign_keys fk
      JOIN sys.foreign_key_columns fkc ON fkc.constraint_object_id = fk.object_id
      JOIN sys.columns cc ON cc.object_id = fk.parent_object_id AND cc.column_id = fkc.parent_column_id
    `)).recordset
    const childrenOf = new Map()
    for (const f of fkRows) {
      if (!childrenOf.has(f.parentOid)) childrenOf.set(f.parentOid, [])
      const childKey = objToTable.get(f.childOid)
      if (!childKey) continue
      childrenOf.get(f.parentOid).push({ table: childKey, col: f.childCol })
    }

    const roots = (await pool.request().query(
      `SELECT InvoiceId, Number, VoucherRef FROM SLS.Invoice WHERE InvoiceId IN (${TARGET_IDS.join(",")})`
    )).recordset
    if (roots.length !== TARGET_IDS.length) {
      const found = roots.map((r) => r.InvoiceId)
      const missing = TARGET_IDS.filter((n) => !found.includes(n))
      console.error(`پیدا نشد: ${missing.join(", ")}`)
      process.exit(3)
    }
    console.log(`\n=== فاکتورهای هدف (${roots.length}) ===`)
    for (const r of roots) console.log(`  InvoiceId=${r.InvoiceId} Number=${r.Number} VoucherRef=${r.VoucherRef}`)

    const voucherIds = [...new Set(roots.map((r) => r.VoucherRef).filter((v) => v != null))]
    console.log(`\nسندهای یافت‌شده: ${voucherIds.join(", ")}`)

    // تشخیص سندهای مشترک: اگر سندی توسط فاکتور غیرهدف هم استفاده شده، حذف نمی‌شود
    const sharedVouchers = []
    const vouchersToDelete = []
    for (const v of voucherIds) {
      const cnt = (await pool.request().input("v", sql.Int, v).query(
        `SELECT COUNT(*) AS n FROM SLS.Invoice WHERE VoucherRef = @v AND InvoiceId NOT IN (${TARGET_IDS.join(",")})`
      )).recordset[0].n
      if (cnt > 0) {
        sharedVouchers.push({ v, cnt })
      } else {
        vouchersToDelete.push(v)
      }
    }
    if (sharedVouchers.length) {
      console.log("\n=== سندهای مشترک (حذف نمی‌شوند) ===")
      for (const s of sharedVouchers) console.log(`  VoucherRef=${s.v} — استفاده توسط ${s.cnt} فاکتور دیگر`)
    }
    console.log(`\nسندهایی که حذف می‌شوند: ${vouchersToDelete.join(", ") || "(هیچ)"}`)

    // safety: vouchersToDelete not referenced by other invoices (already ensured above)
    // collect
    const plan = new Map()
    const visited = new Set()

    async function collect(tableKey, id, depth, isRoot) {
      const key = `${tableKey}|${id}`
      if (visited.has(key) || depth > 6) return
      visited.add(key)
      if (!plan.has(key)) plan.set(key, { table: tableKey, id, depth })
      const oid = tableObj.get(tableKey)
      if (!oid) return

      const fkChildren = childrenOf.get(oid) || []
      const seenCand = new Set()
      const candidates = [...fkChildren]
      if (isRoot) {
        for (const [tKey, cols] of byTableCols) {
          if (tKey === tableKey) continue
          for (const c of cols) {
            if (REF_COL_PATTERNS.some((re) => re.test(c))) {
              candidates.push({ table: tKey, col: c })
            }
          }
        }
      }

      for (const cand of candidates) {
        const ck = `${cand.table}|${cand.col}`
        if (seenCand.has(ck)) continue
        seenCand.add(ck)
        const cols = byTableCols.get(cand.table) || []
        const pkCol = cols.find((c) => new RegExp(`^${cand.table.split(".").pop()}(id|ref)?$`, "i").test(c)) ||
          cols.find((c) => /id$/i.test(c)) ||
          cols[0]
        if (!pkCol) continue
        let kids = []
        try {
          kids = (await pool.request().input("id", sql.Int, id).query(
            `SELECT TOP 5000 ${q(pkCol)} AS id FROM ${cand.table.split(".").map(q).join(".")} WHERE ${q(cand.col)} = @id`
          )).recordset
        } catch {
          continue
        }
        for (const k of kids) {
          if (k.id == null) continue
          await collect(cand.table, k.id, depth + 1, false)
        }
      }
    }

    for (const r of roots) await collect("SLS.Invoice", r.InvoiceId, 0, true)
    for (const v of vouchersToDelete) await collect("ACC.Voucher", v, 0, true)

    const summary = new Map()
    for (const p of plan.values()) summary.set(p.table, (summary.get(p.table) || 0) + 1)
    const totalRows = plan.size
    console.log("\n=== نقشهٔ حذف ===")
    for (const [t, n] of [...summary.entries()].sort((a, b) => b[1] - a[1])) console.log(`${t}: ${n}`)
    console.log(`مجموع: ${totalRows}`)

    if (totalRows > 5000) {
      console.error(`\nمجموع ردیف‌ها (${totalRows}) خیلی زیاد است — متوقف شد.`)
      process.exit(3)
    }

    if (!EXECUTE) {
      console.log("\nفقط بررسی بود. برای حذف واقعی همان دستور را با --execute اجرا کنید.")
      fs.writeFileSync("sepidar-delete-plan.json", JSON.stringify({ at: new Date().toISOString(), targets: TARGET_IDS, vouchersToDelete, sharedVouchers, rows: [...plan.values()] }, null, 2), "utf8")
      console.log("نقشه ذخیره شد: sepidar-delete-plan.json")
      await pool.close()
      return
    }

    await tx.begin()
    started = true
    console.log("\nتراکنش باز شد.")

    const byDepth = [...plan.values()].sort((a, b) => b.depth - a.depth)
    const deleted = new Map()
    for (const p of byDepth) {
      const tblParts = p.table.split(".").map(q).join(".")
      const cols = byTableCols.get(p.table) || []
      const pkCol = cols.find((c) => new RegExp(`^${p.table.split(".").pop()}(id|ref)?$`, "i").test(c)) ||
        cols.find((c) => /id$/i.test(c)) ||
        cols[0]
      const req = new sql.Request(tx)
      const res = await req.input("id", sql.Int, p.id).query(`DELETE FROM ${tblParts} WHERE ${q(pkCol)} = @id`)
      deleted.set(p.table, (deleted.get(p.table) || 0) + (res.rowsAffected?.[0] || 0))
    }

    // verify invoices gone
    const leftHeaders = (await new sql.Request(tx).query(
      `SELECT COUNT(*) AS n FROM SLS.Invoice WHERE InvoiceId IN (${TARGET_IDS.join(",")})`
    )).recordset[0].n
    if (Number(leftHeaders) !== 0) {
      await tx.rollback(); started = false
      console.error(`\n${leftHeaders} سربرگ فاکتور باقی مانده — ROLLBACK.`)
      process.exit(4)
    }
    for (const v of vouchersToDelete) {
      const n = (await new sql.Request(tx).input("id", sql.Int, v).query(
        `SELECT COUNT(*) AS n FROM ACC.Voucher WHERE VoucherId = @id`
      )).recordset[0].n
      if (Number(n) !== 0) {
        await tx.rollback(); started = false
        console.error(`سند ${v} باقی مانده — ROLLBACK.`)
        process.exit(4)
      }
    }

    await tx.commit()
    started = false
    console.log("COMMIT شد.")

    const logFile = `sepidar-delete-${new Date().toISOString().replace(/[:.]/g, "-")}.json`
    fs.writeFileSync(logFile, JSON.stringify({ at: new Date().toISOString(), targets: TARGET_IDS, vouchersToDelete, sharedVouchers, deleted: [...deleted.entries()] }, null, 2), "utf8")
    console.log(`گزارش حذف ذخیره شد: ${logFile}`)
    await pool.close()
  } catch (e) {
    if (started) {
      try { await tx.rollback(); console.error("ROLLBACK شد (خطا).") } catch { console.error("ROLLBACK ممکن نشد.") }
    }
    console.error("خطا:", e.message)
    process.exit(1)
  }
}

main().catch((e) => { console.error("خطا:", e.message); process.exit(1) })
