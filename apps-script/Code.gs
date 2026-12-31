/**
 * Backend hóa đơn dịch vụ - Google Apps Script (gắn với Google Sheet).
 * Telegram nằm ở file Telegram.gs.
 * Sau khi dán file này: chạy upgrade() MỘT LẦN, rồi triển khai Phiên bản mới.
 * Tài khoản nhân viên nằm ở sheet Users (sửa trực tiếp trên Google Sheet).
 */

// Chỉ dùng để tạo sheet Users lần đầu.
const DEFAULT_USERS = [
  "khatu",
  "khamy",
  "giathu",
  "phuong",
  "nhanvien1",
  "nhanvien2",
  "nhanvien3",
  "nhanvien4",
  "nhanvien5",
];
const DEFAULT_OWNER = "khatu";
const DEFAULT_PASS = "123456";

const SHEETS = {
  Users: ["username", "fullName", "password", "isOwner", "active"],
  Services: [
    "id",
    "name",
    "price",
    "active",
    "hint",
    "group",
    "pinned",
    "updatedBy",
  ],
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
    "createdBy",
    "staffAmounts",
  ],
  InvoiceItems: [
    "invoiceId",
    "serviceId",
    "name",
    "price",
    "qty",
    "amount",
    "staff",
  ],
  Bookings: [
    "id",
    "date",
    "time",
    "customer",
    "phone",
    "note",
    "serviceIds",
    "serviceNames",
    "active",
    "deposit",
    "createdBy",
    "updatedBy",
  ],
  Logs: ["time", "user", "action", "target", "detail"],
};

const CACHE_TTL = 600;
const USERS_TTL = 60; // sửa sheet Users thì tối đa 1 phút sau có hiệu lực
const WRITES = [
  "saveService",
  "deleteService",
  "pinService",
  "saveBooking",
  "deleteBooking",
  "createInvoice",
];
const OWNER_ONLY = ["saveService", "deleteService", "pinService"];

function setup() {
  const ss = SpreadsheetApp.getActive();
  Object.keys(SHEETS).forEach(function (name) {
    const sh = ss.getSheetByName(name) || ss.insertSheet(name);
    if (sh.getLastRow() === 0) writeHeader_(sh, name);
  });
  seedUsers_();
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty("ACCESS_KEY")) {
    props.setProperty("ACCESS_KEY", Utilities.getUuid().slice(0, 8));
  }
  Logger.log("MÃ TRUY CẬP: " + props.getProperty("ACCESS_KEY"));
}

function seedUsers_() {
  const sh = sheet_("Users");
  if (sh.getLastRow() > 1) return;
  const values = DEFAULT_USERS.map(function (u) {
    return [u, u, DEFAULT_PASS, u === DEFAULT_OWNER ? "TRUE" : "FALSE", "TRUE"];
  });
  sh.getRange(2, 1, values.length, SHEETS.Users.length)
    .setNumberFormat("@")
    .setValues(values);
}

function writeHeader_(sh, name) {
  sh.getRange(1, 1, 1, SHEETS[name].length)
    .setValues([SHEETS[name]])
    .setFontWeight("bold");
  sh.setFrozenRows(1);
}

// Tạo sheet mới và thêm tiêu đề cột mới, không đụng dữ liệu cũ.
function upgrade() {
  setup();
  Object.keys(SHEETS).forEach(function (name) {
    writeHeader_(sheet_(name), name);
  });
  clearCache();
}

function clearCache() {
  cacheDel_("services", "invoices", "users");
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
  req.user = String(req.user || "")
    .trim()
    .toLowerCase();

  let lock = null;
  try {
    const me = auth_(req);
    if (OWNER_ONLY.indexOf(req.action) >= 0 && !me.isOwner)
      throw new Error("Chỉ chủ tiệm mới được thực hiện thao tác này");

    const isWrite = WRITES.indexOf(req.action) >= 0;
    if (isWrite || req.action === "listBookings") {
      lock = LockService.getScriptLock();
      lock.waitLock(20000);
    }

    let data;
    switch (req.action) {
      case "login":
        data = publicUser_(me);
        break;
      case "listStaff":
        data = users_().map(publicUser_);
        break;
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
      case "pinService":
        data = pinService_(req);
        cacheDel_("services");
        break;
      case "listBookings":
        data = listBookings_();
        break;
      case "saveBooking":
        data = saveBooking_(req);
        break;
      case "deleteBooking":
        data = deleteBooking_(req);
        break;
      case "createInvoice":
        data = createInvoice_(req);
        break;
      case "listInvoices":
        data =
          req.from && req.to
            ? rangeInvoices_(req.from, req.to)
            : listInvoices_();
        break;
      case "getInvoice":
        data = getInvoice_(req.id);
        break;
      default:
        throw new Error("Hành động không hợp lệ");
    }
    if (isWrite || req.action === "login") {
      log_(req, data);
      if (typeof notify_ === "function") notify_(req, data);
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

/* ---------- Tài khoản ---------- */
function isTrue_(v) {
  return String(v).trim().toUpperCase() === "TRUE";
}

function users_() {
  const cached = cacheGet_("users");
  if (cached) return cached;
  const list = rows_("Users")
    .map(function (u) {
      const username = String(u.username).trim().toLowerCase();
      return {
        username: username,
        fullName: String(u.fullName || "").trim() || username,
        password: String(u.password),
        isOwner: isTrue_(u.isOwner),
        // để trống cột active coi như đang làm
        active: String(u.active).trim().toUpperCase() !== "FALSE",
      };
    })
    .filter(function (u) {
      return u.username;
    });
  cachePut_("users", list, USERS_TTL);
  return list;
}

function publicUser_(u) {
  return {
    username: u.username,
    fullName: u.fullName,
    isOwner: u.isOwner,
    active: u.active,
  };
}

function auth_(req) {
  const pass = String(req.pass || "");
  const me = users_().filter(function (u) {
    return u.username === req.user;
  })[0];
  if (!me || !me.active || !pass || me.password !== pass)
    throw new Error("Sai tên đăng nhập hoặc mật khẩu");
  return me;
}

/* ---------- Nhật ký ---------- */
function log_(req, data) {
  try {
    let target =
      (data && (data.number || data.name || data.customer || data.fullName)) ||
      "";
    if (req.action === "deleteService" || req.action === "pinService") {
      target = sheet_("Services").getRange(serviceRow_(req.id), 2).getValue();
    }
    if (req.action === "deleteBooking") {
      const b = bookingSheet_();
      target = b
        .getRange(bookingRow_(b, req.id), 2, 1, 3)
        .getDisplayValues()[0]
        .join(" ");
    }
    const detail = Object.assign({}, req);
    delete detail.key;
    delete detail.user;
    delete detail.pass;
    delete detail.action;
    const time = Utilities.formatDate(
      new Date(),
      "Asia/Ho_Chi_Minh",
      "yyyy-MM-dd HH:mm:ss",
    );
    sheet_("Logs").appendRow([
      "'" + time,
      req.user,
      req.action,
      "'" + target,
      JSON.stringify(detail).slice(0, 2000),
    ]);
  } catch (e) {
    console.error(e);
  }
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
function cachePut_(k, val, ttl) {
  try {
    CacheService.getScriptCache().put(k, JSON.stringify(val), ttl || CACHE_TTL);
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
  if (!sh) throw new Error("Chưa có sheet " + name + " - hãy chạy upgrade()");
  return sh;
}

function toObj_(head, row) {
  const o = {};
  head.forEach(function (h, i) {
    o[h] = row[i];
  });
  return o;
}

function rows_(name) {
  const v = sheet_(name).getDataRange().getValues();
  v.shift();
  return v.map(function (r) {
    return toObj_(SHEETS[name], r);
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
  return sh
    .getRange(lo, 1, hi - lo + 1, SHEETS[name].length)
    .getValues()
    .filter(function (r) {
      return r[0] === id;
    })
    .map(function (r) {
      return toObj_(SHEETS[name], r);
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
        pinned: s.pinned === true || s.pinned === "TRUE",
      };
    });
  cachePut_("services", list);
  return list;
}

function serviceRow_(id) {
  const sh = sheet_("Services");
  const ids = sh
    .getRange(2, 1, Math.max(sh.getLastRow() - 1, 1), 1)
    .getValues();
  for (let i = 0; i < ids.length; i++) {
    if (ids[i][0] === id) return i + 2;
  }
  throw new Error("Không tìm thấy dịch vụ");
}

function setService_(id, column, value, user) {
  const sh = sheet_("Services");
  const row = serviceRow_(id);
  sh.getRange(row, SHEETS.Services.indexOf(column) + 1).setValue(value);
  sh.getRange(row, SHEETS.Services.indexOf("updatedBy") + 1).setValue(user);
}

function saveService_(req) {
  const name = String(req.name || "").trim();
  const price = Number(req.price);
  if (!name) throw new Error("Thiếu tên dịch vụ");
  if (!isFinite(price) || price < 0) throw new Error("Giá không hợp lệ");
  if (req.id) {
    setService_(req.id, "name", name, req.user);
    setService_(req.id, "price", price, req.user);
    setService_(req.id, "active", true, req.user);
    return { id: req.id, name: name, price: price, active: true };
  }
  const id = Utilities.getUuid();
  sheet_("Services").appendRow([
    id,
    name,
    price,
    true,
    "",
    "",
    false,
    req.user,
  ]);
  return {
    id: id,
    name: name,
    price: price,
    active: true,
    hint: "",
    group: "",
    pinned: false,
  };
}

function deleteService_(req) {
  setService_(req.id, "active", false, req.user);
  return true;
}

function pinService_(req) {
  setService_(req.id, "pinned", req.pinned === true, req.user);
  return true;
}

/* ---------- Lịch hẹn ---------- */
function bookingSheet_() {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName("Bookings");
  if (!sh) {
    sh = ss.insertSheet("Bookings");
    writeHeader_(sh, "Bookings");
  }
  return sh;
}

function bookingRow_(sh, id) {
  const ids = sh.getRange(1, 1, sh.getLastRow(), 1).getValues();
  for (let i = 1; i < ids.length; i++) {
    if (ids[i][0] === id) return i + 1;
  }
  throw new Error("Không tìm thấy lịch hẹn");
}

function listBookings_() {
  const v = bookingSheet_().getDataRange().getValues();
  v.shift();
  return v
    .map(function (r) {
      return toObj_(SHEETS.Bookings, r);
    })
    .filter(function (b) {
      return String(b.active).toUpperCase() === "TRUE";
    })
    .map(function (b) {
      return {
        id: b.id,
        date: String(b.date),
        time: String(b.time),
        customer: String(b.customer),
        phone: String(b.phone),
        note: String(b.note),
        serviceIds: String(b.serviceIds).split(","),
        serviceNames: String(b.serviceNames),
        deposit: String(b.deposit).toUpperCase() === "TRUE",
        createdBy: String(b.createdBy || ""),
        updatedBy: String(b.updatedBy || ""),
      };
    });
}

function saveBooking_(req) {
  const date = String(req.date || "");
  const time = String(req.time || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time))
    throw new Error("Ngày giờ không hợp lệ");
  const ids = req.serviceIds || [];
  const chosen = ["Nail", "Mi"].filter(function (k) {
    return ids.indexOf(k) >= 0;
  });
  if (!chosen.length) throw new Error("Chọn làm Nail hay Mi");
  const sh = bookingSheet_();
  const row = req.id ? bookingRow_(sh, req.id) : sh.getLastRow() + 1;
  const range = sh.getRange(row, 1, 1, SHEETS.Bookings.length);
  const b = {
    id: req.id || Utilities.getUuid(),
    date: date,
    time: time,
    customer: String(req.customer || "").trim(),
    phone: String(req.phone || "").trim(),
    note: String(req.note || "").trim(),
    serviceIds: chosen.join(","),
    serviceNames: chosen.join(" + "),
    active: true,
    deposit: req.deposit === true,
    createdBy: req.id
      ? range.getValues()[0][SHEETS.Bookings.indexOf("createdBy")]
      : req.user,
    updatedBy: req.user,
  };
  // Định dạng văn bản để Sheet không tự đổi ngày, giờ, số điện thoại.
  range.setNumberFormat("@").setValues([
    SHEETS.Bookings.map(function (h) {
      return b[h];
    }),
  ]);
  b.serviceIds = b.serviceIds.split(",");
  return b;
}

function deleteBooking_(req) {
  const sh = bookingSheet_();
  const row = bookingRow_(sh, req.id);
  sh.getRange(row, SHEETS.Bookings.indexOf("active") + 1).setValue(false);
  sh.getRange(row, SHEETS.Bookings.indexOf("updatedBy") + 1).setValue(req.user);
  return true;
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
  const catalog = {};
  listServices_().forEach(function (s) {
    catalog[s.id] = s;
  });
  const staffByName = {};
  users_().forEach(function (u) {
    if (u.active) staffByName[u.username] = u;
  });

  let subtotal = 0;
  const staffAmounts = {};
  const lines = items.map(function (it) {
    const s = catalog[it.serviceId];
    const qty = Math.floor(Number(it.qty));
    if (!s) throw new Error("Dịch vụ không tồn tại hoặc đã bị ẩn");
    if (!(qty > 0) || qty > 9999) throw new Error("Số lượng không hợp lệ");
    const staff = staffByName[String(it.staff || "")];
    if (!staff) throw new Error("Chọn nhân viên thực hiện cho " + s.name);
    let price = s.price;
    if (it.price !== undefined && it.price !== null && it.price !== "") {
      price = Math.round(Number(it.price));
      if (!isFinite(price) || price < 0 || price > 1000000000)
        throw new Error("Giá không hợp lệ");
    }
    const amount = price * qty;
    subtotal += amount;
    staffAmounts[staff.username] = (staffAmounts[staff.username] || 0) + amount;
    return {
      serviceId: s.id,
      name: s.name,
      price: price,
      qty: qty,
      amount: amount,
      staff: staff.username,
      staffName: staff.fullName,
    };
  });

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
    req.user,
    JSON.stringify(staffAmounts),
  ]);
  const isheet = sheet_("InvoiceItems");
  isheet
    .getRange(
      isheet.getLastRow() + 1,
      1,
      lines.length,
      SHEETS.InvoiceItems.length,
    )
    .setValues(
      lines.map(function (l) {
        return [id, l.serviceId, l.name, l.price, l.qty, l.amount, l.staff];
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
    createdBy: req.user,
    staffAmounts: staffAmounts,
    items: lines,
  };
  cacheDel_("invoices");
  cachePut_("inv_" + id, out);
  return out;
}

function parseJson_(s) {
  try {
    return s ? JSON.parse(s) : {};
  } catch (e) {
    return {};
  }
}

function normInvoice_(r) {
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
    discountType: r.discountType === "percent" ? "percent" : "amount",
    discountValue:
      r.discountValue === "" || r.discountValue === undefined
        ? disc
        : Number(r.discountValue),
    createdBy: String(r.createdBy || ""),
    staffAmounts: parseJson_(r.staffAmounts),
  };
}

function listInvoices_() {
  const cached = cacheGet_("invoices");
  if (cached) return cached;
  const sh = sheet_("Invoices");
  const last = sh.getLastRow();
  if (last < 2) return [];
  const n = Math.min(100, last - 1);
  const list = sh
    .getRange(last - n + 1, 1, n, SHEETS.Invoices.length)
    .getValues()
    .map(function (r) {
      return normInvoice_(toObj_(SHEETS.Invoices, r));
    })
    .reverse();
  cachePut_("invoices", list);
  return list;
}

// Tất cả hóa đơn trong khoảng ngày (yyyy-mm-dd, giờ Việt Nam), mới nhất trước.
function rangeInvoices_(from, to) {
  return rows_("Invoices")
    .map(normInvoice_)
    .filter(function (i) {
      const d = Utilities.formatDate(
        new Date(i.createdAt),
        "Asia/Ho_Chi_Minh",
        "yyyy-MM-dd",
      );
      return d >= from && d <= to;
    })
    .reverse();
}

function getInvoice_(id) {
  const cached = cacheGet_("inv_" + id);
  if (cached) return cached;
  const inv = findRows_("Invoices", id)[0];
  if (!inv) throw new Error("Không tìm thấy hóa đơn");
  const o = normInvoice_(inv);
  o.items = findRows_("InvoiceItems", id).map(function (r) {
    return {
      serviceId: r.serviceId,
      name: r.name,
      price: Number(r.price),
      qty: Number(r.qty),
      amount: Number(r.amount),
      staff: String(r.staff || ""),
    };
  });
  cachePut_("inv_" + id, o);
  return o;
}
