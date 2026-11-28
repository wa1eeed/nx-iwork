// Two mock providers shaped like the real adapters (Anthropic + Vertex/Gemini).
// They are DETERMINISTIC and OFFLINE: they script the same tool-using
// conversation so the identical scenario runs on "Claude" and on "Gemini",
// and they report provider-specific token usage so step 9 (usage reporting) is
// exercised per provider. One provider can be told to fail transiently on its
// first call, to drive step 12 (recovery).

import type {
  AiCompletion,
  AiCompletionRequest,
  AiMessage,
  LlmProvider,
} from "./ports";

export class TransientProviderError extends Error {
  constructor(msg: string) {
    super(msg);
    this.name = "TransientProviderError";
  }
}

function hasToolResult(messages: AiMessage[], toolName: string): boolean {
  return messages.some((m) => m.role === "tool" && m.name === toolName);
}

interface MockOptions {
  id: string;
  /** rough token weights so the two providers report different numbers */
  inPerMsg: number;
  outPerTurn: number;
  /** fail with a transient error on the first N complete() calls */
  failFirstN?: number;
}

/**
 * Scripts: (1) create_record  -> (2) query_records [verify]  -> (3) final answer
 * (structured if a responseSchema was requested).
 */
export function makeMockProvider(opts: MockOptions): LlmProvider {
  let calls = 0;
  const model = `${opts.id}-mock-1`;

  return {
    id: opts.id,
    async complete(req: AiCompletionRequest): Promise<AiCompletion> {
      calls += 1;
      if (opts.failFirstN && calls <= opts.failFirstN) {
        throw new TransientProviderError(
          `[${opts.id}] simulated 503 (overloaded) on call #${calls}`,
        );
      }

      const inputTokens = opts.inPerMsg * req.messages.length + 20;
      const usage = { inputTokens, outputTokens: opts.outPerTurn };

      const didCreate = hasToolResult(req.messages, "create_record");
      const didVerify = hasToolResult(req.messages, "query_records");

      // Turn 1 — ask to create the business record.
      if (!didCreate) {
        return {
          text: "سأنشئ السجل المطلوب الآن.",
          toolCalls: [
            {
              id: `${opts.id}-tc-create`,
              name: "create_record",
              args: {
                type: "lead",
                values: JSON.stringify({ name: "عميل اختبار", source: "poc" }),
              },
            },
          ],
          needsTools: true,
          usage,
          model,
        };
      }

      // Turn 2 — verify it exists.
      if (didCreate && !didVerify) {
        return {
          text: "تم الإنشاء، سأتحقق من وجوده.",
          toolCalls: [
            {
              id: `${opts.id}-tc-verify`,
              name: "query_records",
              args: { type: "lead", query: "عميل اختبار" },
            },
          ],
          needsTools: true,
          usage,
          model,
        };
      }

      // Turn 3 — final answer (structured when asked).
      const structured = req.responseSchema
        ? { status: "done", recordType: "lead", verified: true }
        : undefined;
      return {
        text: "أنشأتُ السجل وتحقّقت من وجوده بنجاح.",
        toolCalls: [],
        needsTools: false,
        usage,
        model,
        structured,
      };
    },
  };
}
