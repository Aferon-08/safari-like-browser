// Included in Gecko's ClickHandlerChild after its trusted-click and URI checks.
// Only top-level document links that have not been handled by the site qualify.
function lumeLink(event, node, href, doc) {
  if (
    !event.cancelable ||
    doc.sandboxFlags ||
    !event.isTrusted ||
    event.button !== 0 ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    !node ||
    node.localName !== "a" ||
    node.hasAttribute("download") ||
    node.relList?.contains("opener") ||
    doc.defaultView !== doc.defaultView.top ||
    !/^https?:/i.test(doc.URL) ||
    !/^https?:/i.test(href)
  )
    return;
  const target = node.target?.toLowerCase();
  if (!event.shiftKey && target !== "_blank") return;
  const link = URL.parse(href);
  if (!link || link.username || link.password) return;
  if (!event.shiftKey) {
    if (!Services.prefs.getBoolPref("browser.lume.preview", true)) return;
    const site = (host) => {
      try {
        return Services.eTLD.getBaseDomainFromHost(host);
      } catch {
        return host;
      }
    };
    if (
      site(link.hostname) === site(doc.location.hostname) ||
      /\.(?:zip|7z|rar|exe|msi|dmg|tar|gz|iso|apk|mp[34]|webm|mov)$/i.test(
        link.pathname,
      ) ||
      /(?:^|[./_-])(?:login|signin|oauth2?|authorize|accounts|checkout|payment)(?:[./_-]|$)/i.test(
        link.hostname + link.pathname,
      )
    )
      return;
  }
  const r = node.getBoundingClientRect();
  if (!r.width || !r.height) return;
  return {
    x: r.x,
    y: r.y,
    width: r.width,
    height: r.height,
    manual: event.shiftKey,
  };
}

// The stock chromelinkclick arrives *after* an unmodified link has started
// navigating. Run in the system group after the page's click handlers but
// before the default action, forwarding only a qualifying gesture.
export class LumePreviewChild extends JSWindowActorChild {
  handleEvent(e) {
    if (
      e.defaultPrevented ||
      !e.isTrusted ||
      e.button ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey
    )
      return;
    const node = e.composedTarget?.closest?.("a[href]");
    if (
      !node ||
      node.namespaceURI !== "http://www.w3.org/1999/xhtml" ||
      (!e.shiftKey && node.target?.toLowerCase() !== "_blank")
    )
      return;
    const anchor = lumeLink(e, node, node.href, node.ownerDocument);
    if (anchor)
      this.manager.getActor("ClickHandler").handleClickEvent(e, false, anchor);
  }
}
