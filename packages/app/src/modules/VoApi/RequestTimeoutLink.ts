import { ApolloLink, Observable } from "@apollo/client";

/** One deadline for the entire operation, including any authentication retry. */
export function requestTimeoutLink(defaultTimeoutMs = 45000): ApolloLink {
  return new ApolloLink((operation, forward) => {
    const definition = operation.query.definitions.find(d => d.kind === "OperationDefinition");
    if (definition?.kind === "OperationDefinition" && definition.operation === "subscription") {
      return forward(operation);
    }
    const timeoutMs = operation.getContext().requestTimeoutMs ?? defaultTimeoutMs;
    if (!(timeoutMs > 0)) return forward(operation);
    return new Observable(observer => {
      const controller = new AbortController();
      const fetchOptions = operation.getContext().fetchOptions || {};
      const parentSignal: AbortSignal | undefined = fetchOptions.signal;
      let subscription: any;
      let finished = false;
      const cleanup = () => {
        clearTimeout(timer);
        parentSignal?.removeEventListener("abort", onAbort);
      };
      const fail = (error: Error) => {
        if (finished) return;
        finished = true;
        cleanup();
        observer.error(error);
        controller.abort();
        subscription?.unsubscribe();
      };
      const onAbort = () => fail(Object.assign(new Error("Anropet avbröts."), { name: "AbortError" }));
      const timer = setTimeout(() => fail(Object.assign(
        new Error("Anropet tog för lång tid. Det gick inte att bekräfta resultatet."),
        { code: "REQUEST_TIMEOUT", resultUncertain: definition?.kind === "OperationDefinition" && definition.operation === "mutation" }
      )), timeoutMs);
      operation.setContext({ fetchOptions: { ...fetchOptions, signal: controller.signal } });
      parentSignal?.addEventListener("abort", onAbort);
      if (parentSignal?.aborted) { onAbort(); return cleanup; }
      subscription = forward(operation).subscribe({
        next: value => { if (!finished) observer.next(value); },
        error: error => { if (!finished) { finished = true; cleanup(); observer.error(error); } },
        complete: () => { if (!finished) { finished = true; cleanup(); observer.complete(); } },
      });
      if (finished) subscription.unsubscribe();
      return () => {
        finished = true;
        cleanup();
        controller.abort();
        subscription?.unsubscribe();
      };
    });
  });
}
