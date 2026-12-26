import test from "node:test"; import {footprint} from "../src/core/catalog.ts"; import assert from "node:assert"; test("contract loads",()=>assert.deepEqual(footprint("bench",1),[1,4]));
