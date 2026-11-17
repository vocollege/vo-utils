// Coordinates renewal within an origin without storing credentials in storage.
export async function withRefreshLock<T>(name: string, action: () => Promise<T>): Promise<T> {
  const timeout = () => Object.assign(new Error("Inloggningen kunde inte förnyas i tid. Försök igen."), { code: "REQUEST_TIMEOUT" });
  if (typeof navigator !== "undefined" && navigator.locks) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      return await navigator.locks.request(name, { signal: controller.signal }, async () => {
        clearTimeout(timer);
        return action();
      });
    } catch (error) {
      if (controller.signal.aborted) throw timeout();
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  // HTTP development hosts do not expose Web Locks. Use a bounded lease there.
  let storage: Storage;
  try {
    storage = window.localStorage;
    if (!storage) return action();
    storage.getItem(name);
  } catch {
    return action();
  }
  const owner = `${Date.now()}-${Math.random()}`;
  const deadline = Date.now() + 20000;
  const pause = () => new Promise<void>(resolve => setTimeout(resolve, 50));
  const read = () => {
    try { return JSON.parse(storage.getItem(name) || "null"); } catch { return null; }
  };
  while (Date.now() < deadline) {
    const lease = read();
    if (!lease || lease.expires <= Date.now()) {
      const expires = Date.now() + 20000;
      try { storage.setItem(name, JSON.stringify({ owner, expires })); } catch { return action(); }
      await pause();
      if (read()?.owner === owner && expires > Date.now()) {
        try { return await action(); } finally {
          if (read()?.owner === owner) storage.removeItem(name);
        }
      }
    } else {
      await pause();
    }
  }
  throw timeout();
}
