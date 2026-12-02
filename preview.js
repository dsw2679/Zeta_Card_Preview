(() => {
  "use strict";

  const cardSelector = '[data-sentry-component="FrameProfileCard"]';
  const listCards = ':is([data-sentry-component="HomeContents"], [data-sentry-component="SearchResult"]) ' + cardSelector;
  const tooltipId = "zeta-opening-preview";
  const cache = new Map();
  let hovered = null;
  let focused = null;
  let active = null;
  let dismissed = null;
  let popup = null;
  let overPopup = false;
  let openTimer, closeTimer, controller, frame;
  let pointerY = 0;
  let describedLinks = [];

  function cardAt(target) {
    if (!/^\/ko(?:\/search)?\/?$/.test(location.pathname) || !(target instanceof Element)) return null;
    const link = target.closest("a[href]");
    if (link && !link.pathname.startsWith("/ko/plots/") && link.closest('[data-sentry-component="SearchResult"]')) return null;
    return target.closest(listCards);
  }

  function close() {
    clearTimeout(openTimer);
    clearTimeout(closeTimer);
    controller?.abort();
    controller = null;
    active = null;
    overPopup = false;
    popup?.remove();
    popup = null;
    for (const link of describedLinks) {
      const ids = (link.getAttribute("aria-describedby") || "").split(/\s+/)
        .filter(id => id && id !== tooltipId);
      if (ids.length) link.setAttribute("aria-describedby", ids.join(" "));
      else link.removeAttribute("aria-describedby");
    }
    describedLinks = [];
  }

  function layout() {
    if (!popup || !active) return;
    const rect = active.getBoundingClientRect();
    const width = document.documentElement.clientWidth;
    const height = window.innerHeight;
    if (!active.isConnected || !cardAt(active) || rect.bottom <= 0 || rect.top >= height) {
      close();
      return;
    }
    const w = popup.offsetWidth;
    const h = popup.offsetHeight;
    const margin = 8;
    const fitsLeft = rect.left >= w + margin;
    const fitsRight = width - rect.right >= w + margin;
    let x, y;
    if (fitsLeft || fitsRight) {
      const left = fitsLeft && (!fitsRight || active.nextElementSibling?.matches(cardSelector));
      x = left ? rect.left - w : rect.right;
      const anchorY = hovered === active ? pointerY : rect.top + rect.height / 2;
      y = anchorY - h / 2;
    } else {
      const below = height - rect.bottom >= h || height - rect.bottom > rect.top;
      x = rect.left + (rect.width - w) / 2;
      y = below ? rect.bottom : rect.top - h;
    }
    popup.style.left = Math.max(margin, Math.min(x, width - w - margin)) + "px";
    popup.style.top = Math.max(margin, Math.min(y, height - h - margin)) + "px";
  }

  function scheduleLayout() {
    if (!popup || frame) return;
    frame = requestAnimationFrame(() => { frame = 0; layout(); });
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function excerpt(text) {
    return text.length <= 150 ? text : text.slice(0, 149).trimEnd() + "…";
  }

  function show(card, data, url) {
    const scene = data.scene;
    popup = element("aside", "zop");
    popup.id = tooltipId;
    popup.setAttribute("role", "tooltip");
    const box = element("div", "zop-box");
    if (data.kind === "description" && scene) box.append(element("div", "zop-heading", "작품 소개"));
    if (data.title) box.append(element("div", "zop-episode", data.title));
    if (scene) box.append(element("p", "zop-scene", excerpt(scene)));
    if (data.speaker) {
      const row = element("div", "zop-row");
      if (data.avatar) {
        const image = element("img", "zop-avatar");
        image.alt = "";
        image.addEventListener("error", () => { image.remove(); scheduleLayout(); }, {once: true});
        image.src = data.avatar;
        row.append(image);
      }
      const speech = element("div", "zop-speech");
      const name = element("div", "zop-byline");
      name.append(element("strong", "zop-name", data.speaker));
      if (!data.line && data.bio) name.append(element("span", "zop-kind", "인물 소개"));
      speech.append(name);
      const text = data.line || data.bio;
      if (text) speech.append(element("p", "zop-line", excerpt(text)));
      row.append(speech);
      box.append(row);
    }
    popup.append(box);
    document.body.append(popup);
    describedLinks = [...card.querySelectorAll("a")].filter(a => a.pathname === url.pathname);
    for (const link of describedLinks) {
      link.setAttribute("aria-describedby", [link.getAttribute("aria-describedby"), tooltipId].filter(Boolean).join(" "));
    }
    layout();
  }

  async function open(card) {
    const anchor = card.querySelector('a[href*="/profile"]');
    if (!anchor) return;
    const url = new URL(anchor.href);
    if (url.origin !== location.origin || !/^\/ko\/plots\/[\da-f-]+\/profile\/?$/i.test(url.pathname)) return;
    const key = url.origin + url.pathname;
    const request = new AbortController();
    controller = request;
    try {
      if (!cache.has(key)) {
        const response = await fetch(key, {credentials: "omit", signal: request.signal});
        if (!response.ok) return;
        const html = await response.text();
        if (request.signal.aborted) return;
        const data = readZetaProfile(html);
        if (!data) return;
        cache.set(key, data);
      }
      if (active === card && card.isConnected && cardAt(card)) show(card, cache.get(key), url);
    } catch {
      // 포인터 이동으로 취소된 요청 또는 네트워크 오류
    }
  }

  function select(card) {
    clearTimeout(closeTimer);
    if (card === dismissed && card) return;
    dismissed = null;
    if (card === active) return;
    close();
    if (!card) return;
    active = card;
    openTimer = setTimeout(() => open(card), 400);
  }

  function leave() {
    clearTimeout(closeTimer);
    if (!overPopup) {
      const next = hovered || focused;
      if (next || !popup) select(next);
      else closeTimer = setTimeout(() => select(hovered || focused), 110);
    }
  }

  document.addEventListener("pointerover", event => {
    if (event.pointerType === "touch") return;
    if (popup?.contains(event.target)) {
      overPopup = true;
      clearTimeout(closeTimer);
      return;
    }
    const card = cardAt(event.target);
    if (card && hovered !== card) {
      hovered = card;
      pointerY = event.clientY;
      select(card);
    }
  });
  document.addEventListener("pointerout", event => {
    if (event.pointerType === "touch") return;
    if (popup?.contains(event.target) && !popup.contains(event.relatedTarget)) overPopup = false;
    if (hovered && cardAt(event.relatedTarget) !== hovered) hovered = null;
    if (popup && popup.contains(event.relatedTarget)) overPopup = true;
    leave();
  });
  document.addEventListener("focusin", event => {
    focused = cardAt(event.target);
    if (focused) select(focused);
  });
  document.addEventListener("focusout", event => {
    focused = cardAt(event.relatedTarget);
    leave();
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && active) {
      dismissed = active;
      close();
    }
  });
  document.addEventListener("click", event => {
    if (active && cardAt(event.target) === active) { dismissed = active; close(); }
  }, true);
  document.addEventListener("scroll", scheduleLayout, true);
  window.addEventListener("resize", scheduleLayout);
  function reset() {
    hovered = focused = dismissed = null;
    close();
  }
  window.addEventListener("pagehide", reset);
  window.navigation?.addEventListener("currententrychange", reset);
})();
