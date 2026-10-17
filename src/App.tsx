import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toBlob } from "html-to-image";
import {
  api,
  cache,
  getKey,
  isLocalMode,
  setKey,
  type DiscountType,
  type Invoice,
  type Service,
} from "./api";
import { MoneyInput, PercentInput, QtyInput } from "./inputs";

const money = (n: number) => new Intl.NumberFormat("vi-VN").format(n) + " ₫";
const dateStr = (iso: string) => new Date(iso).toLocaleString("vi-VN");
// Bỏ dấu để tìm "ve gel" ra "Vẽ gel", "mi" ra "Mi Classic"...
const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");
const matches = (s: Service, q: string) => {
  const words = fold(q.trim()).split(/\s+/).filter(Boolean);
  const hay = fold(`${s.name} ${s.group || ""} ${s.hint || ""}`);
  return words.every((w) => hay.includes(w));
};
type Tab = "new" | "invoices" | "services" | "settings";

// VietQR (miễn phí, không cần API key): Techcombank, BIN 970407
const BANK_BIN = "970407";
const qrUrl = (acc: string, name: string, amount: number, memo: string) =>
  `https://img.vietqr.io/image/${BANK_BIN}-${encodeURIComponent(acc)}-compact2.png` +
  `?amount=${Math.round(amount)}&addInfo=${encodeURIComponent(memo)}&accountName=${encodeURIComponent(name)}`;

export default function App() {
  const [tab, setTab] = useState<Tab>("new");
  const [services, setServices] = useState<Service[]>(
    () => cache.services() || [],
  );
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(() => !cache.services());

  const reload = useCallback(async () => {
    try {
      setServices(await api.listServices());
      setError("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    reload().then(() => {
      api.listInvoices().catch(() => {});
    });
  }, [reload]);

  return (
    <div className="app">
      <header className="no-print">
        <h1>Sohee Nails</h1>
        {isLocalMode && (
          <span className="badge">Chế độ thử (chưa nối Google)</span>
        )}
      </header>

      {error && (
        <div className="error no-print">
          {error} <button onClick={reload}>Thử lại</button>
        </div>
      )}

      <main>
        {tab === "new" && <NewInvoice services={services} loading={loading} />}
        {tab === "invoices" && <InvoiceList />}
        {tab === "services" && (
          <Services services={services} onChanged={reload} />
        )}
        {tab === "settings" && <Settings />}
      </main>

      <nav className="no-print">
        {(
          [
            ["new", "Tạo hóa đơn"],
            ["invoices", "Hóa đơn"],
            ["services", "Dịch vụ"],
            ["settings", "Cài đặt"],
          ] as [Tab, string][]
        ).map(([t, label]) => (
          <button
            key={t}
            className={tab === t ? "active" : ""}
            onClick={() => setTab(t)}>
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}

type Line = { serviceId: string; qty: number; price: number };

function NewInvoice({
  services,
  loading,
}: {
  services: Service[];
  loading: boolean;
}) {
  const [lines, setLines] = useState<Line[]>([]);
  const [q, setQ] = useState("");
  const [customer, setCustomer] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [dType, setDType] = useState<DiscountType>("amount");
  const [dAmount, setDAmount] = useState(0);
  const [dPercent, setDPercent] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState<Invoice | null>(null);

  const byId = useMemo(
    () => Object.fromEntries(services.map((s) => [s.id, s])),
    [services],
  );

  const subtotal = lines.reduce((sum, l) => sum + l.price * l.qty, 0);
  const disc =
    dType === "percent"
      ? Math.round((subtotal * Math.min(Number(dPercent) || 0, 100)) / 100)
      : Math.min(dAmount, subtotal);
  const total = subtotal - disc;

  // Chưa gõ gì: chỉ gợi ý 3 dịch vụ. Gõ tên/nhóm: hiện kết quả tìm được.
  const chosen = new Set(lines.map((l) => l.serviceId));
  const pool = services.filter((s) => !chosen.has(s.id));
  const results = q.trim()
    ? pool.filter((s) => matches(s, q)).slice(0, 20)
    : pool.slice(0, 3);

  const add = (s: Service) => {
    setLines((ls) => [...ls, { serviceId: s.id, qty: 1, price: s.price }]);
    setQ("");
  };
  const patch = (id: string, p: Partial<Line>) =>
    setLines((ls) => ls.map((l) => (l.serviceId === id ? { ...l, ...p } : l)));
  const remove = (id: string) =>
    setLines((ls) => ls.filter((l) => l.serviceId !== id));

  async function submit() {
    if (!lines.length) return setErr("Hãy chọn ít nhất một dịch vụ");
    setBusy(true);
    setErr("");
    try {
      const inv = await api.createInvoice({
        customer,
        phone,
        note,
        discountType: dType,
        discountValue: dType === "percent" ? Number(dPercent) || 0 : dAmount,
        items: lines.map((l) => ({
          serviceId: l.serviceId,
          qty: l.qty || 1,
          price: l.price,
        })),
      });
      setDone(inv);
      setLines([]);
      setQ("");
      setCustomer("");
      setPhone("");
      setNote("");
      setDType("amount");
      setDAmount(0);
      setDPercent("");
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (done)
    return (
      <InvoiceView
        invoice={done}
        onClose={() => setDone(null)}
        closeLabel="Tạo hóa đơn mới"
      />
    );

  return (
    <section>
      <h2>Dịch vụ đã chọn</h2>
      {!lines.length && (
        <p className="muted">
          Chưa chọn dịch vụ nào. Chọn hoặc tìm ở bên dưới.
        </p>
      )}
      {lines.length > 0 && (
        <ul className="list">
          {lines.map((l) => {
            const s = byId[l.serviceId];
            return (
              <li key={l.serviceId} className="line">
                <div className="line-head">
                  <strong>{s?.name || "Dịch vụ"}</strong>
                  <button
                    className="x"
                    onClick={() => remove(l.serviceId)}
                    aria-label="Bỏ dịch vụ">
                    ✕
                  </button>
                </div>
                <div className="line-body">
                  <div className="field">
                    <label>Đơn giá (₫)</label>
                    <MoneyInput
                      value={l.price}
                      onChange={(n) => patch(l.serviceId, { price: n })}
                    />
                  </div>
                  <div className="field">
                    <label>Số lượng</label>
                    <div className="stepper">
                      <button
                        onClick={() =>
                          patch(l.serviceId, { qty: Math.max(1, l.qty - 1) })
                        }
                        aria-label="Giảm">
                        −
                      </button>
                      <QtyInput
                        value={l.qty}
                        onChange={(n) => patch(l.serviceId, { qty: n })}
                      />
                      <button
                        onClick={() =>
                          patch(l.serviceId, { qty: Math.min(9999, l.qty + 1) })
                        }
                        aria-label="Tăng">
                        +
                      </button>
                    </div>
                  </div>
                </div>
                <div className="line-foot">
                  <span className="muted">
                    {s && l.price !== s.price ? (
                      <button
                        className="link"
                        onClick={() => patch(l.serviceId, { price: s.price })}>
                        Về giá gốc ({money(s.price)})
                      </button>
                    ) : (
                      s?.hint && `Khoảng giá: ${s.hint}`
                    )}
                  </span>
                  <strong>{money(l.price * l.qty)}</strong>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <h2>Thêm dịch vụ</h2>
      <input
        type="search"
        placeholder={`Tìm trong ${services.length} dịch vụ (vd: vẽ gel, mi, sơn...)`}
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      {loading && <p className="muted">Đang tải...</p>}
      {!loading && !services.length && (
        <p className="muted">Chưa có dịch vụ. Vào tab “Dịch vụ” để thêm.</p>
      )}
      {!loading && services.length > 0 && !results.length && (
        <p className="muted">Không tìm thấy dịch vụ phù hợp.</p>
      )}
      {results.length > 0 && (
        <ul className="list results">
          {results.map((s) => (
            <li key={s.id} className="click" onClick={() => add(s)}>
              <div>
                <strong>{s.name}</strong>
                <div className="muted">
                  {money(s.price)}
                  {s.hint && ` (${s.hint})`}
                  {s.group && ` · ${s.group}`}
                </div>
              </div>
              <span className="add">+ Thêm</span>
            </li>
          ))}
        </ul>
      )}
      {!q.trim() && pool.length > 3 && (
        <p className="muted">
          Còn {pool.length - 3} dịch vụ khác, gõ vào ô tìm kiếm để xem.
        </p>
      )}

      <h2>Khách hàng</h2>
      <div className="form">
        <input
          placeholder="Tên khách hàng"
          value={customer}
          onChange={(e) => setCustomer(e.target.value)}
        />
        <input
          placeholder="Số điện thoại"
          inputMode="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
        />
        <input
          placeholder="Ghi chú"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>

      <h2>Giảm giá</h2>
      <div className="discount">
        <div className="seg" role="tablist">
          <button
            className={dType === "amount" ? "on" : ""}
            onClick={() => setDType("amount")}>
            Giảm tiền (₫)
          </button>
          <button
            className={dType === "percent" ? "on" : ""}
            onClick={() => setDType("percent")}>
            Giảm theo %
          </button>
        </div>
        {dType === "amount" ? (
          <MoneyInput
            value={dAmount}
            onChange={setDAmount}
            placeholder="Số tiền giảm (₫)"
          />
        ) : (
          <PercentInput value={dPercent} onChange={setDPercent} />
        )}
      </div>

      <div className="totals">
        <div>
          <span>Tạm tính</span>
          <span>{money(subtotal)}</span>
        </div>
        {disc > 0 && (
          <div>
            <span>Giảm giá{dType === "percent" ? ` (${dPercent}%)` : ""}</span>
            <span>− {money(disc)}</span>
          </div>
        )}
        <div className="grand">
          <span>Tổng cộng</span>
          <span>{money(total)}</span>
        </div>
      </div>
      {err && <p className="error">{err}</p>}
      <button
        className="primary"
        disabled={busy || !lines.length}
        onClick={submit}>
        {busy ? "Đang lưu..." : "Xuất hóa đơn"}
      </button>
    </section>
  );
}

// Tải QR về dạng data URL để chụp ảnh không bị lỗi cross-origin.
async function fetchAsDataUrl(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error("qr");
  const blob = await res.blob();
  return await new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(new Error("qr"));
    r.readAsDataURL(blob);
  });
}

function InvoiceView({
  invoice,
  onClose,
  closeLabel,
}: {
  invoice: Invoice;
  onClose: () => void;
  closeLabel: string;
}) {
  const shop = localStorage.getItem("shopName") || "Sohee Nails";
  const info = localStorage.getItem("shopInfo") || "";
  const bankAcc = (localStorage.getItem("bankAcc") || "").replace(/\s/g, "");
  const bankName = localStorage.getItem("bankName") || "";
  const memo = "HD" + invoice.number.replace(/\D/g, "");
  const pct =
    invoice.discountType === "percent" ? ` (${invoice.discountValue}%)` : "";
  const showQr = !!bankAcc && invoice.total > 0;
  const qrSrc = showQr ? qrUrl(bankAcc, bankName, invoice.total, memo) : "";

  const ref = useRef<HTMLDivElement>(null);
  const [qrData, setQrData] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    if (!qrSrc) return;
    let alive = true;
    fetchAsDataUrl(qrSrc)
      .then((d) => alive && setQrData(d))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [qrSrc]);

  async function makeImage(): Promise<Blob> {
    let withQr = showQr;
    if (showQr && !qrData) {
      try {
        setQrData(await fetchAsDataUrl(qrSrc));
        await new Promise((r) => setTimeout(r, 50)); // chờ React vẽ lại ảnh QR
      } catch {
        withQr = false;
        setMsg(
          "Không tải được mã QR nên ảnh không có QR. Kiểm tra mạng rồi thử lại nếu cần.",
        );
      }
    }
    const blob = await toBlob(ref.current!, {
      pixelRatio: 2,
      backgroundColor: "#ffffff",
      filter: (n) =>
        withQr || !(n instanceof HTMLElement && n.classList.contains("inv-qr")),
    });
    if (!blob) throw new Error("Không tạo được ảnh");
    return blob;
  }

  function download(blob: Blob) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `hoa-don-${invoice.number}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  async function run(mode: "share" | "download") {
    setBusy(true);
    setMsg("");
    try {
      const blob = await makeImage();
      if (mode === "share") {
        const file = new File([blob], `hoa-don-${invoice.number}.png`, {
          type: "image/png",
        });
        if (navigator.canShare?.({ files: [file] })) {
          try {
            await navigator.share({
              files: [file],
              title: `Hóa đơn ${invoice.number}`,
            });
            return;
          } catch (e) {
            if ((e as DOMException).name === "AbortError") return;
          }
        }
        setMsg(
          "Máy này không mở được bảng chia sẻ nên ảnh đã được tải về. Gửi ảnh từ thư viện qua Zalo/FB nhé.",
        );
      }
      download(blob);
    } catch (e) {
      setMsg((e as Error).message || "Có lỗi khi tạo ảnh");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <div className="invoice" ref={ref}>
        <h2 className="center">{shop}</h2>
        {info && <p className="center muted pre">{info}</p>}
        <h3 className="center">HÓA ĐƠN {invoice.number}</h3>
        <div className="inv-meta muted">
          <span>{dateStr(invoice.createdAt)}</span>
          {(invoice.customer || invoice.phone) && (
            <span>
              {[invoice.customer, invoice.phone].filter(Boolean).join(" · ")}
            </span>
          )}
        </div>
        <table>
          <thead>
            <tr>
              <th>Dịch vụ</th>
              <th className="r">SL</th>
              <th className="r">Đơn giá</th>
              <th className="r">Thành tiền</th>
            </tr>
          </thead>
          <tbody>
            {(invoice.items || []).map((it, i) => (
              <tr key={i}>
                <td>{it.name}</td>
                <td className="r">{it.qty}</td>
                <td className="r">{money(it.price)}</td>
                <td className="r">{money(it.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="totals">
          <div>
            <span>Tạm tính</span>
            <span>{money(invoice.subtotal)}</span>
          </div>
          {invoice.discount > 0 && (
            <div>
              <span>Giảm giá{pct}</span>
              <span>− {money(invoice.discount)}</span>
            </div>
          )}
          <div className="grand">
            <span>Tổng cộng</span>
            <span>{money(invoice.total)}</span>
          </div>
        </div>
        {showQr && (
          <div className="inv-qr">
            <img src={qrData || qrSrc} alt="Mã QR chuyển khoản" />
            <p className="muted">
              Techcombank
              <br />
              {bankAcc}
              {bankName && (
                <>
                  <br />
                  {bankName}
                </>
              )}
              <br />
              Nội dung: {memo}
            </p>
          </div>
        )}
        {invoice.note && (
          <p className="muted inv-note">Ghi chú: {invoice.note}</p>
        )}
        <p className="center muted inv-thanks">Cảm ơn quý khách!</p>
      </div>
      {msg && <p className="error no-print">{msg}</p>}
      <div className="actions no-print">
        <button
          className="primary"
          disabled={busy}
          onClick={() => run("share")}>
          {busy ? "Đang tạo ảnh..." : "Gửi ảnh (Zalo, FB...)"}
        </button>
      </div>
      <div className="actions no-print">
        <button disabled={busy} onClick={() => run("download")}>
          Tải ảnh về
        </button>
        <button onClick={() => window.print()}>In</button>
        <button onClick={onClose}>{closeLabel}</button>
      </div>
    </section>
  );
}

function InvoiceList() {
  const [list, setList] = useState<Invoice[]>(() => cache.invoices() || []);
  const [open, setOpen] = useState<Invoice | null>(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(() => !cache.invoices());

  useEffect(() => {
    api
      .listInvoices()
      .then(setList)
      .catch((e) => setErr(e.message))
      .finally(() => setLoading(false));
  }, []);

  async function view(id: string) {
    try {
      setOpen(await api.getInvoice(id));
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  if (open)
    return (
      <InvoiceView
        invoice={open}
        onClose={() => setOpen(null)}
        closeLabel="Quay lại danh sách"
      />
    );
  return (
    <section>
      <h2>Hóa đơn gần đây</h2>
      {err && <p className="error">{err}</p>}
      {loading && <p className="muted">Đang tải...</p>}
      {!loading && !list.length && <p className="muted">Chưa có hóa đơn.</p>}
      <ul className="list">
        {list.map((i) => (
          <li key={i.id} onClick={() => view(i.id)} className="click">
            <div>
              <strong>{i.number}</strong> {i.customer && `· ${i.customer}`}
              <div className="muted">{dateStr(i.createdAt)}</div>
            </div>
            <strong>{money(i.total)}</strong>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Services({
  services,
  onChanged,
}: {
  services: Service[];
  onChanged: () => void;
}) {
  const [editId, setEditId] = useState<string | undefined>();
  const [name, setName] = useState("");
  const [price, setPrice] = useState(0);
  const [q, setQ] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setEditId(undefined);
    setName("");
    setPrice(0);
  };
  const shown = q.trim() ? services.filter((s) => matches(s, q)) : services;

  async function submit() {
    if (!name.trim()) return setErr("Nhập tên dịch vụ");
    setBusy(true);
    setErr("");
    try {
      await api.saveService({ id: editId, name: name.trim(), price });
      reset();
      onChanged();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(s: Service) {
    if (!confirm(`Ẩn dịch vụ “${s.name}”? Hóa đơn cũ vẫn giữ nguyên.`)) return;
    try {
      await api.deleteService(s.id);
      onChanged();
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  return (
    <section>
      <h2>{editId ? "Sửa dịch vụ" : "Thêm dịch vụ"}</h2>
      <div className="form">
        <input
          placeholder="Tên dịch vụ"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <MoneyInput
          value={price}
          onChange={setPrice}
          placeholder="Giá cơ bản (₫)"
        />
        {err && <p className="error">{err}</p>}
        <div className="actions">
          <button className="primary" disabled={busy} onClick={submit}>
            {editId ? "Lưu" : "Thêm"}
          </button>
          {editId && <button onClick={reset}>Hủy</button>}
        </div>
      </div>
      <h2>Danh sách dịch vụ ({services.length})</h2>
      <input
        type="search"
        placeholder="Tìm dịch vụ..."
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <ul className="list" style={{ marginTop: 8 }}>
        {shown.map((s) => (
          <li key={s.id}>
            <div>
              <strong>{s.name}</strong>
              <div className="muted">
                {money(s.price)}
                {s.hint && ` (${s.hint})`}
                {s.group && ` · ${s.group}`}
              </div>
            </div>
            <div className="actions">
              <button
                onClick={() => {
                  setEditId(s.id);
                  setName(s.name);
                  setPrice(s.price);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}>
                Sửa
              </button>
              <button onClick={() => remove(s)}>Ẩn</button>
            </div>
          </li>
        ))}
        {!shown.length && <li className="muted">Không tìm thấy dịch vụ.</li>}
      </ul>
    </section>
  );
}

function Settings() {
  const [key, setK] = useState(getKey());
  const [shop, setShop] = useState(localStorage.getItem("shopName") || "");
  const [info, setInfo] = useState(localStorage.getItem("shopInfo") || "");
  const [bankAcc, setBankAcc] = useState(localStorage.getItem("bankAcc") || "");
  const [bankName, setBankName] = useState(
    localStorage.getItem("bankName") || "",
  );
  const [saved, setSaved] = useState(false);

  function save() {
    localStorage.setItem("bankAcc", bankAcc.replace(/\s/g, ""));
    localStorage.setItem("bankName", bankName.trim().toUpperCase());
    setKey(key.trim());
    localStorage.setItem("shopName", shop);
    localStorage.setItem("shopInfo", info);
    setSaved(true);
    setTimeout(() => location.reload(), 600);
  }

  return (
    <section>
      <h2>Cài đặt</h2>
      <div className="form">
        <label>Tên cửa hàng (hiện trên hóa đơn)</label>
        <input value={shop} onChange={(e) => setShop(e.target.value)} />
        <label>Địa chỉ / SĐT / STK (hiện trên hóa đơn)</label>
        <textarea
          rows={3}
          value={info}
          onChange={(e) => setInfo(e.target.value)}
        />
        <label>Số tài khoản Techcombank (để tạo QR thanh toán)</label>
        <input
          inputMode="numeric"
          value={bankAcc}
          onChange={(e) => setBankAcc(e.target.value)}
        />
        <label>Tên chủ tài khoản (không dấu, viết hoa)</label>
        <input value={bankName} onChange={(e) => setBankName(e.target.value)} />
        {!isLocalMode && (
          <>
            <label>Mã truy cập (lấy từ Apps Script)</label>
            <input
              type="password"
              value={key}
              onChange={(e) => setK(e.target.value)}
            />
          </>
        )}
        <button className="primary" onClick={save}>
          {saved ? "Đã lưu ✓" : "Lưu cài đặt"}
        </button>
      </div>
    </section>
  );
}
