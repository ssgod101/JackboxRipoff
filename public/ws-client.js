function createWs(role, onMessage) {
  let socket = null;
  let closedByUser = false;
  let reconnectTimer = null;

  function connect() {
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    socket = new WebSocket(`${protocol}//${window.location.host}/ws?role=${role}`);
    socket.addEventListener("message", (event) => {
      try {
        onMessage(JSON.parse(event.data));
      } catch {
        // Ignore malformed frames; the server only sends JSON.
      }
    });
    socket.addEventListener("close", () => {
      if (!closedByUser) {
        reconnectTimer = setTimeout(connect, 1000);
      }
    });
  }

  connect();

  return {
    send(message) {
      if (socket && socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify(message));
      }
    },
    close() {
      closedByUser = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      socket?.close();
    },
  };
}
