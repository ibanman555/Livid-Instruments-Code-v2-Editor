(() => {
  let connection;
  window.addEventListener('pageshow', () => {
    connection = new EventSource('/__session');
  });
  window.addEventListener('pagehide', () => connection?.close());
})();
