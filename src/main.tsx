import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { registerSW } from "virtual:pwa-register";
import App from "./App";
import Login from "./Login";
import { setKey } from "./api";
import { ACCESS_KEY } from "./config";
import "./styles.css";

registerSW({ immediate: true });

// Mã truy cập lấy từ .env, không cần nhập trên app.
if (ACCESS_KEY) setKey(ACCESS_KEY);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Login>
      <App />
    </Login>
  </StrictMode>,
);
