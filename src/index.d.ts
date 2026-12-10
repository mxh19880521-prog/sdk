/**
 * @ipipai/sdk — Official JavaScript/TypeScript SDK for IPIPAI.
 * Type definitions.
 */

export class IPIPAIError extends Error {
  status?: number;
  body?: unknown;
  constructor(message: string, status?: number, body?: unknown);
}

export interface IPIPAIClientOptions {
  /** Optional API key for paid endpoints (sent as `Authorization: Bearer <key>`). */
  apiKey?: string;
  /** Override the API base URL (default https://ipipai.com). */
  baseUrl?: string;
  /** Request timeout in ms (default 30000). */
  timeoutMs?: number;
  /** Custom fetch implementation (for tests / edge runtimes). */
  fetch?: typeof fetch;
}

export interface AnalyzeOptions {
  /** Also check AI service access. */
  checkServices?: boolean;
  /** Proxy node URI, for streaming checks. */
  node?: string;
}

/** Five score dimensions returned by analyze(). */
export interface ScoreDimensions {
  /** Purity: how clean / residential-like the IP is. */
  purity: number;
  /** AI service availability. */
  ai_availability: number;
  /** Network quality (speed / latency). */
  network_quality: number;
  /** Stability. */
  stability: number;
  /** Security (not a proxy / Tor / hosting). */
  security: number;
}

export interface AnalyzeResult {
  /** Overall quality score, 0-100. */
  ipai_score: number;
  /** Grade letter, A+ to D. */
  grade: string;
  identity: Record<string, unknown>;
  risk: Record<string, unknown>;
  ai?: Record<string, unknown>;
  streaming?: Record<string, unknown>;
  network?: Record<string, unknown>;
  score_dimensions: ScoreDimensions;
  recommendation?: string;
  report_url?: string;
  [key: string]: unknown;
}

export interface McpTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  [key: string]: unknown;
}

export class IPIPAI {
  constructor(options?: IPIPAIClientOptions);

  /**
   * Full IP analysis — ipai_score (0-100), grade (A+ to D), identity,
   * risk, network quality, and the five score dimensions.
   */
  analyze(ip: string, options?: AnalyzeOptions): Promise<AnalyzeResult>;

  /** IP detection — geolocation, ISP/ASN, IP type, risk conclusion. Free. */
  detect(ip: string): Promise<Record<string, unknown>>;

  /** Your own public IP address, as seen by the IPIPAI server. */
  myIp(): Promise<string>;

  /** Quick IP geolocation (country, region, city, coordinates, timezone, ASN/ISP). */
  lookupLocation(ip: string): Promise<Record<string, unknown>>;

  /** Score an IP / proxy node (0-100) for AI and streaming use. */
  scoreNode(ip: string): Promise<Record<string, unknown>>;

  /** Check whether an IP can access a service (e.g. 'chatgpt', 'claude', 'netflix'). */
  checkService(ip: string, service: string): Promise<Record<string, unknown>>;

  /** Resolve a domain to its A (IPv4) and AAAA (IPv6) records. */
  resolveDns(domain: string): Promise<Record<string, unknown>>;

  /** List all 12 MCP tools with descriptions and input schemas. */
  listTools(): Promise<McpTool[]>;

  /** Call any MCP tool by name. See listTools() for names and schemas. */
  callTool(name: string, args?: Record<string, unknown>): Promise<unknown>;

  /** Grade letter for an ipai_score (0-100). Mirrors the server's grading. */
  static gradeScore(score: number): string;
}

export default IPIPAI;
