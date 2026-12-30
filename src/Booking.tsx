import { useEffect, useState } from "react";
import { api, cache, type Booking, type Service } from "./api";
import "./booking.css";

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const vnDate = (s: string) => s.split("-").reverse().join("/");
const isMi = (s: Service) => /\bmi\b/i.test(`${s.group || ""} ${s.name}`);
const KINDS = ["Nail", "Mi"];
const HOURS = Array.from({ length: 12 }, (_, i) => `${pad(i + 9)}:00`);

type View = "month" | "week" | "day";
const VIEWS: [View, string][] = [
  ["month", "Tháng"],
  ["week", "Tuần"],
  ["day", "Ngày"],
];
const WEEKDAYS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const parse = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const addDays = (s: string, n: number) => {
  const d = parse(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
};

type Draft = Omit<Booking, "id" | "serviceNames"> & { id?: string };

export default function BookingTab({ services }: { services: Service[] }) {
  const today = ymd(new Date());
  const [list, setList] = useState<Booking[]>(() => cache.bookings() || []);
  const [day, setDay] = useState(today);
  const [view, setView] = useState<View>("month");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const reload = () =>
    api
      .listBookings()
      .then(setList)
      .catch((e) => setErr(e.message));
  useEffect(() => {
    reload();
  }, []);

  const selected = parse(day);
  const y = selected.getFullYear();
  const m = selected.getMonth();
  // Tuần bắt đầu từ thứ Hai
  const blanks = (new Date(y, m, 1).getDay() + 6) % 7;
  const days = Array.from({ length: new Date(y, m + 1, 0).getDate() }, (_, i) =>
    ymd(new Date(y, m, i + 1)),
  );
  const monday = addDays(day, -((selected.getDay() + 6) % 7));
  const week = Array.from({ length: 7 }, (_, i) => addDays(monday, i));

  // Lùi/tới theo đúng chế độ đang xem
  const move = (step: number) => {
    if (view === "month") setDay(ymd(new Date(y, m + step, 1)));
    else setDay(addDays(day, step * (view === "week" ? 7 : 1)));
  };
  const title =
    view === "month"
      ? `Tháng ${m + 1}/${y}`
      : view === "week"
        ? `${vnDate(week[0]).slice(0, 5)} - ${vnDate(week[6])}`
        : `${WEEKDAYS[(selected.getDay() + 6) % 7]}, ${vnDate(day)}`;
  const ofDay = (d: string) =>
    list
      .filter((b) => b.date === d)
      .sort((a, b) => a.time.localeCompare(b.time));

  // Lịch cũ lưu id dịch vụ: đổi sang Nail / Mi
  const kindsOf = (ids: string[]) =>
    KINDS.filter(
      (k) =>
        ids.includes(k) ||
        services.some((s) => ids.includes(s.id) && isMi(s) === (k === "Mi")),
    );

  const patch = (p: Partial<Draft>) => setDraft((d) => d && { ...d, ...p });
  const open = (b?: Booking) => {
    setErr("");
    setDraft(
      b
        ? { ...b, serviceIds: kindsOf(b.serviceIds) }
        : {
            date: day,
            time: "09:00",
            customer: "",
            phone: "",
            note: "",
            serviceIds: [],
            deposit: false,
          },
    );
  };

  async function submit() {
    if (!draft) return;
    if (!draft.date || !draft.time) return setErr("Chọn ngày và giờ hẹn");
    if (!draft.customer.trim() && !draft.phone.trim())
      return setErr("Nhập tên hoặc số điện thoại khách");
    if (!draft.serviceIds.length) return setErr("Chọn làm Nail hay Mi");
    setBusy(true);
    setErr("");
    try {
      await api.saveBooking(draft);
      setDay(draft.date);
      setDraft(null);
      await reload();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(b: Booking) {
    if (!confirm(`Hủy lịch ${b.time} của ${b.customer || b.phone}?`)) return;
    try {
      await api.deleteBooking(b.id);
      await reload();
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  if (draft) {
    const same = list.filter(
      (b) =>
        b.id !== draft.id && b.date === draft.date && b.time === draft.time,
    ).length;
    const toggle = (k: string) =>
      patch({
        serviceIds: draft.serviceIds.includes(k)
          ? draft.serviceIds.filter((x) => x !== k)
          : [...draft.serviceIds, k],
      });
    return (
      <section>
        <h2>{draft.id ? "Sửa lịch hẹn" : "Đặt lịch hẹn"}</h2>
        <div className="form">
          <div className="quick">
            {["Hôm nay", "Ngày mai", "Ngày mốt"].map((label, i) => (
              <button
                key={label}
                className={draft.date === addDays(today, i) ? "on" : ""}
                onClick={() => patch({ date: addDays(today, i) })}>
                {label}
              </button>
            ))}
          </div>
          <div className="quick">
            {HOURS.map((h) => (
              <button
                key={h}
                className={draft.time === h ? "on" : ""}
                onClick={() => patch({ time: h })}>
                {h}
              </button>
            ))}
          </div>
          <div className="bk-when">
            <label>
              Ngày
              <input
                type="date"
                value={draft.date}
                onChange={(e) => patch({ date: e.target.value })}
              />
            </label>
            <label>
              Giờ
              <input
                type="time"
                value={draft.time}
                onChange={(e) => patch({ time: e.target.value })}
              />
            </label>
          </div>
          {same > 0 && (
            <p className="error">Giờ này đã có {same} lịch hẹn khác.</p>
          )}
          <input
            placeholder="Tên khách hàng"
            value={draft.customer}
            onChange={(e) => patch({ customer: e.target.value })}
          />
          <input
            placeholder="Số điện thoại"
            inputMode="tel"
            value={draft.phone}
            onChange={(e) => patch({ phone: e.target.value })}
          />
          <input
            placeholder="Ghi chú"
            value={draft.note}
            onChange={(e) => patch({ note: e.target.value })}
          />
          <label className="bk-check">
            <input
              type="checkbox"
              checked={!!draft.deposit}
              onChange={(e) => patch({ deposit: e.target.checked })}
            />
            Đã cọc
          </label>
          <div className="seg">
            {KINDS.map((k) => (
              <button
                key={k}
                className={draft.serviceIds.includes(k) ? "on" : ""}
                aria-pressed={draft.serviceIds.includes(k)}
                onClick={() => toggle(k)}>
                {k}
              </button>
            ))}
          </div>
          {err && <p className="error">{err}</p>}
          <button className="primary" disabled={busy} onClick={submit}>
            {busy ? "Đang lưu..." : "Lưu lịch"}
          </button>
          <button disabled={busy} onClick={() => setDraft(null)}>
            Quay lại
          </button>
        </div>
      </section>
    );
  }

  const bookingList = (d: string) => (
    <ul className="list">
      {ofDay(d).map((b) => (
        <li key={b.id}>
          <div>
            <strong>{b.time}</strong> {b.customer}{" "}
            <span className={b.deposit ? "bk-tag paid" : "bk-tag"}>
              {b.deposit ? "✓ Đã cọc" : "Chưa cọc"}
            </span>
            <div>{b.serviceNames}</div>
            <div className="muted">
              {b.phone && <a href={`tel:${b.phone}`}>{b.phone}</a>} {b.note}
            </div>
            {b.createdBy && <div className="muted">Đặt: {b.createdBy}</div>}
          </div>
          <div className="actions">
            <button onClick={() => open(b)}>Sửa</button>
            <button onClick={() => remove(b)}>Hủy</button>
          </div>
        </li>
      ))}
    </ul>
  );

  return (
    <section>
      <div className="seg bk-views">
        {VIEWS.map(([v, label]) => (
          <button
            key={v}
            className={view === v ? "on" : ""}
            onClick={() => setView(v)}>
            {label}
          </button>
        ))}
      </div>
      <div className="bk-head">
        <button onClick={() => move(-1)} aria-label="Trước">
          ‹
        </button>
        <strong>{title}</strong>
        <button onClick={() => move(1)} aria-label="Sau">
          ›
        </button>
      </div>
      {day !== today && (
        <button className="link" onClick={() => setDay(today)}>
          Về hôm nay
        </button>
      )}
      {err && <p className="error">{err}</p>}

      {view === "month" && (
        <div className="bk-cal">
          {WEEKDAYS.map((w) => (
            <span key={w} className="muted">
              {w}
            </span>
          ))}
          {Array.from({ length: blanks }, (_, i) => (
            <span key={i} />
          ))}
          {days.map((d) => (
            <button
              key={d}
              className={`${d === day ? "on" : ""} ${d === today ? "today" : ""}`}
              onClick={() => setDay(d)}>
              {Number(d.slice(8))}
              <small>{ofDay(d).length || ""}</small>
            </button>
          ))}
        </div>
      )}

      {view === "week" ? (
        week.map((d, i) => (
          <div key={d}>
            <h2>
              <button
                className="link"
                onClick={() => {
                  setDay(d);
                  setView("day");
                }}>
                {WEEKDAYS[i]}, {vnDate(d)}
              </button>
              {d === today && " (hôm nay)"}
            </h2>
            {ofDay(d).length ? bookingList(d) : <p className="muted">Trống</p>}
          </div>
        ))
      ) : (
        <>
          <h2>Lịch ngày {vnDate(day)}</h2>
          {ofDay(day).length ? (
            bookingList(day)
          ) : (
            <p className="muted">Chưa có lịch hẹn.</p>
          )}
        </>
      )}

      <button className="primary" onClick={() => open()}>
        Đặt lịch ngày {vnDate(day).slice(0, 5)}
      </button>
    </section>
  );
}
