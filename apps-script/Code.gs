/**
 * Backend hóa đơn dịch vụ - Google Apps Script (gắn với Google Sheet).
 * Cách dùng: xem README.md. Chạy hàm setup() MỘT LẦN để tạo sheet + mã truy cập.
 * Sau khi dán bản này: chạy seedMenu() MỘT LẦN để nạp bảng giá Sohee Nail + Eyelash,
 * rồi Triển khai > Quản lý bản triển khai > Sửa > Phiên bản mới.
 *
 * Thay đổi so với bản trước:
 *  - Services có thêm cột hint (gợi ý khoảng giá) và group (nhóm dịch vụ).
 *  - Invoices có thêm cột discountType ('amount' | 'percent') và discountValue.
 *  - createInvoice nhận giá riêng cho từng dòng (price) và giảm giá theo tiền hoặc %.
 */

const SHEETS = {
  Services: ["id", "name", "price", "active", "hint", "group"],
  Invoices: [
    "id",
    "number",
    "customer",
    "phone",
    "note",
    "subtotal",
    "discount",
    "total",
    "createdAt",
    "discountType",
    "discountValue",
  ],
  InvoiceItems: ["invoiceId", "serviceId", "name", "price", "qty", "amount"],
};

const CACHE_TTL = 600;

// Bảng giá (đơn vị: đồng). Với dịch vụ có khoảng giá, giá cơ bản = giá thấp nhất,
// khi tạo hóa đơn có thể sửa lại giá cho từng khách.
// [nhóm, tên, giá cơ bản, gợi ý khoảng giá]
const MENU = [
  // Nail - Design
  ["Design", "Vẽ gel / gel nổi", 10000, "10.000 - 30.000đ"],
  ["Design", "Vẽ hoạt hình", 10000, "10.000 - 30.000đ"],
  ["Design", "Nặng gel / thú nổi", 10000, "10.000 - 60.000đ"],
  ["Design", "Phụ kiện charm", 5000, "5.000 - 20.000đ"],
  ["Design", "Đá / bi / xích", 5000, "5.000 - 20.000đ"],
  ["Design", "Sticker, fench, ombre", 5000, "5.000 - 20.000đ"],
  ["Design", "Ánh xà cừ / nhũ / foil", 5000, "5.000 - 20.000đ"],
  ["Design", "Tráng gương, mắt mèo", 5000, "5.000 - 10.000đ"],
  // Nail - Nối móng
  ["Nối móng", "Up + sơn", 130000, ""],
  ["Nối móng", "Đắp gel", 150000, "150.000 - 200.000đ"],
  ["Nối móng", "Đắp gel gôm - bột", 150000, "150.000 - 200.000đ"],
  ["Nối móng", "Refill móng", 50000, "50.000 - 80.000đ"],
  // Nail - Sơn gel
  ["Sơn gel", "Sơn gel màu", 60000, ""],
  ["Sơn gel", "Sơn thạch", 70000, ""],
  ["Sơn gel", "Sơn mắt mèo", 100000, ""],
  ["Sơn gel", "Sơn BIAB", 150000, ""],
  // Nail - Làm sạch
  ["Làm sạch", "Cắt da", 30000, ""],
  ["Làm sạch", "Phá sơn gel", 20000, ""],
  ["Làm sạch", "Tháo móng up", 30000, ""],
  // Eyelash - Mi tự nhiên
  ["Mi tự nhiên", "Mi Classic", 200000, ""],
  ["Mi tự nhiên", "Mi Em Bé", 220000, ""],
  ["Mi tự nhiên", "Mi Sole", 220000, ""],
  ["Mi tự nhiên", "Mi Lông Thỏ", 250000, ""],
  ["Mi tự nhiên", "Mi Mái Hiên", 250000, ""],
  // Eyelash - Mi thiết kế
  ["Mi thiết kế", "Mi Anime", 250000, ""],
  ["Mi thiết kế", "Mi Volume", 300000, ""],
  ["Mi thiết kế", "Mi Douyin", 250000, ""],
  ["Mi thiết kế", "Mi Foxy", 250000, ""],
  ["Mi thiết kế", "Mi Ulzzang", 250000, ""],
  // Eyelash - Dịch vụ khác
  ["Dịch vụ mi khác", "Uốn mi", 150000, ""],
  ["Dịch vụ mi khác", "Nối mi dưới", 30000, ""],
  ["Dịch vụ mi khác", "Dặm mi", 100000, "50% giá nối"],
];

function setup() {
  const ss = SpreadsheetApp.getActive();
  Object.keys(SHEETS).forEach(function (name) {
    let sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, SHEETS[name].length)
        .setValues([SHEETS[name]])
        .setFontWeight("bold");
      sh.setFrozenRows(1);
    }
  });
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty("ACCESS_KEY")) {
    props.setProperty("ACCESS_KEY", Utilities.getUuid().slice(0, 8));
  }
  Logger.log(
    "MÃ TRUY CẬP (nhập vào web ở tab Cài đặt): " +
      props.getProperty("ACCESS_KEY"),
  );
}

// Cập nhật dòng tiêu đề cho các cột mới (không đụng tới dữ liệu cũ).
function ensureHeaders_() {
  const ss = SpreadsheetApp.getActive();
  Object.keys(SHEETS).forEach(function (name) {
    const sh = ss.getSheetByName(name);
    if (!sh) return;
    sh.getRange(1, 1, 1, SHEETS[name].length)
      .setValues([SHEETS[name]])
      .setFontWeight("bold");
    sh.setFrozenRows(1);
  });
}

// Nạp bảng giá vào sheet Services. Chạy nhiều lần cũng không bị trùng.
// Các "Dịch vụ mẫu A/B/C" của setup() sẽ bị ẩn.
function seedMenu() {
  ensureHeaders_();
  const sh = sheet_("Services");
  const cols = SHEETS.Services.length;
  const last = sh.getLastRow();
  const existing = {};
  if (last > 1) {
    const vals = sh.getRange(2, 1, last - 1, cols).getValues();
    vals.forEach(function (r, i) {
      existing[r[1] + "|" + r[5]] = true;
      if (String(r[1]).indexOf("Dịch vụ mẫu") === 0 && !r[5])
        sh.getRange(i + 2, 4).setValue(false);
    });
  }
  const rows = MENU.filter(function (m) {
    return !existing[m[1] + "|" + m[0]];
  }).map(function (m) {
    return [Utilities.getUuid(), m[1], m[2], true, m[3], m[0]];
  });
  if (rows.length) sh.getRange(last + 1, 1, rows.length, cols).setValues(rows);
  clearCache();
  Logger.log(
    "Đã thêm " +
      rows.length +
      " dịch vụ (bỏ qua " +
      (MENU.length - rows.length) +
      " dịch vụ đã có).",
  );
}

function clearCache() {
  cacheDel_("services", "invoices");
}

function doGet() {
  return json_({ ok: true, data: "Hóa đơn API đang chạy" });
}

function doPost(e) {
  let req;
  try {
    req = JSON.parse(e.postData.contents);
  } catch (err) {
    return json_({ ok: false, error: "Dữ liệu gửi lên không hợp lệ" });
  }
  const key = PropertiesService.getScriptProperties().getProperty("ACCESS_KEY");
  if (!key || req.key !== key)
    return json_({ ok: false, error: "Sai mã truy cập" });

  const isWrite =
    req.action === "saveService" ||
    req.action === "deleteService" ||
    req.action === "createInvoice";
  const lock = isWrite ? LockService.getScriptLock() : null;
  if (lock) lock.waitLock(20000);
  try {
    let data;
    switch (req.action) {
      case "listServices":
        data = listServices_();
        break;
      case "saveService":
        data = saveService_(req);
        cacheDel_("services");
        break;
      case "deleteService":
        data = deleteService_(req);
        cacheDel_("services");
        break;
      case "createInvoice":
        data = createInvoice_(req);
        break;
      case "listInvoices":
        data = listInvoices_();
        break;
      case "getInvoice":
        data = getInvoice_(req.id);
        break;
      default:
        throw new Error("Hành động không hợp lệ");
    }
    return json_({ ok: true, data: data });
  } catch (err) {
    return json_({ ok: false, error: String(err.message || err) });
  } finally {
    if (lock) lock.releaseLock();
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON,
  );
}

/* ---------- Cache ---------- */
function cacheGet_(k) {
  try {
    const v = CacheService.getScriptCache().get(k);
    return v ? JSON.parse(v) : null;
  } catch (e) {
    return null;
  }
}
function cachePut_(k, val) {
  try {
    CacheService.getScriptCache().put(k, JSON.stringify(val), CACHE_TTL);
  } catch (e) {}
}
function cacheDel_() {
  try {
    CacheService.getScriptCache().removeAll(
      Array.prototype.slice.call(arguments),
    );
  } catch (e) {}
}

/* ---------- Sheet helpers ---------- */
function sheet_(name) {
  const sh = SpreadsheetApp.getActive().getSheetByName(name);
  if (!sh) throw new Error("Chưa có sheet " + name + " - hãy chạy setup()");
  return sh;
}

function toObj_(head, row) {
  const o = {};
  head.forEach(function (h, i) {
    o[h] = row[i];
  });
  return o;
}

// Đọc toàn bộ sheet nhỏ (chỉ dùng cho Services). Dùng tên cột theo SHEETS
// nên vẫn chạy đúng kể cả khi dòng tiêu đề trong Sheet chưa cập nhật.
function rows_(name) {
  const v = sheet_(name).getDataRange().getValues();
  v.shift();
  const head = SHEETS[name];
  return v.map(function (r) {
    return toObj_(head, r);
  });
}

function findRows_(name, id) {
  const sh = sheet_(name);
  const last = sh.getLastRow();
  if (last < 2) return [];
  const found = sh
    .getRange(2, 1, last - 1, 1)
    .createTextFinder(String(id))
    .matchCase(true)
    .matchEntireCell(true)
    .findAll();
  if (!found.length) return [];
  const nums = found.map(function (r) {
    return r.getRow();
  });
  const lo = Math.min.apply(null, nums);
  const hi = Math.max.apply(null, nums);
  const head = SHEETS[name];
  return sh
    .getRange(lo, 1, hi - lo + 1, head.length)
    .getValues()
    .filter(function (r) {
      return r[0] === id;
    })
    .map(function (r) {
      return toObj_(head, r);
    });
}

/* ---------- Dịch vụ ---------- */
function listServices_() {
  const cached = cacheGet_("services");
  if (cached) return cached;
  const list = rows_("Services")
    .filter(function (s) {
      return s.active === true || s.active === "TRUE";
    })
    .map(function (s) {
      return {
        id: s.id,
        name: s.name,
        price: Number(s.price),
        active: true,
        hint: String(s.hint || ""),
        group: String(s.group || ""),
      };
    });
  cachePut_("services", list);
  return list;
}

function saveService_(req) {
  const name = String(req.name || "").trim();
  const price = Number(req.price);
  if (!name) throw new Error("Thiếu tên dịch vụ");
  if (!isFinite(price) || price < 0) throw new Error("Giá không hợp lệ");
  const sh = sheet_("Services");
  if (req.id) {
    const ids = sh
      .getRange(2, 1, Math.max(sh.getLastRow() - 1, 1), 1)
      .getValues();
    for (let i = 0; i < ids.length; i++) {
      if (ids[i][0] === req.id) {
        sh.getRange(i + 2, 2, 1, 3).setValues([[name, price, true]]);
        return { id: req.id, name: name, price: price, active: true };
      }
    }
    throw new Error("Không tìm thấy dịch vụ");
  }
  const id = Utilities.getUuid();
  sh.appendRow([id, name, price, true, "", ""]);
  return {
    id: id,
    name: name,
    price: price,
    active: true,
    hint: "",
    group: "",
  };
}

function deleteService_(req) {
  const sh = sheet_("Services");
  const ids = sh
    .getRange(2, 1, Math.max(sh.getLastRow() - 1, 1), 1)
    .getValues();
  for (let i = 0; i < ids.length; i++) {
    if (ids[i][0] === req.id) {
      sh.getRange(i + 2, 4).setValue(false);
      return true;
    }
  }
  throw new Error("Không tìm thấy dịch vụ");
}

/* ---------- Hóa đơn ---------- */
function nextSeq_(prefix) {
  const props = PropertiesService.getScriptProperties();
  const k = "SEQ_" + prefix;
  let n = Number(props.getProperty(k));
  if (!n) {
    n = 0;
    const sh = sheet_("Invoices");
    const last = sh.getLastRow();
    if (last > 1) {
      sh.getRange(2, 2, last - 1, 1)
        .getValues()
        .forEach(function (r) {
          if (String(r[0]).indexOf(prefix) === 0) n++;
        });
    }
  }
  n++;
  props.setProperty(k, String(n));
  return n;
}

function createInvoice_(req) {
  const items = req.items || [];
  if (!items.length) throw new Error("Chưa chọn dịch vụ nào");
  // Dịch vụ phải có trong Sheet. Giá mặc định lấy từ Sheet,
  // nhưng cho phép sửa giá riêng cho từng dòng (it.price).
  const catalog = {};
  listServices_().forEach(function (s) {
    catalog[s.id] = s;
  });

  let subtotal = 0;
  const lines = items.map(function (it) {
    const s = catalog[it.serviceId];
    const qty = Math.floor(Number(it.qty));
    if (!s) throw new Error("Dịch vụ không tồn tại hoặc đã bị ẩn");
    if (!(qty > 0) || qty > 9999) throw new Error("Số lượng không hợp lệ");
    let price = s.price;
    if (it.price !== undefined && it.price !== null && it.price !== "") {
      price = Math.round(Number(it.price));
      if (!isFinite(price) || price < 0 || price > 1000000000)
        throw new Error("Giá không hợp lệ");
    }
    const amount = price * qty;
    subtotal += amount;
    return {
      serviceId: s.id,
      name: s.name,
      price: price,
      qty: qty,
      amount: amount,
    };
  });

  // Giảm giá: theo tiền ('amount') hoặc theo phần trăm ('percent'). Luôn tính lại ở server.
  const discountType = req.discountType === "percent" ? "percent" : "amount";
  let discountValue = Math.max(Number(req.discountValue) || 0, 0);
  let discount;
  if (discountType === "percent") {
    discountValue = Math.min(discountValue, 100);
    discount = Math.round((subtotal * discountValue) / 100);
  } else {
    discountValue = Math.min(Math.round(discountValue), subtotal);
    discount = discountValue;
  }
  const total = subtotal - discount;

  const now = new Date();
  const prefix = Utilities.formatDate(now, "Asia/Ho_Chi_Minh", "yyyyMM");
  const number = prefix + "-" + ("0000" + nextSeq_(prefix)).slice(-4);
  const id = Utilities.getUuid();
  const createdAt = now.toISOString();
  const customer = String(req.customer || "").trim();
  const phone = String(req.phone || "").trim();
  const note = String(req.note || "").trim();

  sheet_("Invoices").appendRow([
    id,
    number,
    customer,
    "'" + phone,
    note,
    subtotal,
    discount,
    total,
    createdAt,
    discountType,
    discountValue,
  ]);
  const isheet = sheet_("InvoiceItems");
  isheet.getRange(isheet.getLastRow() + 1, 1, lines.length, 6).setValues(
    lines.map(function (l) {
      return [id, l.serviceId, l.name, l.price, l.qty, l.amount];
    }),
  );

  const out = {
    id: id,
    number: number,
    customer: customer,
    phone: phone,
    note: note,
    subtotal: subtotal,
    discount: discount,
    total: total,
    createdAt: createdAt,
    discountType: discountType,
    discountValue: discountValue,
    items: lines,
  };
  cacheDel_("invoices");
  cachePut_("inv_" + id, out);
  return out;
}

function normInvoice_(r) {
  const type = r.discountType === "percent" ? "percent" : "amount";
  const disc = Number(r.discount);
  return {
    id: r.id,
    number: r.number,
    customer: r.customer,
    phone: String(r.phone || "").replace(/^'/, ""),
    note: r.note,
    subtotal: Number(r.subtotal),
    discount: disc,
    total: Number(r.total),
    createdAt:
      r.createdAt instanceof Date ? r.createdAt.toISOString() : r.createdAt,
    discountType: type,
    discountValue:
      r.discountValue === "" || r.discountValue === undefined
        ? disc
        : Number(r.discountValue),
  };
}

function listInvoices_() {
  const cached = cacheGet_("invoices");
  if (cached) return cached;
  const sh = sheet_("Invoices");
  const last = sh.getLastRow();
  if (last < 2) return [];
  const n = Math.min(100, last - 1);
  const head = SHEETS.Invoices;
  const list = sh
    .getRange(last - n + 1, 1, n, head.length)
    .getValues()
    .map(function (r) {
      return normInvoice_(toObj_(head, r));
    })
    .reverse();
  cachePut_("invoices", list);
  return list;
}

function getInvoice_(id) {
  const cached = cacheGet_("inv_" + id);
  if (cached) return cached;
  const inv = findRows_("Invoices", id)[0];
  if (!inv) throw new Error("Không tìm thấy hóa đơn");
  const items = findRows_("InvoiceItems", id).map(function (r) {
    return {
      serviceId: r.serviceId,
      name: r.name,
      price: Number(r.price),
      qty: Number(r.qty),
      amount: Number(r.amount),
    };
  });
  const o = normInvoice_(inv);
  o.items = items;
  cachePut_("inv_" + id, o);
  return o;
}
