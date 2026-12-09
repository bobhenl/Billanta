/**
 * Turns the backend's public OpenAPI document (GET /api/v1/openapi.json,
 * apps/backend/src/openapi/public-openapi.ts) into what the API reference
 * page draws. Pure, so it is tested without the backend.
 */

export type Schema = {
  $ref?: string;
  type?: string;
  format?: string;
  enum?: unknown[];
  items?: Schema;
  properties?: Record<string, Schema>;
  required?: string[];
  description?: string;
  nullable?: boolean;
  default?: unknown;
  example?: unknown;
  oneOf?: Schema[];
  anyOf?: Schema[];
  allOf?: Schema[];
  minimum?: number;
  maximum?: number;
  maxLength?: number;
  maxItems?: number;
  additionalProperties?: boolean | Schema;
};

type RawParameter = { name: string; in: string; required?: boolean; description?: string; schema?: Schema };
type RawOperation = {
  operationId?: string;
  summary?: string;
  description?: string;
  tags?: string[];
  parameters?: RawParameter[];
  requestBody?: { required?: boolean; content?: Record<string, { schema?: Schema }> };
  responses?: Record<string, { description?: string; $ref?: string }>;
  'x-billanta-scope'?: string;
};

export type OpenApiDoc = {
  openapi: string;
  info: { title: string; version: string; description?: string };
  servers?: { url: string }[];
  tags?: { name: string; description?: string }[];
  paths: Record<string, Record<string, RawOperation>>;
  components?: { schemas?: Record<string, Schema>; responses?: Record<string, { description?: string }> };
  'x-webhooks'?: Record<string, Record<string, RawOperation>>;
};

export type Field = {
  name: string;
  type: string;
  required: boolean;
  description?: string;
  /** Allowed values, defaults and bounds, already as short text. */
  notes: string[];
  children: Field[];
};

export type Operation = {
  id: string;
  anchor: string;
  method: string;
  path: string;
  summary: string;
  description: string;
  scope: string;
  parameters: { name: string; in: string; required: boolean; type: string; description?: string }[];
  bodyType?: string;
  body: Field[];
  responses: { status: string; description: string }[];
  curl: string;
};

export type TagGroup = { name: string; description?: string; operations: Operation[] };

const METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const;
const MAX_DEPTH = 3;

export function isOpenApiDoc(value: unknown): value is OpenApiDoc {
  const v = value as OpenApiDoc | null;
  return !!v && typeof v === 'object' && typeof v.openapi === 'string' && !!v.paths && typeof v.paths === 'object';
}

function resolve(doc: OpenApiDoc, schema: Schema | undefined): Schema | undefined {
  let s = schema;
  for (let i = 0; s?.$ref && i < 10; i++) s = doc.components?.schemas?.[s.$ref.replace('#/components/schemas/', '')];
  return s;
}

/** A short type label: `string (date-time)`, `array of object`, `"a" | "b"`. */
export function typeLabel(doc: OpenApiDoc, raw: Schema | undefined): string {
  const s = resolve(doc, raw);
  if (!s) return 'any';
  const variants = s.oneOf ?? s.anyOf;
  if (variants?.length) return [...new Set(variants.map((v) => typeLabel(doc, v)))].join(' | ');
  if (s.allOf?.length === 1) return typeLabel(doc, s.allOf[0]);
  if (s.type === 'array') return `array of ${typeLabel(doc, s.items)}`;
  const base = s.type ?? (s.properties ? 'object' : 'any');
  const withFormat = s.format ? `${base} (${s.format})` : base;
  return s.nullable ? `${withFormat} | null` : withFormat;
}

function notesOf(s: Schema): string[] {
  const notes: string[] = [];
  if (s.enum?.length) notes.push(`one of: ${s.enum.map((v) => JSON.stringify(v)).join(', ')}`);
  if (s.default !== undefined) notes.push(`default: ${JSON.stringify(s.default)}`);
  if (s.minimum !== undefined) notes.push(`min ${s.minimum}`);
  if (s.maximum !== undefined) notes.push(`max ${s.maximum}`);
  if (s.maxLength !== undefined) notes.push(`up to ${s.maxLength} characters`);
  if (s.maxItems !== undefined) notes.push(`up to ${s.maxItems} items`);
  return notes;
}

/** The object's fields, nested objects (and arrays of objects) a few levels deep. */
export function fieldsOf(doc: OpenApiDoc, raw: Schema | undefined, depth = 0): Field[] {
  const s = resolve(doc, raw);
  const merged = s?.allOf ? s.allOf.map((p) => resolve(doc, p)).reduce<Schema>((a, b) => ({ ...a, ...b, properties: { ...a.properties, ...b?.properties }, required: [...(a.required ?? []), ...(b?.required ?? [])] }), {}) : s;
  if (!merged?.properties || depth >= MAX_DEPTH) return [];
  const required = new Set(merged.required ?? []);
  return Object.entries(merged.properties).map(([name, prop]) => {
    const p = resolve(doc, prop) ?? {};
    const inner = p.type === 'array' ? resolve(doc, p.items) : p;
    return {
      name,
      type: typeLabel(doc, prop),
      required: required.has(name),
      description: p.description,
      notes: notesOf(p),
      children: fieldsOf(doc, inner, depth + 1)
    };
  });
}

/** A value for an example body: the schema's own example, else a plausible placeholder. */
function sample(doc: OpenApiDoc, raw: Schema | undefined, depth = 0): unknown {
  const s = resolve(doc, raw);
  if (!s) return null;
  if (s.example !== undefined) return s.example;
  if (s.default !== undefined) return s.default;
  if (s.enum?.length) return s.enum[0];
  const variant = (s.oneOf ?? s.anyOf)?.[0];
  if (variant) return sample(doc, variant, depth);
  if (s.type === 'array') return depth >= MAX_DEPTH ? [] : [sample(doc, s.items, depth + 1)];
  if (s.type === 'object' || s.properties) {
    if (depth >= MAX_DEPTH) return {};
    const out: Record<string, unknown> = {};
    for (const name of s.required ?? []) out[name] = sample(doc, s.properties?.[name], depth + 1);
    return out;
  }
  if (s.type === 'integer' || s.type === 'number') return s.minimum !== undefined && s.minimum > 1 ? s.minimum : 1;
  if (s.type === 'boolean') return true;
  if (s.format === 'uuid') return '00000000-0000-0000-0000-000000000000';
  if (s.format === 'date') return '2026-01-31';
  if (s.format === 'date-time') return '2026-01-31T09:00:00Z';
  return '…';
}

export function curlExample(base: string, method: string, path: string, body: unknown): string {
  const url = `${base}${path.replace(/\{(\w+)\}/g, (_m, name: string) => `<${name}>`)}`;
  const lines = [`curl${method === 'get' ? '' : ` -X ${method.toUpperCase()}`} "${url}"`, '  -H "Authorization: Bearer $BILLANTA_API_KEY"'];
  if (body !== undefined) {
    lines.push('  -H "Content-Type: application/json"');
    lines.push(`  -d '${JSON.stringify(body, null, 2).replace(/'/g, "'\\''")}'`);
  }
  return lines.join(' \\\n');
}

export const anchorFor = (method: string, path: string) =>
  `${method}-${path.replace(/^\/api\/v1\//, '').replace(/[{}]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/-+$/, '')}`;

/** Operations grouped by tag, in the tag order the document declares. */
export function groupOperations(doc: OpenApiDoc, base: string): TagGroup[] {
  const groups = new Map<string, TagGroup>();
  for (const tag of doc.tags ?? []) groups.set(tag.name, { name: tag.name, description: tag.description, operations: [] });
  for (const [path, item] of Object.entries(doc.paths)) {
    for (const method of METHODS) {
      const op = item[method];
      if (!op) continue;
      const tag = op.tags?.[0] ?? 'other';
      if (!groups.has(tag)) groups.set(tag, { name: tag, operations: [] });
      const content = op.requestBody?.content ?? {};
      const bodyType = Object.keys(content)[0];
      const bodySchema = bodyType ? content[bodyType]?.schema : undefined;
      const json = bodyType === 'application/json';
      groups.get(tag)!.operations.push({
        id: op.operationId ?? `${method} ${path}`,
        anchor: anchorFor(method, path),
        method,
        path,
        summary: op.summary ?? '',
        description: op.description ?? '',
        scope: op['x-billanta-scope'] ?? (method === 'get' ? 'read' : 'write'),
        parameters: (op.parameters ?? []).map((p) => ({ name: p.name, in: p.in, required: !!p.required, type: typeLabel(doc, p.schema), description: p.description })),
        bodyType,
        body: fieldsOf(doc, bodySchema),
        responses: Object.entries(op.responses ?? {}).map(([status, r]) => ({
          status,
          description: r.description || (r.$ref ? doc.components?.responses?.[r.$ref.split('/').pop()!]?.description ?? '' : '')
        })),
        curl: curlExample(base, method, path, json ? sample(doc, bodySchema) : undefined)
      });
    }
  }
  return [...groups.values()].filter((g) => g.operations.length > 0);
}

/** The document's markdown-ish text as paragraphs, with headings and bullets kept apart. */
export type Block = { kind: 'heading' | 'paragraph' | 'item'; text: string };
export function textBlocks(text: string | undefined): Block[] {
  return (text ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line): Block => {
      if (line.startsWith('## ')) return { kind: 'heading', text: line.slice(3) };
      if (line.startsWith('- ')) return { kind: 'item', text: line.slice(2) };
      return { kind: 'paragraph', text: line };
    });
}

/** Splits `a \`code\` b` into text and code parts, and drops markdown bold markers. */
export function inlineParts(text: string): { code: boolean; text: string }[] {
  return text
    .replace(/\*\*/g, '')
    .split(/(`[^`]+`)/)
    .filter(Boolean)
    .map((part) => (part.startsWith('`') && part.endsWith('`') ? { code: true, text: part.slice(1, -1) } : { code: false, text: part }));
}
