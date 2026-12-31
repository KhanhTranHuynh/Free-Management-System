import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toBlob } from "html-to-image";
import {
  api,
  cache,
  getMe,
  isLocalMode,
  type DiscountType,
  type Invoice,
  type Service,
} from "./api";
import { BANK_ACC, BANK_NAME, SHOP_INFO, SHOP_NAME } from "./config";
import { MoneyInput, PercentInput, QtyInput } from "./inputs";
import ServicePicker, { matches } from "./ServicePicker";
import BookingTab from "./Booking";
import InvoiceHistory from "./InvoiceHistory";
import { useStaff } from "./staff";

const money = (n: number) => new Intl.NumberFormat("vi-VN").format(n) + " ₫";
const dateStr = (iso: string) => new Date(iso).toLocaleString("vi-VN");
type Tab = "new" | "booking" | "invoices" | "services";

// VietQR (miễn phí, không cần API key): Sacombank, BIN 970403
const BANK_BIN = "970403";
const qrUrl = (acc: string, name: string, amount: number, memo: string) =>
  `https://img.vietqr.io/image/${BANK_BIN}-${encodeURIComponent(acc)}-compact2.png` +
  `?amount=${Math.round(amount)}&addInfo=${encodeURIComponent(memo)}&accountName=${encodeURIComponent(name)}`;

const boxStyle = {
  marginTop: 12,
  background: "#fff",
  border: "1px solid var(--line)",
  borderRadius: 12,
  padding: "0 12px",
};
const summaryStyle = { padding: "14px 0", fontWeight: 600, cursor: "pointer" };
const selectStyle = { width: "100%", padding: 12, fontSize: 16 };

export default function App() {
  const [tab, setTab] = useState<Tab>("new");
  // Chỉ chủ tiệm thấy tab Dịch vụ.
  const isOwner = !!getMe()?.isOwner;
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
    reload();
  }, [reload]);

  return (
    <div className="app">
      <header className="no-print">
        <h1>{SHOP_NAME}</h1>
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
        {tab === "booking" && <BookingTab services={services} />}
        {tab === "invoices" && <InvoiceHistory View={InvoiceView} />}
        {tab === "services" && isOwner && (
          <Services services={services} onChanged={reload} />
        )}
      </main>

      <nav className="no-print">
        {(
          [
            ["new", "Tạo hóa đơn"],
            ["booking", "Lịch hẹn"],
            ["invoices", "Hóa đơn"],
            ["services", "Dịch vụ"],
          ] as [Tab, string][]
        )
          .filter(([t]) => t !== "services" || isOwner)
          .map(([t, label]) => (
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

// staff để trống: theo nhân viên chính của hóa đơn
type Line = { serviceId: string; qty: number; price: number; staff: string };

function NewInvoice({
  services,
  loading,
}: {
  services: Service[];
  loading: boolean;
}) {
  // Nhân viên tự lập thì mặc định là chính mình, chủ tiệm thì phải chọn.
  const me = getMe();
  const defaultStaff = me && !me.isOwner ? me.username : "";

  const { staff, nameOf } = useStaff();
  const working = staff.filter((s) => s.active);
  const [mainStaff, setMainStaff] = useState(defaultStaff);
  const [lines, setLines] = useState<Line[]>([]);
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

  const qtyById = Object.fromEntries(lines.map((l) => [l.serviceId, l.qty]));

  // Chạm dịch vụ: chưa có thì chọn, có rồi thì bỏ chọn.
  const pick = (s: Service) => {
    setErr("");
    setLines((ls) =>
      ls.some((l) => l.serviceId === s.id)
        ? ls.filter((l) => l.serviceId !== s.id)
        : [...ls, { serviceId: s.id, qty: 1, price: s.price, staff: "" }],
    );
  };
  const patch = (id: string, p: Partial<Line>) =>
    setLines((ls) => ls.map((l) => (l.serviceId === id ? { ...l, ...p } : l)));
  const remove = (id: string) =>
    setLines((ls) => ls.filter((l) => l.serviceId !== id));

  async function submit() {
    if (!lines.length) return setErr("Hãy chọn ít nhất một dịch vụ");
    if (lines.some((l) => !(l.staff || mainStaff)))
      return setErr("Hãy chọn nhân viên thực hiện");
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
          staff: l.staff || mainStaff,
        })),
      });
      setDone(inv);
      setLines([]);
      setMainStaff(defaultStaff);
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
      <ServicePicker
        services={services}
        qtyById={qtyById}
        loading={loading}
        money={money}
        onPick={pick}
      />

      <h2>Nhân viên thực hiện</h2>
      <select
        aria-label="Nhân viên thực hiện"
        value={mainStaff}
        onChange={(e) => {
          setErr("");
          setMainStaff(e.target.value);
        }}
        style={selectStyle}>
        <option value="">-- Chọn nhân viên --</option>
        {working.map((s) => (
          <option key={s.username} value={s.username}>
            {s.fullName}
          </option>
        ))}
      </select>

      <h2>Đã chọn ({lines.length})</h2>
      {!lines.length && (
        <p className="muted">Chạm để chọn, chạm lần nữa để bỏ.</p>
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
                <select
                  aria-label={`Người làm ${s?.name || "dịch vụ"}`}
                  value={l.staff}
                  onChange={(e) => {
                    setErr("");
                    patch(l.serviceId, { staff: e.target.value });
                  }}
                  style={{ ...selectStyle, margin: "8px 0" }}>
                  <option value="">
                    {mainStaff
                      ? `Người làm: ${nameOf(mainStaff)}`
                      : "Người làm: chưa chọn"}
                  </option>
                  {working.map((u) => (
                    <option key={u.username} value={u.username}>
                      Người làm: {u.fullName}
                    </option>
                  ))}
                </select>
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

      <details style={boxStyle}>
        <summary style={summaryStyle}>
          Khách hàng, ghi chú
          {(customer || phone) && `: ${customer || phone}`}
        </summary>
        <div className="form" style={{ paddingBottom: 12 }}>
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
      </details>

      <details style={boxStyle}>
        <summary style={summaryStyle}>
          Giảm giá{disc > 0 && `: ${money(disc)}`}
        </summary>
        <div className="discount" style={{ paddingBottom: 12 }}>
          <div className="seg">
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
      </details>

      <div className="totals">
        {disc > 0 && (
          <>
            <div>
              <span>Tạm tính</span>
              <span>{money(subtotal)}</span>
            </div>
            <div>
              <span>Giảm giá</span>
              <span>− {money(disc)}</span>
            </div>
          </>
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
        {busy ? "Đang lưu..." : `Xuất hóa đơn · ${money(total)}`}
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
  const memo = "HD" + invoice.number.replace(/\D/g, "");
  const pct =
    invoice.discountType === "percent" ? ` (${invoice.discountValue}%)` : "";
  const showQr = !!BANK_ACC && invoice.total > 0;
  const qrSrc = showQr ? qrUrl(BANK_ACC, BANK_NAME, invoice.total, memo) : "";

  const { nameOf } = useStaff();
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

  // Chỉ hiện trên app, không nằm trong ảnh gửi khách hay bản in.
  const performers = Object.keys(invoice.staffAmounts || {})
    .map(nameOf)
    .join(", ");

  return (
    <section>
      <div className="invoice" ref={ref}>
        <h2 className="center">{SHOP_NAME}</h2>
        {SHOP_INFO && <p className="center muted pre">{SHOP_INFO}</p>}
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
              Sacombank
              <br />
              {BANK_ACC}
              {BANK_NAME && (
                <>
                  <br />
                  {BANK_NAME}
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
      {performers && (
        <p className="muted center no-print">Thực hiện: {performers}</p>
      )}
      {invoice.createdBy && (
        <p className="muted center no-print">
          Người lập: {nameOf(invoice.createdBy)}
        </p>
      )}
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

function Services({
  services,
  onChanged,
}: {
  services: Service[];
  onChanged: () => Promise<void>;
}) {
  // null: đang ẩn form, "": thêm mới, còn lại: id đang sửa
  const [editId, setEditId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [price, setPrice] = useState(0);
  const [q, setQ] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [pinId, setPinId] = useState("");

  async function togglePin(s: Service) {
    setPinId(s.id);
    setErr("");
    try {
      await api.pinService(s.id, !s.pinned);
      await onChanged();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setPinId("");
    }
  }

  const openForm = (s?: Service) => {
    setErr("");
    setEditId(s?.id || "");
    setName(s?.name || "");
    setPrice(s?.price || 0);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const shown = q.trim() ? services.filter((s) => matches(s, q)) : services;

  async function submit() {
    if (!name.trim()) return setErr("Nhập tên dịch vụ");
    setBusy(true);
    setErr("");
    try {
      await api.saveService({
        id: editId || undefined,
        name: name.trim(),
        price,
      });
      setEditId(null);
      await onChanged();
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
      await onChanged();
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  return (
    <section>
      {editId === null ? (
        <button className="primary" onClick={() => openForm()}>
          + Thêm dịch vụ
        </button>
      ) : (
        <>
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
            <div className="actions">
              <button className="primary" disabled={busy} onClick={submit}>
                {busy ? "Đang lưu..." : "Lưu"}
              </button>
              <button onClick={() => setEditId(null)}>Hủy</button>
            </div>
          </div>
        </>
      )}
      {err && <p className="error">{err}</p>}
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
                disabled={!!pinId}
                onClick={() => togglePin(s)}
                aria-pressed={!!s.pinned}
                aria-label={s.pinned ? "Bỏ ghim" : "Ghim lên đầu"}
                title={s.pinned ? "Bỏ ghim" : "Ghim lên đầu"}>
                {pinId === s.id ? "…" : s.pinned ? "⭐" : "☆"}
              </button>
              <button onClick={() => openForm(s)}>Sửa</button>
              <button onClick={() => remove(s)}>Ẩn</button>
            </div>
          </li>
        ))}
        {!shown.length && <li className="muted">Không tìm thấy dịch vụ.</li>}
      </ul>
    </section>
  );
}
