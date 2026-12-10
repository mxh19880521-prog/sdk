/**
 * @ipipai/sdk — ESM entry.
 * The implementation lives in ./core.cjs (single source of truth);
 * this file re-exports it for `import` users.
 */
import core from './core.cjs';

export const IPIPAI = core.IPIPAI;
export const IPIPAIError = core.IPIPAIError;
export default core.IPIPAI;
