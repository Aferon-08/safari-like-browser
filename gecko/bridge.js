"use strict";
window.desktop = (() => {
  const wait = Promise.withResolvers(),
    pending = new Map();
  let seq = 0,
    dispatch;
  addEventListener(
    "message",
    (event) => {
      if (!event.isTrusted || !event.ports[0]) return;
      const port = event.ports[0];
      port.onmessage = ({ data }) => {
        if (data.event) return dispatch?.(...data.event);
        const deferred = pending.get(data.id);
        if (!deferred) return;
        pending.delete(data.id);
        if (data.error) deferred.reject(new Error(data.error));
        else deferred.resolve(data.result);
      };
      wait.resolve(port);
    },
    { once: true },
  );
  return {
    async call(action, ...args) {
      const port = await wait.promise,
        id = ++seq;
      const d = Promise.withResolvers();
      pending.set(id, d);
      port.postMessage({ action, id, args });
      return d.promise;
    },
    listen(fn) {
      dispatch = fn;
    },
  };
})();
