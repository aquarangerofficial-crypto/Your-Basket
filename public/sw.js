// Notifications while the site is closed, and the phone's share menu. Nothing is kept offline.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (e) => {
  const { body = "Something was sorted.", path = "/" } = e.data?.json() ?? {};
  e.waitUntil((async () => {
    const pages = await self.clients.matchAll({ type: "window" });
    if (pages.some((p) => p.focused)) return; // they can see it happen
    await self.registration.showNotification("Your Basket", { body, icon: "/icon-192.png", badge: "/badge.png", tag: "sorted", data: { path } });
  })());
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL(e.notification.data.path, self.location.origin).href;
  e.waitUntil((async () => {
    const [page] = await self.clients.matchAll({ type: "window" });
    if (!page) return self.clients.openWindow(url);
    await page.focus();
    await page.navigate(url);
  })());
});

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "POST" || new URL(e.request.url).pathname !== "/share") return;
  e.respondWith((async () => {
    const form = await e.request.formData();
    const cache = await caches.open("shared");
    let n = 0;
    for (const f of form.getAll("files")) if (f instanceof File) await cache.put(`/shared/${n++}`, new Response(f, { headers: { "x-name": encodeURIComponent(f.name), "content-type": f.type } }));
    const text = [form.get("url"), form.get("title"), form.get("text")].filter((t) => typeof t === "string" && t).filter((t, i, all) => all.indexOf(t) === i).join(" ");
    if (text) await cache.put("/shared/text", new Response(text));
    return Response.redirect("/?shared", 303);
  })());
});
