# @ipipai/sdk

Official JavaScript / TypeScript SDK for **IPIPAI** — IP intelligence, risk scoring, and AI service access checks.

It wraps the IPIPAI REST API and the MCP server (Model Context Protocol, JSON-RPC 2.0), so AI agents and programs can query the same IP intelligence that powers [ipipai.com](https://ipipai.com).

- **No API key needed** for the free endpoints.
- **One call, full picture**: `analyze()` returns an `ipai_score` (0–100), a grade (A+ to D), identity, risk, network quality, and the five score dimensions.
- **MCP built in**: `listTools()` / `callTool()` expose all 12 MCP tools.

## Install

```bash
npm install @ipipai/sdk
```

Requires Node.js 18 or later (uses the global `fetch`).

## Quick start

```js
import { IPIPAI } from '@ipipai/sdk';

const client = new IPIPAI();

// Full analysis: score, grade, identity, risk, five dimensions.
const result = await client.analyze('8.8.8.8');
console.log(result.ipai_score, result.grade); // 83 'A'
console.log(result.score_dimensions);
// { purity: 30, ai_availability: 12, network_quality: 20,
//   stability: 12, security: 9 }
console.log(result.recommendation);
// 'Good — suitable for most AI and streaming use'
```

With an API key (paid endpoints only — free endpoints ignore it):

```js
const client = new IPIPAI({ apiKey: 'your-api-key' });
```

## API

Seven core methods, plus full MCP access.

| Method | What it does | Endpoint |
|---|---|---|
| `analyze(ip, options?)` | Full analysis: `ipai_score`, grade, identity, risk, network, five score dimensions | `POST /api/v2/analyze` |
| `detect(ip)` | Geolocation, ISP/ASN, IP type, risk conclusion | `GET /api/detect/<ip>` |
| `myIp()` | Your own public IP, as seen by the server | `GET /api/myip` |
| `lookupLocation(ip)` | Quick geolocation (country, city, coords, timezone, ASN/ISP) | MCP `lookup_ip_location` |
| `scoreNode(ip)` | Score an IP / proxy node 0–100 for AI and streaming use | MCP `score_ip_node` |
| `checkService(ip, service)` | Can this IP access `chatgpt`, `claude`, `netflix`, …? | MCP `check_service_access` |
| `resolveDns(domain)` | A / AAAA records for a domain | MCP `resolve_dns` |
| `listTools()` | List all 12 MCP tools with schemas | MCP `tools/list` |
| `callTool(name, args?)` | Call any MCP tool by name | MCP `tools/call` |

### `analyze()` — the flagship call

```js
const r = await client.analyze('8.8.8.8');
// {
//   ipai_score: 83,
//   grade: 'A',
//   identity: {
//     ip: '8.8.8.8', asn: 'AS15169 Google LLC',
//     country: 'United States', region: 'California',
//     city: 'Mountain View', lat: 37.386051, lon: -122.083847,
//     isp: 'Google LLC', org: 'Google LLC',
//     category: 'Public DNS Service', native: true, broadcast: false, ...
//   },
//   risk: { score: 12, level: 'Very Safe',
//           proxy: false, tor: false, hosting: true, ... },
//   network: { speed_mbps: null, latency_ms: null, stability: 'high' },
//   score_dimensions: {
//     purity: 30, ai_availability: 12, network_quality: 20,
//     stability: 12, security: 9
//   },
//   recommendation: 'Good — suitable for most AI and streaming use',
//   report_url: 'https://ipipai.com/ip/8.8.8.8'
// }
```

The five score dimensions are the **five-dimensional scoring model**:

| Dimension | Meaning |
|---|---|
| `purity` | How clean / residential-like the IP is |
| `ai_availability` | AI service availability |
| `network_quality` | Network quality (speed / latency) |
| `stability` | Stability |
| `security` | Security (not a proxy / Tor / hosting) |

`IPIPAI.gradeScore(score)` maps a 0–100 score to a grade letter (A+ to D), mirroring the server's grading.

### MCP tools

```js
// Discover tools (12 tools, with input schemas).
const tools = await client.listTools();
console.log(tools.map(t => t.name));
// ['lookup_ip', 'check_ip_reputation', 'check_service_access',
//  'rate_ip_node', 'score_ip_node', 'lookup_ip_location',
//  'resolve_dns', 'ping_host', 'trace_route',
//  'lookup_domain_whois', 'lookup_mac_vendor',
//  'check_website_availability']

// Call any tool directly.
const ping = await client.callTool('ping_host', { target: '8.8.8.8' });
const route = await client.callTool('trace_route', { target: '8.8.8.8' });
```

Or use the MCP server directly from an AI client (Claude, Cursor, …) — no SDK needed:

```json
{
  "mcpServers": {
    "ipipai": {
      "url": "https://ipipai.com/mcp-9f3k7x",
      "transport": "streamable-http"
    }
  }
}
```

See [MCP docs](https://ipipai.com/mcp-docs.html) for the full tool list.

## Errors

All failures throw `IPIPAIError` (with `.status` and `.body` when the server answered):

```js
import { IPIPAI, IPIPAIError } from '@ipipai/sdk';

try {
  await client.analyze('not-an-ip');
} catch (err) {
  if (err instanceof IPIPAIError) {
    console.error(err.message, err.status);
  }
}
```

## Links

- Website: <https://ipipai.com>
- MCP docs: <https://ipipai.com/mcp-docs.html>
- API docs: <https://ipipai.com/api-docs.html>
- LLM docs: <https://ipipai.com/llms.txt>

## License

MIT
