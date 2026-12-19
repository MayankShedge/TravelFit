import { createServer, type RequestListener } from "node:http";
import { once } from "node:events";
import { REQUEST_MS } from "./app.js";

interface Address {
  host: "127.0.0.1" | "::1" | "0.0.0.0";
  port: number;
}

export async function listen(app: RequestListener, address: Address, closeRepository: () => Promise<void>) {
  const server = createServer({
    headersTimeout: REQUEST_MS, requestTimeout: REQUEST_MS, connectionsCheckingInterval: 1000,
  }, app);
  try {
    server.listen(address.port, address.host);
    await once(server, "listening");
  } catch (error) {
    await closeRepository();
    throw error;
  }

  async function drain() {
    // close() stops acceptance and closes idle keep-alives. Give admitted
    // requests their normal deadline before forcibly dropping lingering sockets.
    const force = setTimeout(() => server.closeAllConnections(), REQUEST_MS + 500);
    try {
      await new Promise<void>(resolve => server.close(() => resolve()));
    } finally {
      clearTimeout(force);
      await closeRepository();
    }
  }
  let closing: Promise<void> | undefined;
  return { server, shutdown: () => closing ??= drain() };
}
