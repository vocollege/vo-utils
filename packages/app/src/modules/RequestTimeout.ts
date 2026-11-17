/** Bounds even adapters that do not implement Axios' timeout option. */
export function withRequestTimeout<T>(
  request: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
  message: string
): Promise<T> {
  const controller = new AbortController();
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(Object.assign(new Error(message), { code: "REQUEST_TIMEOUT" }));
      controller.abort();
    }, timeoutMs);
    Promise.resolve().then(() => request(controller.signal)).then(resolve, reject)
      .finally(() => clearTimeout(timer));
  });
}

export function isSessionExpiredError(error: any): boolean {
  return error?.code === "AUTH_SESSION_EXPIRED" ||
    error?.response?.status === 401 ||
    (error?.response?.status === 400 && error?.response?.data?.error === "invalid_grant");
}
