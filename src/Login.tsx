import { useState, type ReactNode } from "react";
import { api, getUser, setUser, USERS } from "./api";
import { SHOP_NAME } from "./config";
import "./ui.css";

export default function Login({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState(() =>
    USERS.includes(getUser()) ? getUser() : "",
  );
  const [name, setName] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function login() {
    const u = name.trim().toLowerCase();
    if (!USERS.includes(u)) return setErr("Tên đăng nhập không đúng");
    setBusy(true);
    setErr("");
    setUser(u);
    try {
      await api.login();
      setCurrent(u);
      setName("");
    } catch (e) {
      setUser("");
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (current)
    return (
      <>
        <div className="topbar no-print">
          <strong>{SHOP_NAME}</strong>
          <div className="who">
            <span>{current}</span>
            <button
              onClick={() => {
                setUser("");
                setCurrent("");
              }}>
              Đăng xuất
            </button>
          </div>
        </div>
        {children}
      </>
    );

  return (
    <div className="login">
      <h1>{SHOP_NAME}</h1>
      <div className="form">
        <input
          placeholder="Tên đăng nhập"
          aria-label="Tên đăng nhập"
          autoCapitalize="none"
          autoCorrect="off"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && login()}
        />
        {err && <p className="error">{err}</p>}
        <button className="primary" disabled={busy} onClick={login}>
          {busy ? "Đang vào..." : "Đăng nhập"}
        </button>
      </div>
    </div>
  );
}
