import { useState, type ReactNode } from "react";
import type { Service } from "./api";
import "./picker.css";

const PAGE = 12;

// Bỏ dấu để tìm "ve gel" ra "Vẽ gel", "mi" ra "Mi Classic"...
const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");

export const matches = (s: Service, q: string) => {
  const words = fold(q.trim()).split(/\s+/).filter(Boolean);
  const hay = fold(`${s.name} ${s.group || ""} ${s.hint || ""}`);
  return words.every((w) => hay.includes(w));
};

type Kind = { test: RegExp; color: string; icon: ReactNode };

// Xét từ trên xuống, khớp cái đầu tiên. Muốn đổi icon thì sửa ở đây.
const KINDS: Kind[] = [
  {
    // Tháo, phá: cục tẩy
    test: /\b(thao|pha)\b/,
    color: "#e65100",
    icon: <path d="M4 16l9-11 7 6-8 9H8zM9 10l7 6M12 20h8" />,
  },
  {
    // Mi, mày: con mắt
    test: /\b(mi|may)\b/,
    color: "#5e35b1",
    icon: (
      <>
        <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" />
        <circle cx="12" cy="12" r="3" />
      </>
    ),
  },
  {
    // Đính đá, charm: viên đá
    test: /\b(dinh|charm|kim cuong|da khoi)\b/,
    color: "#00838f",
    icon: <path d="M6 4h12l4 6-10 11L2 10zM2 10h20M9 4l-1 6 4 11 4-11-1-6" />,
  },
  {
    // Vẽ, tranh trí: cọ vẽ
    test: /\b(ve|trang tri|ombre|french)\b/,
    color: "#c62828",
    icon: <path d="M20 3l-9 9 2 2 8-9zM11 12c-4 0-3 6-7 8 5 1 10-1 9-6" />,
  },
  {
    // Chân: giọt nước (ngâm chân)
    test: /\b(chan|pedi|pedicure|goi|massage)\b/,
    color: "#00695c",
    icon: <path d="M12 3s7 8 7 12a7 7 0 01-14 0c0-4 7-12 7-12z" />,
  },
  {
    // Sơn, gel: lọ sơn
    test: /\b(son|gel)\b/,
    color: "#be185d",
    icon: <path d="M10 2h4v7h-4zM8 9h8l2 4v9H6v-9zM6 15h12" />,
  },
  {
    // Tay, cắt da: bàn tay
    test: /\b(tay|da|mani|manicure)\b/,
    color: "#2e7d32",
    icon: (
      <path d="M7 13V6a1.5 1.5 0 013 0v5-7a1.5 1.5 0 013 0v7-6a1.5 1.5 0 013 0v7-4a1.5 1.5 0 013 0v7a7 7 0 01-7 7c-4 0-5-2-9-8 1-2 3-1 4 1" />
    ),
  },
];

const OTHER: Kind = {
  test: /./,
  color: "#3949ab",
  icon: <path d="M12 3l2 7 7 2-7 2-2 7-2-7-7-2 7-2zM19 3v4M17 5h4" />,
};

function ServiceIcon({ service }: { service: Service }) {
  // Ưu tiên tên dịch vụ, không khớp mới xét đến nhóm.
  const name = fold(service.name);
  const group = fold(service.group || "");
  const k =
    KINDS.find((x) => x.test.test(name)) ||
    KINDS.find((x) => x.test.test(group)) ||
    OTHER;
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke={k.color}
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true">
      {k.icon}
    </svg>
  );
}

export default function ServicePicker({
  services,
  qtyById,
  loading,
  money,
  onPick,
}: {
  services: Service[];
  qtyById: Record<string, number>;
  loading: boolean;
  money: (n: number) => string;
  onPick: (s: Service) => void;
}) {
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(PAGE);

  // Dịch vụ đã ghim lên đầu, còn lại giữ nguyên thứ tự.
  const sorted = [...services].sort(
    (a, b) => Number(!!b.pinned) - Number(!!a.pinned),
  );
  const found = q.trim() ? sorted.filter((s) => matches(s, q)) : sorted;
  const shown = found.slice(0, limit);
  const rest = found.length - shown.length;

  return (
    <>
      <h2>Chọn dịch vụ</h2>
      <input
        type="search"
        placeholder={`Tìm trong ${services.length} dịch vụ (vd: vẽ gel, mi, sơn...)`}
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setLimit(PAGE);
        }}
      />
      {loading && <p className="muted">Đang tải...</p>}
      {!loading && !services.length && (
        <p className="muted">Chưa có dịch vụ. Vào tab “Dịch vụ” để thêm.</p>
      )}
      {!loading && services.length > 0 && !found.length && (
        <p className="muted">Không tìm thấy dịch vụ phù hợp.</p>
      )}
      <div className="grid">
        {shown.map((s) => (
          <button
            key={s.id}
            className={qtyById[s.id] ? "tile on" : "tile"}
            onClick={() => onPick(s)}>
            {!!qtyById[s.id] && (
              <span className="tile-qty">{qtyById[s.id]}</span>
            )}
            <ServiceIcon service={s} />
            <span className="tile-name">{s.name}</span>
            <span className="tile-price">{money(s.price)}</span>
          </button>
        ))}
      </div>
      {(rest > 0 || limit > PAGE) && (
        <div className="more">
          {rest > 0 && (
            <button onClick={() => setLimit(limit + PAGE)}>
              Xem thêm ({rest})
            </button>
          )}
          {limit > PAGE && (
            <button onClick={() => setLimit(PAGE)}>Thu gọn</button>
          )}
        </div>
      )}
    </>
  );
}
