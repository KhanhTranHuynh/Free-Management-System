import { useEffect, useState, type ComponentType } from "react";
import { api, getUser, type Invoice } from "./api";

const BOSS = "khatu"; // người được xem doanh thu
const money = (n: number) => new Intl.NumberFormat("vi-VN").format(n) + " ₫";
const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const ago = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return ymd(d);
};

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
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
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
  const total = list.reduce((sum, i) => sum + i.total, 0);
  const discount = list.reduce((sum, i) => sum + i.discount, 0);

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
      </div>

      {getUser() === BOSS && !loading && !err && (
        <div className="totals">
          <div>
            <span>Số hóa đơn</span>
            <span>{list.length}</span>
          </div>
          <div>
            <span>Đã giảm giá</span>
            <span>{money(discount)}</span>
          </div>
          <div className="grand">
            <span>Tổng thu</span>
            <span>{money(total)}</span>
          </div>
        </div>
      )}

      {err && <p className="error">{err}</p>}
      {loading && <p className="muted">Đang tải...</p>}
      {!loading && !err && !list.length && (
        <p className="muted">Không có hóa đơn trong khoảng này.</p>
      )}
      <ul className="list" style={{ marginTop: 12 }}>
        {list.map((i) => (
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
                {i.createdBy && ` · ${i.createdBy}`}
              </div>
            </div>
            <strong>{money(i.total)}</strong>
          </li>
        ))}
      </ul>
    </section>
  );
}
