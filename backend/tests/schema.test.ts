import { expect, test } from "bun:test";
import { Elysia, t } from "elysia";
import { oneOf } from "../src/modules/_shared";

test("oneOf: omitted optional enum stays undefined; invalid value rejected", async () => {
  const app = new Elysia().post("/t", ({ body }) => ({ got: body.a ?? null }), { body: t.Object({ a: t.Optional(oneOf(["line_down", "planned"])) }) });
  const call = (b: string) => app.handle(new Request("http://localhost/t", { method: "POST", headers: { "content-type": "application/json" }, body: b }));
  expect(await (await call("{}")).json()).toEqual({ got: null });
  expect((await call('{"a":"nope"}')).status).toBe(422);
  expect(await (await call('{"a":"planned"}')).json()).toEqual({ got: "planned" });
});
