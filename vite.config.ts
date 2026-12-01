import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * In Vite 6 middleware/no-HMR mode, `/@vite/client` is still injected for dev CSS
 * (`updateStyle`) and still attempts to connect a WebSocket to port 24678, causing
 * unhandled WebSocket errors behind reverse proxies. Suppress only the auto-connect
 * call while preserving all `/@vite/client` exports.
 */
function disableHmrWebSocketConnect(): Plugin {
  return {
    name: 'disable-hmr-ws-connect',
    apply: 'serve',
    enforce: 'post',
    transform(code, id) {
      if (id.includes('vite/dist/client/client.mjs')) {
        return code.replace(
          'transport.connect(createHMRHandler(handleMessage));',
          '/* HMR WebSocket auto-connect disabled */',
        );
      }
      return null;
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), disableHmrWebSocketConnect()],
  server: {
    host: '0.0.0.0',
    port: 3000,
    hmr: false,
    ws: false,
  },
});

