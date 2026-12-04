/**
 * Generic agent loop for Buzzin agents (today: the marketplace Fit Assessor).
 *
 * - Server-side web_search / web_fetch tools let the agent research on its own.
 * - The agent finishes by calling a `submit_*` tool whose input schema is the
 *   agent's output schema. The input is validated with Zod and then with the
 *   agent's deterministic validator; any errors are returned to the model as an
 *   error tool_result so it fixes and resubmits.
 * - Streams every turn (large outputs, long research turns) and resumes `pause_turn`.
 */
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";

export type Effort = "low" | "medium" | "high" | "xhigh" | "max";
export type AgentEventType = "start" | "search" | "fetch" | "progress" | "validation" | "done" | "error" | "info";
export type Emit = (type: AgentEventType, message: string) => void;

export const MODEL = process.env.BUZZIN_MODEL ?? "claude-opus-5-5";
export let MOCK = process.env.BUZZIN_MOCK === "1";
/** Test hook. */
export function __setMock(v: boolean) {
  MOCK = v;
}

let _client: Anthropic | null = null;
const client = () => (_client ??= new Anthropic({ maxRetries: 4 }));
/** Test hook: inject a stub client. */
export function __setClient(c: unknown) {
  _client = c as Anthropic;
}

export class AgentError extends Error {
  constructor(
    message: string,
    public readonly lastErrors: string[] = [],
  ) {
    super(message);
  }
}

export interface AgentSpec<T> {
  agent: string;
  system: string;
  user: string;
  schema: z.ZodType<T>;
  submitTool: { name: string; description: string };
  validate?: (output: T) => string[];
  web?: { search: number; fetch: number };
  effort: Effort;
  emit: Emit;
  maxTurns?: number;
  maxSubmitAttempts?: number;
  /** Used when BUZZIN_MOCK=1 so the whole app can be demoed without an API key. */
  mock: () => T | Promise<T>;
}

export function toInputSchema(schema: z.ZodType): Anthropic.Beta.BetaTool.InputSchema {
  const json = z.toJSONSchema(schema) as Record<string, unknown>;
  delete json.$schema;
  return json as Anthropic.Beta.BetaTool.InputSchema;
}

function formatIssues(err: z.ZodError): string[] {
  return err.issues.slice(0, 25).map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function runAgent<T>(spec: AgentSpec<T>): Promise<T> {
  const { emit } = spec;
  emit("start", `${spec.agent} started`);
  if (MOCK) return runMock(spec);

  const submitTool: Anthropic.Beta.BetaTool = {
    name: spec.submitTool.name,
    description: spec.submitTool.description,
    input_schema: toInputSchema(spec.schema),
    eager_input_streaming: true,
  };
  const tools: Anthropic.Beta.BetaToolUnion[] = [submitTool];
  if (spec.web) {
    tools.push({ type: "web_search_20260209", name: "web_search", max_uses: spec.web.search });
    tools.push({ type: "web_fetch_20260209", name: "web_fetch", max_uses: spec.web.fetch });
  }

  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: spec.user }];
  const maxTurns = spec.maxTurns ?? 24;
  const maxSubmits = spec.maxSubmitAttempts ?? 4;
  let submits = 0;
  let nudges = 0;
  let streamRetries = 0;
  let lastErrors: string[] = [];
  const usage = { input: 0, output: 0, cacheRead: 0 };

  for (let turn = 0; turn < maxTurns; turn++) {
    const stream = client().beta.messages.stream({
      model: MODEL,
      max_tokens: 64000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      thinking: { type: "adaptive" },
      output_config: { effort: spec.effort },
      cache_control: { type: "ephemeral" },
      system: [{ type: "text", text: spec.system, cache_control: { type: "ephemeral" } }],
      tools,
      messages,
    });

    stream.on("contentBlock", (block) => {
      if (block.type === "server_tool_use") {
        const input = (block.input ?? {}) as { query?: string; url?: string };
        if (block.name === "web_search" && input.query) emit("search", `Searching: ${input.query}`);
        if (block.name === "web_fetch" && input.url) emit("fetch", `Reading: ${input.url}`);
      }
    });

    let msg: Anthropic.Beta.BetaMessage;
    try {
      msg = await stream.finalMessage();
      streamRetries = 0;
    } catch (err) {
      // Typed API errors (400/401/…) are not retryable here; the SDK already retried 429/5xx.
      if (err instanceof Anthropic.APIError || streamRetries++ >= 2) throw err;
      emit("info", "Connection dropped or tool input unparseable; retrying the turn");
      turn--;
      continue;
    }

    usage.input += msg.usage.input_tokens;
    usage.output += msg.usage.output_tokens;
    usage.cacheRead += msg.usage.cache_read_input_tokens ?? 0;

    if (msg.stop_reason === "refusal") {
      throw new AgentError(`${spec.agent}: the model declined this request (${msg.stop_details?.category ?? "unspecified"}).`);
    }
    messages.push({ role: "assistant", content: msg.content });

    if (msg.stop_reason === "pause_turn") continue; // server-side research loop paused; resend to resume

    const toolUses = msg.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
    if (toolUses.length === 0) {
      if (msg.stop_reason === "max_tokens") throw new AgentError(`${spec.agent}: output exceeded max_tokens.`);
      if (nudges++ >= 2) throw new AgentError(`${spec.agent} finished without calling ${spec.submitTool.name}.`);
      messages.push({
        role: "user",
        content: `Call the ${spec.submitTool.name} tool now with your complete result. Do not reply with plain text.`,
      });
      continue;
    }
    if (msg.stop_reason === "max_tokens") {
      throw new AgentError(`${spec.agent}: tool input truncated at max_tokens.`);
    }

    const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
    let accepted: T | undefined;
    for (const tu of toolUses) {
      if (tu.name !== spec.submitTool.name) {
        results.push({ type: "tool_result", tool_use_id: tu.id, is_error: true, content: `Unknown tool "${tu.name}".` });
        continue;
      }
      submits++;
      const parsed = spec.schema.safeParse(tu.input);
      let errors: string[] = [];
      if (!parsed.success) errors = ["Schema validation failed:", ...formatIssues(parsed.error)];
      else errors = spec.validate?.(parsed.data) ?? [];

      if (errors.length === 0 && parsed.success) {
        accepted = parsed.data;
        results.push({ type: "tool_result", tool_use_id: tu.id, content: "Accepted." });
      } else {
        lastErrors = errors;
        emit("validation", `Submission ${submits} rejected: ${errors.length} issue(s) — ${errors.slice(0, 2).join(" ")}`);
        results.push({
          type: "tool_result",
          tool_use_id: tu.id,
          is_error: true,
          content: `Rejected. Fix ALL of these issues and call ${spec.submitTool.name} again with the complete corrected result:\n- ${errors.join("\n- ")}`,
        });
      }
    }

    if (accepted !== undefined) {
      emit(
        "done",
        `${spec.agent} finished · ${turn + 1} turn(s) · ${usage.input.toLocaleString()} in / ${usage.output.toLocaleString()} out tokens (${usage.cacheRead.toLocaleString()} cached)`,
      );
      return accepted;
    }
    if (submits >= maxSubmits) {
      throw new AgentError(`${spec.agent}: output still invalid after ${submits} attempts.`, lastErrors);
    }
    messages.push({ role: "user", content: results });
  }
  throw new AgentError(`${spec.agent}: exceeded ${maxTurns} turns without a valid result.`, lastErrors);
}

async function runMock<T>(spec: AgentSpec<T>): Promise<T> {
  const fast = process.env.BUZZIN_MOCK_FAST === "1";
  const pause = (ms: number) => (fast ? Promise.resolve() : sleep(ms));
  await pause(400);
  if (spec.web) {
    emit(spec, "search", `Searching (demo): ${spec.agent.replace(/^.*?: /, "")} documentation`);
    await pause(500);
    emit(spec, "fetch", "Reading (demo): official release notes");
    await pause(500);
  }
  emit(spec, "progress", "Drafting result (demo mode — no model call)");
  await pause(600);
  const out = spec.schema.parse(await spec.mock());
  const errors = spec.validate?.(out) ?? [];
  if (errors.length) throw new AgentError(`${spec.agent}: demo fixture failed validation`, errors);
  spec.emit("done", `${spec.agent} finished (demo mode)`);
  return out;
}

function emit<T>(spec: AgentSpec<T>, type: AgentEventType, message: string) {
  spec.emit(type, message);
}
