/**
 * @ipipai/sdk — Official JavaScript SDK for IPIPAI.
 *
 * IP intelligence, risk scoring, and AI service access checks.
 * Wraps the IPIPAI REST API (https://ipipai.com/api) and the MCP server
 * (https://ipipai.com/mcp-9f3k7x, Model Context Protocol, JSON-RPC 2.0).
 *
 * No API key is needed for the free endpoints. Pass `apiKey` for the
 * paid /api/v1 endpoints (sent as `Authorization: Bearer <key>`).
 *
 * @example
 * import { IPIPAI } from '@ipipai/sdk';
 * const client = new IPIPAI();
 * const result = await client.analyze('8.8.8.8');
 * console.log(result.ipai_score, result.grade); // 83 'A'
 */

const DEFAULT_BASE_URL = 'https://ipipai.com';
const DEFAULT_TIMEOUT_MS = 30000;

/** Error thrown when the IPIPAI API returns an error or the request fails. */
class IPIPAIError extends Error {
  /**
   * @param {string} message
   * @param {number} [status] HTTP status code, if any.
   * @param {unknown} [body] Parsed response body, if any.
   */
  constructor(message, status, body) {
    super(message);
    this.name = 'IPIPAIError';
    this.status = status;
    this.body = body;
  }
}

/**
 * Very small IPv4/IPv6 sanity check. The server is the authority;
 * this only catches obvious typos before a network round trip.
 * @param {string} ip
 */
function assertIp(ip) {
  if (typeof ip !== 'string' || !ip.trim()) {
    throw new IPIPAIError('ip is required (a non-empty string)');
  }
  const v4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
  const v6 = /^[0-9a-fA-F:]+$/;
  if (!v4.test(ip.trim()) && !v6.test(ip.trim())) {
    throw new IPIPAIError(`invalid IP address: ${ip}`);
  }
}

/**
 * @typedef {Object} IPIPAIClientOptions
 * @property {string} [apiKey] Optional API key for paid endpoints.
 * @property {string} [baseUrl] Override the API base URL (default https://ipipai.com).
 * @property {number} [timeoutMs] Request timeout in ms (default 30000).
 * @property {typeof fetch} [fetch] Custom fetch implementation (for tests / edge runtimes).
 */

class IPIPAI {
  /**
   * @param {IPIPAIClientOptions} [options]
   */
  constructor(options = {}) {
    this.baseUrl = (options.baseUrl || DEFAULT_BASE_URL).replace(/\/$/, '');
    this.apiKey = options.apiKey || '';
    this.timeoutMs = options.timeoutMs || DEFAULT_TIMEOUT_MS;
    this._fetch = options.fetch || globalThis.fetch;
    if (typeof this._fetch !== 'function') {
      throw new IPIPAIError('fetch is not available in this environment; pass a fetch implementation in options.fetch');
    }
    this._mcpId = 0;
  }

  /**
   * Low-level request helper.
   * @private
   */
  async _request(path, { method = 'GET', body = null, headers = {} } = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await this._fetch(this.baseUrl + path, {
        method,
        headers: {
          Accept: 'application/json',
          ...(body ? { 'Content-Type': 'application/json' } : {}),
          ...(this.apiKey ? { Authorization: `Bearer ${this.apiKey}` } : {}),
          ...headers,
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: controller.signal,
      });
      const text = await res.text();
      let data;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        data = text;
      }
      if (!res.ok) {
        const msg = (data && data.error) || (data && data.message) || `HTTP ${res.status}`;
        throw new IPIPAIError(typeof msg === 'string' ? msg : JSON.stringify(msg), res.status, data);
      }
      return data;
    } catch (err) {
      if (err instanceof IPIPAIError) throw err;
      if (err && err.name === 'AbortError') {
        throw new IPIPAIError(`request timed out after ${this.timeoutMs}ms: ${method} ${path}`);
      }
      throw new IPIPAIError(`${method} ${path} failed: ${err.message || err}`);
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Low-level MCP (JSON-RPC 2.0) call. The MCP endpoint may answer with
   * plain JSON or with a Server-Sent Events stream; both are handled.
   * @private
   */
  async _mcp(method, params = {}) {
    const id = ++this._mcpId;
    const payload = { jsonrpc: '2.0', id, method, params };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    let text;
    try {
      const res = await this._fetch(`${this.baseUrl}/mcp-9f3k7x`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          ...(this.apiKey ? { Authorization: `Bearer ${this.apiKey}` } : {}),
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      text = await res.text();
      if (!res.ok) {
        throw new IPIPAIError(`MCP ${method} failed: HTTP ${res.status}`, res.status, text);
      }
    } catch (err) {
      if (err instanceof IPIPAIError) throw err;
      if (err && err.name === 'AbortError') {
        throw new IPIPAIError(`MCP ${method} timed out after ${this.timeoutMs}ms`);
      }
      throw new IPIPAIError(`MCP ${method} failed: ${err.message || err}`);
    } finally {
      clearTimeout(timer);
    }
    // SSE framing: take the last `data: {...}` line.
    const dataLines = text.split('\n').filter((l) => l.startsWith('data:'));
    const jsonText = dataLines.length
      ? dataLines[dataLines.length - 1].slice(5).trim()
      : text.trim();
    let parsed;
    try {
      parsed = JSON.parse(jsonText);
    } catch {
      throw new IPIPAIError(`MCP ${method} returned a non-JSON response`);
    }
    if (parsed.error) {
      throw new IPIPAIError(
        `MCP ${method} error: ${parsed.error.message || JSON.stringify(parsed.error)}`,
        undefined,
        parsed.error
      );
    }
    return parsed.result;
  }

  /**
   * Parse an MCP tools/call result into its structured payload when the
   * server returned one, otherwise return the human-readable text.
   * @private
   */
  _unwrapToolResult(result) {
    if (!result || !Array.isArray(result.content)) return result;
    if (result.isError) {
      const msg = result.content.map((c) => c.text || '').join(' ').trim();
      throw new IPIPAIError(msg || 'MCP tool returned an error');
    }
    const structured = result.structuredContent;
    if (structured !== undefined) return structured;
    const textPart = result.content.find((c) => c.type === 'text');
    if (textPart) {
      try {
        return JSON.parse(textPart.text);
      } catch {
        return textPart.text;
      }
    }
    return result;
  }

  // ------------------------------------------------------------------
  // Core: 7 API methods
  // ------------------------------------------------------------------

  /**
   * Full IP analysis — the flagship call.
   * Returns `ipai_score` (0-100) and `grade` (A+ to D), identity
   * (geolocation, ASN, ISP, native/broadcast flags), risk (score, level,
   * proxy/Tor/hosting flags), network quality, and the five score
   * dimensions: purity, ai_availability, network_quality, stability,
   * security.
   *
   * @param {string} ip IPv4 or IPv6 address.
   * @param {Object} [options]
   * @param {boolean} [options.checkServices] Also check AI service access.
   * @param {string} [options.node] Proxy node URI, for streaming checks.
   * @returns {Promise<Object>} Full analysis object.
   * @example
   * const r = await client.analyze('8.8.8.8');
   * // { ipai_score: 83, grade: 'A', identity: {...}, risk: {...},
   * //   score_dimensions: { purity, ai_availability, network_quality,
   * //                     stability, security }, recommendation: '...' }
   */
  async analyze(ip, options = {}) {
    assertIp(ip);
    const body = { ip: ip.trim() };
    if (options.checkServices !== undefined) body.check_services = options.checkServices;
    if (options.node) body.node = options.node;
    return this._request('/api/v2/analyze', { method: 'POST', body });
  }

  /**
   * IP detection — geolocation, ISP/ASN, IP type, and risk conclusion
   * in one call. Free, no API key required.
   *
   * @param {string} ip IPv4 or IPv6 address.
   * @returns {Promise<Object>} Detection result (country, city, ISP, ASN,
   *   risk score and level, native/broadcast flags, and more).
   */
  async detect(ip) {
    assertIp(ip);
    return this._request(`/api/detect/${encodeURIComponent(ip.trim())}`);
  }

  /**
   * Your own public IP address, as seen by the IPIPAI server.
   * @returns {Promise<string>} IP address string.
   */
  async myIp() {
    const data = await this._request('/api/myip');
    if (data && typeof data.ip === 'string') return data.ip;
    if (typeof data === 'string') return data;
    throw new IPIPAIError('unexpected /api/myip response', undefined, data);
  }

  /**
   * Quick IP geolocation (country, region, city, coordinates, timezone,
   * ASN/ISP). Backed by ipwho.is; no registration or API key needed.
   *
   * @param {string} ip IPv4 or IPv6 address.
   * @returns {Promise<Object>} Location object.
   */
  async lookupLocation(ip) {
    assertIp(ip);
    const result = await this._mcp('tools/call', {
      name: 'lookup_ip_location',
      arguments: { ip: ip.trim() },
    });
    return this._unwrapToolResult(result);
  }

  /**
   * Score an IP / proxy node (0-100) for AI and streaming use:
   * purity, speed, stability, and service access, with a recommendation.
   *
   * @param {string} ip IPv4 or IPv6 address (or node URI).
   * @returns {Promise<Object>} Score object.
   */
  async scoreNode(ip) {
    assertIp(ip);
    const result = await this._mcp('tools/call', {
      name: 'score_ip_node',
      arguments: { ip: ip.trim() },
    });
    return this._unwrapToolResult(result);
  }

  /**
   * Check whether an IP can access a given AI / streaming service
   * (for example `chatgpt`, `claude`, `netflix`).
   *
   * @param {string} ip IPv4 or IPv6 address.
   * @param {string} service Service name, e.g. 'chatgpt', 'claude', 'netflix'.
   * @returns {Promise<Object>} Access result.
   */
  async checkService(ip, service) {
    assertIp(ip);
    if (!service || typeof service !== 'string') {
      throw new IPIPAIError('service is required (e.g. "chatgpt", "claude", "netflix")');
    }
    const result = await this._mcp('tools/call', {
      name: 'check_service_access',
      arguments: { ip: ip.trim(), service: service.trim() },
    });
    return this._unwrapToolResult(result);
  }

  /**
   * Resolve a domain name to its A (IPv4) and AAAA (IPv6) records.
   *
   * @param {string} domain Domain name, e.g. 'example.com'.
   * @returns {Promise<Object>} DNS records.
   */
  async resolveDns(domain) {
    if (!domain || typeof domain !== 'string') {
      throw new IPIPAIError('domain is required (e.g. "example.com")');
    }
    const result = await this._mcp('tools/call', {
      name: 'resolve_dns',
      arguments: { domain: domain.trim() },
    });
    return this._unwrapToolResult(result);
  }

  // ------------------------------------------------------------------
  // MCP: full access to all 12 tools
  // ------------------------------------------------------------------

  /**
   * List all tools the MCP server offers (12 tools), with their
   * descriptions and input schemas. The model-facing discovery call.
   * @returns {Promise<Array>} Tool list.
   */
  async listTools() {
    const result = await this._mcp('tools/list', {});
    return result.tools || result;
  }

  /**
   * Call any MCP tool by name with arguments. Use {@link listTools} to
   * discover the available tools and their schemas.
   *
   * @param {string} name Tool name, e.g. 'lookup_ip', 'ping_host', 'trace_route'.
   * @param {Object} [args] Tool arguments.
   * @returns {Promise<unknown>} Structured result, or text if the tool returns text.
   */
  async callTool(name, args = {}) {
    if (!name || typeof name !== 'string') {
      throw new IPIPAIError('tool name is required (see listTools())');
    }
    const result = await this._mcp('tools/call', { name, arguments: args });
    return this._unwrapToolResult(result);
  }

  // ------------------------------------------------------------------
  // Helpers
  // ------------------------------------------------------------------

  /**
   * Grade letter for an ipai_score (0-100). Mirrors the server's grading.
   * @param {number} score 0-100.
   * @returns {string} Grade from 'A+' to 'D'.
   */
  static gradeScore(score) {
    if (score >= 90) return 'A+';
    if (score >= 80) return 'A';
    if (score >= 70) return 'B';
    if (score >= 60) return 'C';
    return 'D';
  }
}

module.exports = { IPIPAI, IPIPAIError };
module.exports.default = IPIPAI;
