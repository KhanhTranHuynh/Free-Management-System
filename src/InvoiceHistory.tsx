import { useEffect, useState, type ComponentType } from "react";
import { api, getMe, type Invoice } from "./api";
import { useStaff } from "./staff";

const NONE = "_none"; // hóa đơn cũ chưa ghi người thực hiện
const money = (n: number) => new Intl.NumberFormat("vi-VN").format(n) + " ₫";
const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const ago = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return ymd(d);
};
const staffOf = (i: Invoice) => Object.keys(i.staffAmounts || {});

type ViewProps = {
  invoice: Invoice;
  onClose: () => void;
  closeLabel: string;
};

export default function InvoiceHistory({
  View,
}: {
  View: ComponentType<ViewProps>;
}) {
  const today = ago(0);
  const isOwner = !!getMe()?.isOwner;
  const { staff, nameOf } = useStaff();
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [who, setWho] = useState("");
  const [list, setList] = useState<Invoice[]>([]);
  const [open, setOpen] = useState<Invoice | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setErr("");
    setList([]);
    api
      .searchInvoices(from, to)
      .then((r) => {
        if (!alive) return;
        setList(
          r.filter((i) => {
            const d = ymd(new Date(i.createdAt));
            return d >= from && d <= to;
          }),
        );
      })
      .catch((e) => alive && setErr(e.message))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [from, to]);

  if (open)
    return (
      <View
        invoice={open}
        onClose={() => setOpen(null)}
        closeLabel="Quay lại danh sách"
      />
    );

  const quick: [string, string, string][] = [
    ["Hôm nay", today, today],
    ["Hôm qua", ago(1), ago(1)],
    ["7 ngày", ago(6), today],
    ["Tháng này", today.slice(0, 8) + "01", today],
  ];

  const shown = list.filter((i) => {
    if (!who) return true;
    if (who === NONE) return !staffOf(i).length;
    return staffOf(i).includes(who);
  });
  const total = shown.reduce((sum, i) => sum + i.total, 0);
  const discount = shown.reduce((sum, i) => sum + i.discount, 0);
  const onePerson = !!who && who !== NONE;

  // Tiền dịch vụ và số hóa đơn của từng nhân viên, để tính lương
  const byStaff: Record<string, { amount: number; count: number }> = {};
  shown.forEach((i) => {
    Object.entries(i.staffAmounts || {}).forEach(([u, amount]) => {
      const row = (byStaff[u] ||= { amount: 0, count: 0 });
      row.amount += amount;
      row.count += 1;
    });
  });

  return (
    <section>
      <h2>Hóa đơn</h2>
      <div className="form">
        <div className="quick">
          {quick.map(([label, a, b]) => (
            <button
              key={label}
              className={from === a && to === b ? "on" : ""}
              onClick={() => {
                setFrom(a);
                setTo(b);
              }}>
              {label}
            </button>
          ))}
        </div>
        <div className="bk-when">
          <label>
            Từ ngày
            <input
              type="date"
              value={from}
              max={to}
              onChange={(e) => e.target.value && setFrom(e.target.value)}
            />
          </label>
          <label>
            Đến ngày
            <input
              type="date"
              value={to}
              min={from}
              onChange={(e) => e.target.value && setTo(e.target.value)}
            />
          </label>
        </div>
        <select
          aria-label="Lọc theo nhân viên"
          value={who}
          onChange={(e) => setWho(e.target.value)}
          style={{ width: "100%", padding: 12, fontSize: 16 }}>
          <option value="">Tất cả nhân viên</option>
          {staff.map((s) => (
            <option key={s.username} value={s.username}>
              {s.fullName}
              {!s.active && " (đã nghỉ)"}
            </option>
          ))}
          <option value={NONE}>Chưa ghi nhân viên</option>
        </select>
      </div>

      {isOwner && !loading && !err && (
        <>
          <div className="totals">
            <div>
              <span>Số hóa đơn</span>
              <span>{shown.length}</span>
            </div>
            {onePerson ? (
              <div className="grand">
                <span>Tiền dịch vụ đã làm</span>
                <span>{money(byStaff[who]?.amount || 0)}</span>
              </div>
            ) : (
              <>
                <div>
                  <span>Đã giảm giá</span>
                  <span>{money(discount)}</span>
                </div>
                <div className="grand">
                  <span>Tổng thu</span>
                  <span>{money(total)}</span>
                </div>
              </>
            )}
          </div>
          {!who && Object.keys(byStaff).length > 0 && (
            <>
              <h2>Theo nhân viên</h2>
              <ul className="list">
                {Object.entries(byStaff)
                  .sort((a, b) => b[1].amount - a[1].amount)
                  .map(([u, row]) => (
                    <li key={u} className="click" onClick={() => setWho(u)}>
                      <div>
                        <strong>{nameOf(u)}</strong>
                        <div className="muted">{row.count} hóa đơn</div>
                      </div>
                      <strong>{money(row.amount)}</strong>
                    </li>
                  ))}
              </ul>
              <p className="muted">
                Tiền theo nhân viên tính trước khi giảm giá.
              </p>
            </>
          )}
        </>
      )}

      {err && <p className="error">{err}</p>}
      {loading && <p className="muted">Đang tải...</p>}
      {!loading && !err && !shown.length && (
        <p className="muted">Không có hóa đơn phù hợp.</p>
      )}
      <ul className="list" style={{ marginTop: 12 }}>
        {shown.map((i) => (
          <li
            key={i.id}
            className="click"
            onClick={() =>
              api
                .getInvoice(i.id)
                .then(setOpen)
                .catch((e) => setErr(e.message))
            }>
            <div>
              <strong>{i.number}</strong> {i.customer}
              <div className="muted">
                {new Date(i.createdAt).toLocaleString("vi-VN")}
              </div>
              {staffOf(i).length > 0 && (
                <div className="muted">
                  Làm: {staffOf(i).map(nameOf).join(", ")}
                </div>
              )}
            </div>
            <div style={{ textAlign: "right" }}>
              <strong>{money(i.total)}</strong>
              {onePerson && (
                <div className="muted">
                  Phần làm: {money(i.staffAmounts?.[who] || 0)}
                </div>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
