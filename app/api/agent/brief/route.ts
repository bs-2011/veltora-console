// Optional LLM layer: rewrites the agent's deterministic brief into a sharper
// situation report. The LLM never produces numbers — it only rewrites them.
// Without ANTHROPIC_API_KEY the client keeps the deterministic brief.

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return Response.json({ mode: "deterministic" });

  let body: { brief?: string[]; actions?: unknown[] };
  try {
    body = await req.json();
  } catch {
    return Response.json({ mode: "deterministic" });
  }
  if (!Array.isArray(body.brief) || !body.brief.length) return Response.json({ mode: "deterministic" });

  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: "claude-sonnet-5",
        max_tokens: 700,
        system:
          "You are the operations agent of Veltora Console, a predictive-intelligence platform for Indian data centres. " +
          "Rewrite the provided deterministic brief as a crisp NOC situation report: 3-5 short paragraphs, plain language, " +
          "decisive tone. Keep EVERY number, site id, probability and date exactly as given — never invent or alter figures. " +
          "Return only the paragraphs separated by blank lines.",
        messages: [
          { role: "user", content: JSON.stringify({ brief: body.brief, topActions: body.actions ?? [] }) },
        ],
      }),
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) return Response.json({ mode: "deterministic" });
    const data = (await res.json()) as { content?: { type: string; text?: string }[] };
    const text = data.content?.find((c) => c.type === "text")?.text ?? "";
    const paras = text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
    if (!paras.length) return Response.json({ mode: "deterministic" });
    return Response.json({ mode: "llm", brief: paras });
  } catch {
    return Response.json({ mode: "deterministic" });
  }
}
