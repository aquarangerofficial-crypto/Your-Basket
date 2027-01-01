/** Takes what the phone's share menu left for us (see public/sw.js). */
export async function takeShared(): Promise<{ files: File[]; text: string }> {
  const files: File[] = [];
  let text = "";
  if (!new URLSearchParams(location.search).has("shared") || !("caches" in window)) return { files, text };
  history.replaceState(null, "", `/${location.hash}`);
  const cache = await caches.open("shared");
  for (const request of await cache.keys()) {
    const r = await cache.match(request);
    await cache.delete(request);
    if (!r) continue;
    const name = r.headers.get("x-name");
    if (name) files.push(new File([await r.blob()], decodeURIComponent(name), { type: r.headers.get("content-type") ?? "" }));
    else text = await r.text();
  }
  return { files, text };
}
