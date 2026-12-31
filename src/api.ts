export type Service = {
  id: string;
  name: string;
  price: number;
  active: boolean;
  hint?: string;
  group?: string;
  pinned?: boolean;
};
export type User = {
  username: string;
  fullName: string;
  isOwner: boolean;
  active: boolean;
};
export type Booking = {
  id: string;
  date: string; // yyyy-mm-dd
  time: string; // HH:mm
  customer: string;
  phone: string;
  note: string;
  serviceIds: string[];
  serviceNames: string;
  deposit: boolean; // đã đặt cọc hay chưa
  createdBy?: string;
  updatedBy?: string;
};
type BookingInput = Omit<Booking, "id" | "serviceNames"> & { id?: string };
export type InvoiceItem = {
  serviceId: string;
  name: string;
  price: number;
  qty: number;
  amount: number;
  staff?: string; // tên đăng nhập người thực hiện
};
export type DiscountType = "amount" | "percent";
export type Invoice = {
  id: string;
  number: string;
  customer: string;
  phone: string;
  note: string;
  subtotal: number;
  discount: number;
  total: number;
  createdAt: string;
  discountType?: DiscountType;
  discountValue?: number;
  items?: InvoiceItem[];
  createdBy?: string;
  // Tiền dịch vụ (trước giảm giá) của từng nhân viên
  staffAmounts?: Record<string, number>;
};
export type NewInvoice = {
  customer: string;
  phone: string;
  note: string;
  discountType: DiscountType;
  discountValue: number;
  items: { serviceId: string; qty: number; price: number; staff: string }[];
};

const API = (import.meta.env.VITE_API_URL as string | undefined) || "";
export const isLocalMode = !API;

export const getKey = () => localStorage.getItem("accessKey") || "";
export const setKey = (k: string) => localStorage.setItem("accessKey", k);

export const getUser = () => localStorage.getItem("userName") || "";
const getPass = () => localStorage.getItem("userPass") || "";

export const getMe = (): User | null => {
  if (!getUser() || !getPass()) return null;
  return load<User | null>("userInfo", null);
};

export function logout() {
  localStorage.removeItem("userName");
  localStorage.removeItem("userPass");
  localStorage.removeItem("userInfo");
}

export const AUTH_ERROR = "Sai tên đăng nhập hoặc mật khẩu";

async function remote<T>(action: string, data: object = {}): Promise<T> {
  // text/plain để tránh preflight CORS với Apps Script
  const res = await fetch(API, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({
      action,
      key: getKey(),
      user: getUser(),
      pass: getPass(),
      ...data,
    }),
  });
  const j = await res.json();
  if (!j.ok) throw new Error(j.error || "Có lỗi xảy ra");
  return j.data as T;
}

/* ---------- Chế độ thử trên máy (không cần Google) ---------- */
const load = <T>(k: string, def: T): T => {
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : def;
  } catch {
    return def;
  }
};
const save = (k: string, v: unknown) =>
  localStorage.setItem(k, JSON.stringify(v));
const uid = () => crypto.randomUUID();

const LOCAL_USERS: User[] = [
  "khatu",
  "khamy",
  "giathu",
  "phuong",
  "nhanvien1",
  "nhanvien2",
  "nhanvien3",
  "nhanvien4",
  "nhanvien5",
].map((u) => ({
  username: u,
  fullName: u,
  isOwner: u === "khatu",
  active: true,
}));

const local = {
  login: async (): Promise<User> => {
    const u = LOCAL_USERS.find((x) => x.username === getUser());
    if (!u || getPass() !== "123456") throw new Error(AUTH_ERROR);
    return u;
  },
  listStaff: async (): Promise<User[]> => LOCAL_USERS,
  listServices: async (): Promise<Service[]> =>
    load<Service[]>("l_services", [
      { id: uid(), name: "Dịch vụ mẫu A", price: 100000, active: true },
      { id: uid(), name: "Dịch vụ mẫu B", price: 250000, active: true },
    ]).filter((s) => s.active),
  saveService: async (p: {
    id?: string;
    name: string;
    price: number;
  }): Promise<Service> => {
    const all = load<Service[]>("l_services", await local.listServices());
    if (p.id) {
      const s = all.find((x) => x.id === p.id);
      if (!s) throw new Error("Không tìm thấy dịch vụ");
      s.name = p.name;
      s.price = p.price;
      save("l_services", all);
      return s;
    }
    const s = { id: uid(), name: p.name, price: p.price, active: true };
    all.push(s);
    save("l_services", all);
    return s;
  },
  deleteService: async (p: { id: string }) => {
    const all = load<Service[]>("l_services", []);
    const s = all.find((x) => x.id === p.id);
    if (s) s.active = false;
    save("l_services", all);
    return true;
  },
  pinService: async (p: { id: string; pinned: boolean }) => {
    const all = load<Service[]>("l_services", await local.listServices());
    const s = all.find((x) => x.id === p.id);
    if (!s) throw new Error("Không tìm thấy dịch vụ");
    s.pinned = p.pinned;
    save("l_services", all);
    return true;
  },
  listBookings: async (): Promise<Booking[]> =>
    load<Booking[]>("l_bookings", []),
  saveBooking: async (p: BookingInput): Promise<Booking> => {
    const b: Booking = {
      ...p,
      id: p.id || uid(),
      createdBy: p.id ? p.createdBy : getUser(),
      updatedBy: getUser(),
      serviceNames: p.serviceIds.join(" + "),
    };
    const rest = load<Booking[]>("l_bookings", []).filter((x) => x.id !== b.id);
    save("l_bookings", [...rest, b]);
    return b;
  },
  deleteBooking: async (p: { id: string }) => {
    const all = load<Booking[]>("l_bookings", []);
    save(
      "l_bookings",
      all.filter((x) => x.id !== p.id),
    );
    return true;
  },
  createInvoice: async (p: NewInvoice): Promise<Invoice> => {
    const cat = await local.listServices();
    let subtotal = 0;
    const staffAmounts: Record<string, number> = {};
    const items: InvoiceItem[] = p.items.map((it) => {
      const s = cat.find((c) => c.id === it.serviceId);
      if (!s) throw new Error("Dịch vụ không tồn tại");
      const price =
        Number.isFinite(it.price) && it.price >= 0
          ? Math.round(it.price)
          : s.price;
      const amount = price * it.qty;
      subtotal += amount;
      staffAmounts[it.staff] = (staffAmounts[it.staff] || 0) + amount;
      return {
        serviceId: s.id,
        name: s.name,
        price,
        qty: it.qty,
        amount,
        staff: it.staff,
      };
    });
    const type: DiscountType =
      p.discountType === "percent" ? "percent" : "amount";
    let value = Math.max(p.discountValue || 0, 0);
    let discount: number;
    if (type === "percent") {
      value = Math.min(value, 100);
      discount = Math.round((subtotal * value) / 100);
    } else {
      value = Math.min(Math.round(value), subtotal);
      discount = value;
    }
    const all = load<Invoice[]>("l_invoices", []);
    const d = new Date();
    const prefix = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}`;
    const n = all.filter((i) => i.number.startsWith(prefix)).length + 1;
    const inv: Invoice = {
      id: uid(),
      createdBy: getUser(),
      number: `${prefix}-${String(n).padStart(4, "0")}`,
      customer: p.customer,
      phone: p.phone,
      note: p.note,
      subtotal,
      discount,
      total: subtotal - discount,
      createdAt: d.toISOString(),
      discountType: type,
      discountValue: value,
      items,
      staffAmounts,
    };
    all.push(inv);
    save("l_invoices", all);
    return inv;
  },
  listInvoices: async (): Promise<Invoice[]> =>
    load<Invoice[]>("l_invoices", []).slice().reverse(),
  getInvoice: async (p: { id: string }): Promise<Invoice> => {
    const i = load<Invoice[]>("l_invoices", []).find((x) => x.id === p.id);
    if (!i) throw new Error("Không tìm thấy hóa đơn");
    return i;
  },
};

function call<T>(action: keyof typeof local, data: object = {}): Promise<T> {
  if (isLocalMode) return (local[action] as (d: object) => Promise<T>)(data);
  return remote<T>(action, data);
}

/* ---------- Cache trên máy: mở app/tab là hiện ngay, cập nhật ở nền ---------- */
export const cache = {
  staff: () => load<User[] | null>("c_staff", null),
  bookings: () => load<Booking[] | null>("c_bookings", null),
  services: () => load<Service[] | null>("c_services", null),
  invoices: () => load<Invoice[] | null>("c_invoices", null),
  invoice: (id: string) => load<Invoice | null>("c_inv_" + id, null),
};

export const api = {
  // Đăng nhập bằng tài khoản mới nhập
  signIn: async (username: string, password: string) => {
    localStorage.setItem("userName", username);
    localStorage.setItem("userPass", password);
    try {
      const me = await call<User>("login");
      save("userInfo", me);
      return me;
    } catch (e) {
      logout();
      throw e;
    }
  },
  // Kiểm tra lại tài khoản đã lưu (đổi mật khẩu, đổi quyền...)
  refreshMe: async () => {
    const me = await call<User>("login");
    save("userInfo", me);
    return me;
  },
  listStaff: async () => {
    const r = await call<User[]>("listStaff");
    save("c_staff", r);
    return r;
  },
  listBookings: async () => {
    const r = await call<Booking[]>("listBookings");
    save("c_bookings", r);
    return r;
  },
  saveBooking: (p: BookingInput) => call<Booking>("saveBooking", p),
  deleteBooking: (id: string) => call<boolean>("deleteBooking", { id }),
  listServices: async () => {
    const r = await call<Service[]>("listServices");
    save("c_services", r);
    return r;
  },
  saveService: (p: { id?: string; name: string; price: number }) =>
    call<Service>("saveService", p),
  deleteService: (id: string) => call<boolean>("deleteService", { id }),
  pinService: (id: string, pinned: boolean) =>
    call<boolean>("pinService", { id, pinned }),
  createInvoice: async (p: NewInvoice) => {
    const r = await call<Invoice>("createInvoice", p);
    try {
      save("c_inv_" + r.id, r);
      save("c_invoices", [r, ...(cache.invoices() || [])].slice(0, 100));
    } catch {
      /* hết chỗ lưu thì bỏ qua */
    }
    return r;
  },
  listInvoices: async () => {
    const r = await call<Invoice[]>("listInvoices");
    save("c_invoices", r);
    return r;
  },
  searchInvoices: (from: string, to: string) =>
    call<Invoice[]>("listInvoices", { from, to }),
  getInvoice: async (id: string) => {
    const c = cache.invoice(id);
    if (c && c.items) return c;
    const r = await call<Invoice>("getInvoice", { id });
    try {
      save("c_inv_" + id, r);
    } catch {
      /* ignore */
    }
    return r;
  },
};
