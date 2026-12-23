export default {
  server: { proxy: { "/ws": { target: "http://127.0.0.1:8901", ws: true } } },
};
