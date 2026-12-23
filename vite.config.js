export default {
  server: {
    proxy: {
      "/api": "http://127.0.0.1:8901",
      "/ws": { target: "http://127.0.0.1:8901", ws: true },
    },
  },
};
