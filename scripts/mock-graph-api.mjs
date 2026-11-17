#!/usr/bin/env node
/* eslint-disable no-console */
/**
 * Local mock of the WhatsApp Cloud API (Graph) message endpoint. Lets you
 * exercise outbound sending + status tracking with zero Meta credentials
 * and zero cost. Point GRAPH_API_BASE_URL at http://localhost:4000 and give
 * the demo tenant any fake access token via scripts/set-channel-credentials.ts.
 *
 * Usage: node scripts/mock-graph-api.mjs [port=4000]
 */
import { createServer } from 'node:http';

const port = Number(process.argv[2] ?? 4000);
let sentCount = 0;

createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const body = Buffer.concat(chunks).toString('utf8');
    console.log(`${req.method} ${req.url}`);
    if (body) console.log(`  payload: ${body.slice(0, 200).replaceAll('\n', ' ')}`);

    if (req.method === 'POST' && /\/messages$/.test(req.url)) {
      sentCount += 1;
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          messaging_product: 'whatsapp',
          contacts: [{ input: '971501234567', wa_id: '971501234567' }],
          messages: [{ id: `wamid.mock-${sentCount}`, message_status: 'accepted' }],
        }),
      );
      return;
    }

    res.writeHead(404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: { code: 0, message: 'mock: not found' } }));
  });
}).listen(port, () => {
  console.log(`mock Graph API listening on http://localhost:${port}`);
});
