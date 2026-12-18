import { describe, expect, test } from "bun:test";
import {
  defaultFollowUp,
  explainBearingSubstitute,
  extractInventoryRows,
  extractRequestDraft,
  normalizeInventoryRows,
  normalizeRequestDraft,
} from "../src/lib/ai";

const jsonResponse = (obj: unknown) =>
  new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }] }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

describe("V2 request draft normalisation", () => {
  test("maps Gemini fields to the fixed request shape", () => {
    const d = normalizeRequestDraft({
      title: "Deep groove ball bearing",
      partNumber: "6205-2RS",
      brand: "SKF",
      size: "25×52×15 mm",
      quantity: 2,
      urgency: "line_down",
      description: "Conveyor drive bearing",
      transcript: "SKF 6205 do piece chahiye, line band hai",
      uncertain: [],
      followUpQuestion: "",
    });
    expect(d.title).toBe("Deep groove ball bearing");
    expect(d.rawPartNumber).toBe("6205-2RS");
    expect(d.brandText).toBe("SKF");
    expect(d.size).toBe("25×52×15 mm");
    expect(d.quantity).toBe(2);
    expect(d.urgency).toBe("line_down");
    expect(d.uncertain).toEqual([]);
    expect(d.followUpQuestion).toBeNull();
  });

  test("clamps bad values and asks for missing details", () => {
    const d = normalizeRequestDraft({ title: "Bearing", quantity: 0, urgency: "asap", uncertain: ["partNumber", "bogus"] });
    expect(d.quantity).toBe(1);
    expect(d.urgency).toBe("urgent");
    expect(d.uncertain).toContain("quantity");
    expect(d.uncertain).toContain("urgency");
    expect(d.uncertain).not.toContain("bogus");
    expect(d.followUpQuestion).toContain("part number");
    expect(defaultFollowUp([])).toBeNull();
  });

  test("sends image + audio inline to Gemini and parses the bearing-box test case", async () => {
    let captured: any = null;
    const fakeFetch = (async (url: string, init: RequestInit) => {
      captured = { url, body: JSON.parse(String(init.body)) };
      return jsonResponse({
        title: "Ball bearing",
        partNumber: "6205-2RS",
        brand: "SKF",
        size: "25×52×15",
        quantity: 2,
        urgency: "line_down",
        description: "",
        transcript: "मुझे SKF 6205 bearing दो पीस चाहिए, urgent",
        uncertain: [],
        followUpQuestion: "",
      });
    }) as unknown as typeof fetch;

    const draft = await extractRequestDraft({
      image: { mimeType: "image/jpeg", data: new Uint8Array([0xff, 0xd8, 0xff]) },
      audio: { mimeType: "audio/mp4", data: new Uint8Array([1, 2, 3]) },
      opts: { apiKey: "test-key", model: "gemini-test", baseUrl: "http://gemini.test/v1beta", fetchImpl: fakeFetch },
    });
    expect(captured.url).toBe("http://gemini.test/v1beta/models/gemini-test:generateContent");
    expect(captured.body.generationConfig.responseMimeType).toBe("application/json");
    const parts = captured.body.contents[0].parts;
    expect(parts[0].text).toBeTruthy();
    expect(parts.filter((p: any) => p.inline_data).map((p: any) => p.inline_data.mime_type)).toEqual(["image/jpeg", "audio/mp4"]);
    expect(draft.rawPartNumber).toBe("6205-2RS");
    expect(draft.quantity).toBe(2);
    expect(draft.urgency).toBe("line_down");
    expect(draft.transcript).toContain("SKF 6205");
  });

  test("missing server key fails with AI_UNAVAILABLE so the app can fall back", async () => {
    await expect(
      extractRequestDraft({ image: { mimeType: "image/png", data: new Uint8Array([1]) }, opts: { apiKey: "" } }),
    ).rejects.toMatchObject({ status: 503, code: "AI_UNAVAILABLE" });
  });
});

describe("V3 inventory register extraction", () => {
  test("normalises rupee prices to paise and drops empty rows", () => {
    const rows = normalizeInventoryRows({
      items: [
        { title: "SKF bearing 6205", partNumber: "6205-2RS", brand: "SKF", quantity: 5, unitPriceRupees: 310.5 },
        { title: "", partNumber: "x", brand: "", quantity: 1, unitPriceRupees: -1 },
        { title: "V belt B-52", partNumber: "", brand: "Fenner", quantity: "12", unitPriceRupees: -1 },
      ],
    });
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({ title: "SKF bearing 6205", rawPartNumber: "6205-2RS", brandText: "SKF", quantity: 5, unitPricePaise: 31050 });
    expect(rows[1]).toEqual({ title: "V belt B-52", rawPartNumber: undefined, brandText: "Fenner", quantity: 12, unitPricePaise: null });
  });

  test("calls Gemini with OCR lines", async () => {
    let prompt = "";
    const fakeFetch = (async (_url: string, init: RequestInit) => {
      prompt = String(JSON.parse(String(init.body)).contents[0].parts[0].text);
      return jsonResponse({ items: [{ title: "GEB bearing", partNumber: "6205", brand: "", quantity: 4, unitPriceRupees: 400 }] });
    }) as unknown as typeof fetch;
    const rows = await extractInventoryRows(["Sr No Description Qty Rate", "6205 GEB bearing 4 400"], {
      apiKey: "k",
      fetchImpl: fakeFetch,
    });
    expect(prompt).toContain("6205 GEB bearing 4 400");
    expect(rows[0]!.quantity).toBe(4);
    expect(rows[0]!.unitPricePaise).toBe(40000);
  });
});

describe("V4 substitute explanation", () => {
  test("asks Gemini only to explain an already-verified rule match", async () => {
    let body: any = null;
    const fakeFetch = (async (_url: string, init: RequestInit) => {
      body = JSON.parse(String(init.body));
      return jsonResponse({ explanation: "  Same 25×52×15 mm dimensions; metal shield instead of rubber seal — check dust exposure.  " });
    }) as unknown as typeof fetch;
    const explanation = await explainBearingSubstitute(
      {
        requested: { partNumber: "6205-2RS", designation: "6205", boreMm: 25, odMm: 52, widthMm: 15, sealLabel: "Rubber sealed (2RS)" },
        alternative: { partNumber: "6205-ZZ", brand: "SKF", designation: "6205", boreMm: 25, odMm: 52, widthMm: 15, sealLabel: "Metal shielded (ZZ)" },
        why: ["Inner diameter matches: 25 mm"],
        warning: "Metal shield instead of rubber seal",
      },
      { apiKey: "k", fetchImpl: fakeFetch },
    );
    expect(explanation).toBe("Same 25×52×15 mm dimensions; metal shield instead of rubber seal — check dust exposure.");
    const prompt = body.contents[0].parts[0].text;
    expect(prompt).toContain("6205-ZZ");
    expect(prompt).toContain("Inner diameter matches: 25 mm");
    expect(body.systemInstruction.parts[0].text).toContain("Never invent");
  });

  test("empty explanation becomes AI_UNAVAILABLE", async () => {
    const fakeFetch = (async () => jsonResponse({ explanation: "   " })) as unknown as typeof fetch;
    await expect(
      explainBearingSubstitute(
        {
          requested: { partNumber: "6205-2RS", designation: "6205", boreMm: 25, odMm: 52, widthMm: 15, sealLabel: "Rubber sealed (2RS)" },
          alternative: { partNumber: "6205-ZZ", brand: null, designation: "6205", boreMm: 25, odMm: 52, widthMm: 15, sealLabel: "Metal shielded (ZZ)" },
          why: [],
          warning: null,
        },
        { apiKey: "k", fetchImpl: fakeFetch },
      ),
    ).rejects.toMatchObject({ status: 503, code: "AI_UNAVAILABLE" });
  });
});
