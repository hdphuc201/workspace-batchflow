import { createServer } from 'node:http';

import { createPickerBridgeApp } from './src/app';

const app = createPickerBridgeApp({
  env: process.env,
});

const server = createServer(async (request, response) => {
  const origin = process.env.PICKER_PUBLIC_ORIGIN ?? 'http://localhost';
  const url = new URL(request.url ?? '/', origin);
  const body =
    request.method === 'GET' || request.method === 'HEAD'
      ? undefined
      : await new Promise<Buffer>((resolve, reject) => {
          const chunks: Buffer[] = [];
          request.on('data', (chunk) => {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          });
          request.on('end', () => resolve(Buffer.concat(chunks)));
          request.on('error', reject);
        });

  const webRequest = new Request(url, {
    body: body ? new Uint8Array(body) : undefined,
    headers: request.headers as HeadersInit,
    method: request.method,
  });
  const webResponse = await app.handle(webRequest);

  response.statusCode = webResponse.status;
  webResponse.headers.forEach((value, key) => {
    response.setHeader(key, value);
  });

  if (!webResponse.body) {
    response.end();
    return;
  }

  const buffer = Buffer.from(await webResponse.arrayBuffer());
  response.end(buffer);
});

server.listen(Number(process.env.PORT ?? 3000));
