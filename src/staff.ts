import { useCallback, useEffect, useState } from "react";
import { api, cache, type User } from "./api";

export function useStaff() {
  const [staff, setStaff] = useState<User[]>(() => cache.staff() || []);
  useEffect(() => {
    let alive = true;
    api
      .listStaff()
      .then((r) => alive && setStaff(r))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  // Tên đăng nhập -> họ tên (không thấy thì giữ tên đăng nhập)
  const nameOf = useCallback(
    (u: string) => staff.find((s) => s.username === u)?.fullName || u,
    [staff],
  );

  return { staff, nameOf };
}
