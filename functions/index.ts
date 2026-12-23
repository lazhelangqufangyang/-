import { storage } from './_qoder/storage.mjs';
import { createHandler } from './handler.mjs';

Deno.serve(createHandler({
  storage,
  env: (name) => Deno.env.get(name),
}));
