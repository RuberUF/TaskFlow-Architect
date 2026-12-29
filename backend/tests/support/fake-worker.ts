import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface WorkerRequest {
  method: string;
  url: string;
  authorization: string | undefined;
  body: unknown;
}

/** Servidor HTTP local que sustituye al worker y registra lo que recibe. */
export async function startFakeWorker() {
  const requests: WorkerRequest[] = [];
  const reply = { status: 200, body: {} as unknown };

  const server = createServer(async (request, response) => {
    let raw = '';
    for await (const chunk of request) raw += chunk;
    requests.push({
      method: request.method ?? '',
      url: request.url ?? '',
      authorization: request.headers.authorization,
      body: raw ? JSON.parse(raw) : undefined,
    });
    response.writeHead(reply.status, { 'content-type': 'application/json' }).end(JSON.stringify(reply.body));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    requests,
    reply,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
