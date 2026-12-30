import { useState } from "react";
import type { Service } from "./api";

const LIMIT = 12;

// Bỏ dấu tiếng Việt để gõ "goi dau" vẫn ra "Gội đầu".
const normalize = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();

export function matches(s: Service, q: string) {
  const text = normalize(`${s.name} ${s.group || ""}`);
  return normalize(q)
    .split(/\s+/)
    .every((word) => text.includes(word));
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
  const [expanded, setExpanded] = useState(false);
  const searching = !!q.trim();

  // Dịch vụ ghim lên đầu, còn lại giữ nguyên thứ tự.
  const filtered = services
    .filter((s) => !searching || matches(s, q))
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned));

  // Dịch vụ đang chọn luôn hiện, kể cả khi nằm ngoài 12 cái đầu.
  const visible =
    searching || expanded
      ? filtered
      : filtered.filter((s, i) => i < LIMIT || !!qtyById[s.id]);
  const hiddenCount = filtered.length - visible.length;

  return (
    <div>
      <input
        type="search"
        placeholder="Tìm dịch vụ..."
        value={q}
        onChange={(e) => setQ(e.target.value)}
        style={{ width: "100%", boxSizing: "border-box" }}
      />

      {loading && !services.length && <p className="muted">Đang tải...</p>}
      {!loading && !filtered.length && (
        <p className="muted">Không tìm thấy dịch vụ.</p>
      )}

      {filtered.some((s) => s.pinned) && (
        <p className="muted" style={{ margin: "8px 0 0", fontSize: 13 }}>
          ⭐ Dịch vụ hay dùng
        </p>
      )}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))",
          gap: 8,
          marginTop: 8,
        }}>
        {visible.map((s) => {
          const selected = !!qtyById[s.id];
          return (
            <button
              key={s.id}
              type="button"
              aria-pressed={selected}
              onClick={() => onPick(s)}
              style={{
                position: "relative",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                gap: 4,
                minHeight: 68,
                padding: 10,
                textAlign: "left",
                color: "#222",
                background: selected ? "#e8f5ee" : "#fff",
                border: selected
                  ? "2px solid #1f8a55"
                  : "2px solid var(--line)",
                borderRadius: 12,
              }}>
              {s.pinned && (
                <span
                  role="img"
                  aria-label="Dịch vụ hay dùng"
                  style={{
                    position: "absolute",
                    top: 6,
                    right: 6,
                    fontSize: 16,
                  }}>
                  ⭐
                </span>
              )}
              <strong style={{ fontSize: 14, paddingRight: s.pinned ? 20 : 0 }}>
                {s.name}
              </strong>
              <span className="muted" style={{ fontSize: 13 }}>
                {money(s.price)}
                {selected && " ✓"}
              </span>
            </button>
          );
        })}
      </div>

      {!searching &&
        filtered.length > LIMIT &&
        (hiddenCount > 0 || expanded) && (
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
            style={{
              display: "block",
              width: "100%",
              marginTop: 8,
              padding: 12,
            }}>
            {expanded ? "Thu gọn" : `Xem thêm ${hiddenCount} dịch vụ`}
          </button>
        )}
    </div>
  );
}
