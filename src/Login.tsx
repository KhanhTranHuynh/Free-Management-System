import { Fragment, useEffect, useState, type ReactNode } from "react";
import { api, AUTH_ERROR, getMe, logout, type User } from "./api";
import { SHOP_NAME } from "./config";
import "./ui.css";

export default function Login({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<User | null>(() => getMe());
  const [name, setName] = useState("");
  const [pass, setPass] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  // Mở app: kiểm tra lại mật khẩu và quyền. Mất mạng thì vẫn cho dùng tiếp.
  useEffect(() => {
    if (!getMe()) return;
    api
      .refreshMe()
      .then(setMe)
      .catch((e: Error) => {
        if (e.message !== AUTH_ERROR) return;
        logout();
        setMe(null);
        setErr("Phiên đăng nhập không còn hợp lệ, hãy đăng nhập lại.");
      });
  }, []);

  async function login() {
    const u = name.trim().toLowerCase();
    if (!u || !pass) return setErr("Nhập tên đăng nhập và mật khẩu");
    setBusy(true);
    setErr("");
    try {
      setMe(await api.signIn(u, pass));
      setName("");
      setPass("");
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (me)
    return (
      <>
        <div className="topbar no-print">
          <strong>{SHOP_NAME}</strong>
          <div className="who">
            <span>
              {me.fullName}
              {me.isOwner && " (chủ tiệm)"}
            </span>
            <button
              onClick={() => {
                logout();
                setMe(null);
              }}>
              Đăng xuất
            </button>
          </div>
        </div>
        <Fragment key={`${me.username}-${me.isOwner}`}>{children}</Fragment>
      </>
    );

  return (
    <div className="login">
      <h1>{SHOP_NAME}</h1>
      <div className="form">
        <input
          placeholder="Tên đăng nhập"
          aria-label="Tên đăng nhập"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && login()}
        />
        <input
          type="password"
          placeholder="Mật khẩu"
          aria-label="Mật khẩu"
          autoComplete="current-password"
          value={pass}
          onChange={(e) => setPass(e.target.value)}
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
