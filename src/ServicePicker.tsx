import { useState } from "react";
import type { Service } from "./api";
import "./picker.css";

// Bỏ dấu để tìm "ve gel" ra "Vẽ gel"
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
  // Dịch vụ đã ghim lên đầu, còn lại giữ nguyên thứ tự.
  const found = (q.trim() ? services.filter((s) => matches(s, q)) : services)
    .slice()
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned));

  return (
    <>
      <h2>Chọn dịch vụ</h2>
      <input
        type="search"
        placeholder="Tìm dịch vụ..."
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      {loading && <p className="muted">Đang tải...</p>}
      {!loading && !found.length && (
        <p className="muted">Không có dịch vụ phù hợp.</p>
      )}
      <div className="grid">
        {found.map((s) => (
          <button
            key={s.id}
            className={qtyById[s.id] ? "tile on" : "tile"}
            aria-pressed={!!qtyById[s.id]}
            onClick={() => onPick(s)}>
            {!!qtyById[s.id] && (
              <span className="tile-qty">
                {qtyById[s.id] > 1 ? qtyById[s.id] : "✓"}
              </span>
            )}
            <span className="tile-name">{s.name}</span>
            <span className="tile-price">{money(s.price)}</span>
          </button>
        ))}
      </div>
    </>
  );
}
