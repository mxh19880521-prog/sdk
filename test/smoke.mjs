// Live smoke test — calls the real IPIPAI API for every SDK method.
// Run: node test/smoke.mjs
import { IPIPAI, IPIPAIError } from '../src/index.js';

const client = new IPIPAI();
let pass = 0;
let fail = 0;

function ok(name, cond, extra = '') {
  if (cond) { pass++; console.log(`  PASS ${name}${extra ? ' — ' + extra : ''}`); }
  else { fail++; console.log(`  FAIL ${name}${extra ? ' — ' + extra : ''}`); }
}

console.log('== @ipipai/sdk live smoke test ==\n');

// 1. analyze
try {
  const r = await client.analyze('8.8.8.8');
  ok('analyze() returns ipai_score', typeof r.ipai_score === 'number', `score=${r.ipai_score} grade=${r.grade}`);
  ok('analyze() grade matches helper', IPIPAI.gradeScore(r.ipai_score) === r.grade);
  ok('analyze() has 5 score dimensions', r.score_dimensions
    && ['purity', 'ai_availability', 'network_quality', 'stability', 'security']
      .every(k => typeof r.score_dimensions[k] === 'number'));
  ok('analyze() identity.country', r.identity && r.identity.country === 'United States');
  ok('analyze() risk.score', r.risk && typeof r.risk.score === 'number', `risk=${r.risk.score}`);
} catch (e) { ok('analyze()', false, e.message); }

// 2. detect
try {
  const r = await client.detect('8.8.8.8');
  ok('detect() returns country', r.country === '美国' || r.countryEn === 'United States');
  ok('detect() returns ISP', typeof r.isp === 'string' && r.isp.length > 0, r.isp);
} catch (e) { ok('detect()', false, e.message); }

// 3. myIp
try {
  const ip = await client.myIp();
  ok('myIp() returns an IP', typeof ip === 'string' && ip.length > 3, ip);
} catch (e) { ok('myIp()', false, e.message); }

// 4. lookupLocation
try {
  const r = await client.lookupLocation('1.1.1.1');
  const city = r.city || r.location?.city;
  ok('lookupLocation() returns a city', typeof city === 'string', `city=${city}`);
} catch (e) { ok('lookupLocation()', false, e.message); }

// 5. scoreNode
try {
  const r = await client.scoreNode('8.8.8.8');
  ok('scoreNode() returns something', r !== null && r !== undefined, JSON.stringify(r).slice(0, 120));
} catch (e) { ok('scoreNode()', false, e.message); }

// 6. checkService
try {
  const r = await client.checkService('8.8.8.8', 'chatgpt');
  ok('checkService() returns something', r !== null && r !== undefined, JSON.stringify(r).slice(0, 120));
} catch (e) { ok('checkService()', false, e.message); }

// 7. resolveDns
try {
  const r = await client.resolveDns('example.com');
  const s = JSON.stringify(r);
  ok('resolveDns() returns records', s.includes('93.184.216.34') || s.includes('example.com'), s.slice(0, 150));
} catch (e) { ok('resolveDns()', false, e.message); }

// MCP generic
try {
  const tools = await client.listTools();
  ok('listTools() returns 12 tools', Array.isArray(tools) && tools.length === 12, `n=${tools.length}`);
  ok('listTools() includes score_ip_node', tools.some(t => t.name === 'score_ip_node'));
} catch (e) { ok('listTools()', false, e.message); }

try {
  const r = await client.callTool('ping_host', { target: '8.8.8.8' });
  ok('callTool(ping_host) returns something', r !== null && r !== undefined, JSON.stringify(r).slice(0, 120));
} catch (e) { ok('callTool(ping_host)', false, e.message); }

// Error handling
try {
  await client.analyze('not-an-ip');
  ok('analyze(bad ip) throws', false, 'did not throw');
} catch (e) {
  ok('analyze(bad ip) throws IPIPAIError', e instanceof IPIPAIError, e.message);
}

console.log(`\n== ${pass} passed, ${fail} failed ==`);
process.exit(fail ? 1 : 0);
