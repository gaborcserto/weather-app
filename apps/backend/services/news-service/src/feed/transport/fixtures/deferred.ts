export function deferred() {
  let release = () => {};
  const settled = new Promise<void>((resolve) => {
    release = resolve;
  });

  return { settled, release };
}
