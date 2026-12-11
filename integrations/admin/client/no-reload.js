// Saving a post changes the content folder, and Astro then tells every open
// page to reload. The desk mustn't: you would lose your place mid-sentence.
// So on desk pages those messages become a `pilleum:content-changed` event
// instead. The preview is an ordinary page in an iframe and still reloads.
(() => {
  const Native = window.WebSocket;
  function DeskSocket(url, protocols) {
    const socket = new Native(url, protocols);
    if (String(protocols) !== 'vite-hmr') return socket;
    const add = socket.addEventListener.bind(socket);
    socket.addEventListener = (type, listener, options) => {
      if (type !== 'message') return add(type, listener, options);
      return add(
        type,
        (event) => {
          if (typeof event.data === 'string' && event.data.includes('"type":"full-reload"')) {
            window.dispatchEvent(new CustomEvent('pilleum:content-changed'));
            return;
          }
          listener.call(socket, event);
        },
        options,
      );
    };
    return socket;
  }
  DeskSocket.prototype = Native.prototype;
  Object.assign(DeskSocket, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });
  window.WebSocket = DeskSocket;
})();
