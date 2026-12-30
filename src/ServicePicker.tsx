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

const isMi = (s: Service) => /\bmi\b/i.test(`${s.group || ""} ${s.name}`);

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
  const [tab, setTab] = useState<"Nail" | "Mi">("Nail");

  // Đang tìm thì tìm trong tất cả, không thì theo tab.
  const found = services.filter((s) =>
    q.trim() ? matches(s, q) : isMi(s) === (tab === "Mi"),
  );
  // Nhóm theo loại, dịch vụ đã ghim đứng đầu.
  const groups = new Map<string, Service[]>();
  const add = (g: string, s: Service) =>
    groups.set(g, [...(groups.get(g) || []), s]);
  found.filter((s) => s.pinned).forEach((s) => add("⭐ Hay dùng", s));
  found.filter((s) => !s.pinned).forEach((s) => add(s.group || "Khác", s));

  return (
    <>
      <div className="seg pick-tabs">
        {(["Nail", "Mi"] as const).map((t) => (
          <button
            key={t}
            className={!q && tab === t ? "on" : ""}
            onClick={() => {
              setTab(t);
              setQ("");
            }}>
            {t}
          </button>
        ))}
      </div>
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
      {[...groups].map(([name, list]) => (
        <div key={name}>
          <h3 className="pick-group">{name}</h3>
          <div className="grid">
            {list.map((s) => (
              <button
                key={s.id}
                className={qtyById[s.id] ? "tile on" : "tile"}
                onClick={() => onPick(s)}>
                {!!qtyById[s.id] && (
                  <span className="tile-qty">{qtyById[s.id]}</span>
                )}
                <span className="tile-name">{s.name}</span>
                <span className="tile-price">{money(s.price)}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}
