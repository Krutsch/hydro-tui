const disposers = new WeakMap<object, Set<() => void>>();

/** Register cleanup work tied to a logical host node. Runs when Hydro disposes the node. */
export function registerDisposable(
  node: object,
  callback: () => void,
): () => void {
  let set = disposers.get(node);
  if (!set) {
    set = new Set();
    disposers.set(node, set);
  }
  set.add(callback);
  return () => set!.delete(callback);
}

/** @internal */
export function runDisposables(node: object): void {
  const set = disposers.get(node);
  if (!set) return;
  disposers.delete(node);
  for (const callback of [...set]) {
    try {
      callback();
    } catch {
      /* cleanup must not prevent disposal */
    }
  }
}

/** @internal */
export function clearDisposables(node: object): void {
  disposers.delete(node);
}
