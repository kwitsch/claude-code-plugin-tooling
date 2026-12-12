import { describe, expect, it } from "vitest";
import { eventSchemas } from "./event-schemas.js";

const FIXTURE = `
declare module "m" {
  export interface Base { id: string }
  export interface Child extends Base { count: number; note?: string; gone?: undefined; vanished: undefined }
  export interface Merged { a: string }
  export interface Merged { b: string }
  export type Pair = { a: 'p' | 'q'; flag: boolean } | { b: Array<string>; list: ReadonlyArray<number> };
  type Both = { left: string } & ({ one: number } | { two: boolean });
  type Alias = Base;
  type Cyc = Cyc | { z: string };
  type Kinds = {
    s: string;
    n: number;
    b: boolean;
    lit: 7;
    tru: true;
    arr: Array<string>;
    tup: [string, number];
    obj: {};
    objReq: { inner: string };
    mix: string | number;
    same: 'p' | 'q';
    nul: string | null;
    ref: Base;
    via: Alias;
  };
  export type EngineEventOf = {
    'a.one': Base;
    'a.two': Child;
    'a.three': Pair;
    'a.four': Both;
    'a.five': Missing;
    'a.six': Cyc;
    'a.seven': Partial<Base>;
    'a.eight': string[];
    'a.nine': Alias;
    'a.ten': Kinds;
    'a.eleven': ({ x: string } | { y: string }) & { w: string };
    'a.twelve': Merged;
  };
}
`;

const text = { kind: "string", sample: "x" };
const OPEN = { required: {}, open: true };

describe("eventSchemas", () => {
  const schemas = eventSchemas(FIXTURE, "EngineEventOf");

  it("keys the result by event name", () => {
    expect(Object.keys(schemas)).toEqual([
      "a.one",
      "a.two",
      "a.three",
      "a.four",
      "a.five",
      "a.six",
      "a.seven",
      "a.eight",
      "a.nine",
      "a.ten",
      "a.eleven",
      "a.twelve",
    ]);
  });

  it("reads an interface as one closed alternative", () => {
    expect(schemas["a.one"]).toEqual([{ required: { id: text }, open: false }]);
  });

  it("merges an interface's extends, drops optional and undefined-typed members", () => {
    expect(schemas["a.two"]).toEqual([
      { required: { count: { kind: "number", sample: 0 }, id: text }, open: false },
    ]);
  });

  it("follows an alias to its declaration", () => {
    expect(schemas["a.nine"]).toEqual([{ required: { id: text }, open: false }]);
  });

  it("merges the declarations of an interface declared twice", () => {
    expect(schemas["a.twelve"]).toEqual([{ required: { a: text, b: text }, open: false }]);
  });

  it("turns a union into one alternative per member, with literal samples", () => {
    expect(schemas["a.three"]).toEqual([
      { required: { a: { kind: "string", sample: "p" }, flag: { kind: "boolean", sample: true } }, open: false },
      { required: { b: { kind: "list", sample: [] }, list: { kind: "list", sample: [] } }, open: false },
    ]);
  });

  it("crosses an intersection with a union", () => {
    expect(schemas["a.four"]).toEqual([
      { required: { left: text, one: { kind: "number", sample: 0 } }, open: false },
      { required: { left: text, two: { kind: "boolean", sample: true } }, open: false },
    ]);

    expect(schemas["a.eleven"]).toEqual([
      { required: { x: text, w: text }, open: false },
      { required: { y: text, w: text }, open: false },
    ]);
  });

  it("marks an unresolvable reference, a generic reference and a non-object type as open", () => {
    expect(schemas["a.five"]).toEqual([OPEN]);

    expect(schemas["a.seven"]).toEqual([OPEN]);

    expect(schemas["a.eight"]).toEqual([OPEN]);
  });

  it("does not hang on a self-referencing alias and keeps its resolvable alternative", () => {
    expect(schemas["a.six"]).toEqual([OPEN, { required: { z: text }, open: false }]);
  });

  it("derives a kind and a sample for each member type", () => {
    expect(schemas["a.ten"]).toEqual([
      {
        required: {
          s: text,
          n: { kind: "number", sample: 0 },
          b: { kind: "boolean", sample: true },
          lit: { kind: "number", sample: 7 },
          tru: { kind: "boolean", sample: true },
          arr: { kind: "list", sample: [] },
          tup: { kind: "list", sample: [] },
          obj: { kind: "object", sample: {} },
          objReq: { kind: "other", sample: undefined },
          mix: { kind: "other", sample: undefined },
          same: { kind: "string", sample: "p" },
          nul: { kind: "other", sample: undefined },
          ref: { kind: "other", sample: undefined },
          via: { kind: "other", sample: undefined },
        },
        open: false,
      },
    ]);
  });

  it("reads declarations outside a module block too", () => {
    const top = eventSchemas("interface B { id: string }\ntype EngineResultOf = { 'a.one': B };", "EngineResultOf");

    expect(top).toEqual({ "a.one": [{ required: { id: text }, open: false }] });
  });

  it("throws, naming the map, when the alias is missing or is not a type literal", () => {
    expect(() => eventSchemas("type Other = {};", "EngineEventOf")).toThrow("EngineEventOf");

    expect(() => eventSchemas("type EngineResultOf = Foo;", "EngineResultOf")).toThrow("EngineResultOf");
  });

  it("throws the first parse error", () => {
    expect(() => eventSchemas("type = ;", "EngineEventOf")).toThrow("does not parse");
  });
});
