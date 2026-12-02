/** Exercises the real agent loop against a stubbed Anthropic client (no network). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { DiagramSpec, ProcessAnalysis, TechnicalDesign, TechProfile, DesignReview } from "../../shared/schemas.js";
import { __setClient, __setMock, AgentError, runAgent, toInputSchema } from "./runAgent.js";

__setMock(false);

type Reply = { stop_reason: string; content: unknown[] };
function stub(replies: Reply[]) {
  const calls: any[] = [];
  const client = {
    beta: {
      messages: {
        stream(params: any) {
          calls.push(structuredClone(params));
          const r = replies.shift();
          if (!r) throw new Error("no more stub replies");
          const listeners: ((b: any) => void)[] = [];
          return {
            on(ev: string, fn: (b: any) => void) {
              if (ev === "contentBlock") listeners.push(fn);
              return this;
            },
            async finalMessage() {
              for (const b of r.content) listeners.forEach((l) => l(b));
              return { ...r, usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 0 }, stop_details: null };
            },
          };
        },
      },
    },
  };
  __setClient(client);
  return calls;
}

const Out = z.object({ answer: z.number() });
const base = {
  agent: "Test",
  system: "sys",
  user: "go",
  schema: Out,
  submitTool: { name: "submit", description: "d" },
  effort: "low" as const,
  mock: () => ({ answer: 0 }),
};
const submit = (id: string, input: unknown) => ({ type: "tool_use", id, name: "submit", input });

test("returns the first submission that passes schema + validator; errors are fed back", async () => {
  const events: string[] = [];
  const calls = stub([
    { stop_reason: "tool_use", content: [{ type: "server_tool_use", id: "s1", name: "web_search", input: { query: "postgres 17 eol" } }, submit("t1", { answer: "nope" })] },
    { stop_reason: "tool_use", content: [submit("t2", { answer: 41 })] },
    { stop_reason: "tool_use", content: [submit("t3", { answer: 42 })] },
  ]);
  const out = await runAgent({ ...base, web: { search: 2, fetch: 2 }, validate: (o) => (o.answer === 42 ? [] : ["answer must be 42"]), emit: (t, m) => events.push(`${t}:${m}`) });
  assert.deepEqual(out, { answer: 42 });
  assert.equal(calls.length, 3);
  // second request carries an is_error tool_result with the zod issue
  const fb1 = calls[1].messages.at(-1).content[0];
  assert.equal(fb1.is_error, true);
  assert.match(fb1.content, /answer/);
  assert.match(calls[2].messages.at(-1).content[0].content, /answer must be 42/);
  // request shape
  const p = calls[0];
  assert.equal(p.model, "claude-opus-5-5");
  assert.deepEqual(p.thinking, { type: "adaptive" });
  assert.deepEqual(p.output_config, { effort: "low" });
  assert.equal(p.fallbacks, "default");
  assert.deepEqual(p.betas, ["server-side-fallback-2026-07-01"]);
  assert.ok(p.tools.some((t: any) => t.type === "web_search_20260209" && t.max_uses === 2));
  assert.ok(p.tools.some((t: any) => t.type === "web_fetch_20260209"));
  assert.equal(p.tools[0].eager_input_streaming, true);
  assert.ok(events.some((e) => e === "search:Searching: postgres 17 eol"));
  assert.ok(events.some((e) => e.startsWith("validation:")));
});

test("pause_turn is resumed by resending without adding a user message", async () => {
  const calls = stub([
    { stop_reason: "pause_turn", content: [{ type: "server_tool_use", id: "s1", name: "web_search", input: { query: "q" } }] },
    { stop_reason: "tool_use", content: [submit("t1", { answer: 1 })] },
  ]);
  await runAgent({ ...base, emit: () => {} });
  assert.equal(calls[1].messages.length, 2);
  assert.equal(calls[1].messages.at(-1).role, "assistant");
});

test("plain-text end_turn gets nudged to call the submit tool", async () => {
  const calls = stub([
    { stop_reason: "end_turn", content: [{ type: "text", text: "here you go" }] },
    { stop_reason: "tool_use", content: [submit("t1", { answer: 1 })] },
  ]);
  await runAgent({ ...base, emit: () => {} });
  assert.match(calls[1].messages.at(-1).content, /Call the submit tool/);
});

test("refusal raises AgentError", async () => {
  stub([{ stop_reason: "refusal", content: [] }]);
  await assert.rejects(runAgent({ ...base, emit: () => {} }), AgentError);
});

test("gives up after max submit attempts with the last errors attached", async () => {
  stub([1, 2, 3].map((i) => ({ stop_reason: "tool_use", content: [submit(`t${i}`, { answer: i })] })));
  await assert.rejects(
    runAgent({ ...base, maxSubmitAttempts: 3, validate: () => ["always wrong"], emit: () => {} }),
    (e: AgentError) => e.lastErrors[0] === "always wrong",
  );
});

test("every agent output schema converts to a JSON-schema tool input", () => {
  for (const s of [ProcessAnalysis, TechProfile, TechnicalDesign, DesignReview, DiagramSpec]) {
    const j = toInputSchema(s) as Record<string, unknown>;
    assert.equal(j.type, "object");
    assert.equal(j.$schema, undefined);
    assert.ok(Array.isArray(j.required) && j.required.length > 0);
  }
});
