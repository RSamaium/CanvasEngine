/** The part of JSON Schema the tools use. */
export interface Schema {
  type?: "object" | "string" | "number" | "integer" | "boolean" | "array";
  description?: string;
  properties?: Record<string, Schema>;
  required?: string[];
  additionalProperties?: boolean;
  enum?: Array<string | number>;
  items?: Schema;
  minimum?: number;
  maximum?: number;
}

const typeOf = (value: unknown) => (value === null ? "null" : Array.isArray(value) ? "array" : typeof value);

/**
 * Checks arguments written by a model. A wrong name is refused, not ignored,
 * otherwise the model believes it was used.
 *
 * @returns What is wrong, or `null`.
 */
export function validate(schema: Schema, value: any, path = "arguments"): string | null {
  const { type } = schema;
  const actual = typeOf(value);
  if (type === "integer" ? !Number.isInteger(value) : type && actual !== type) {
    return `${path} must be ${type === "integer" ? "a whole number" : `of type ${type}`}, not ${JSON.stringify(value)}`;
  }
  if (schema.enum && !schema.enum.includes(value)) {
    return `${path} must be one of ${schema.enum.join(", ")}, not ${JSON.stringify(value)}`;
  }
  if (schema.minimum !== undefined && value < schema.minimum) return `${path} must be at least ${schema.minimum}`;
  if (schema.maximum !== undefined && value > schema.maximum) return `${path} must be at most ${schema.maximum}`;
  if (type === "array" && schema.items) {
    for (const [index, item] of value.entries()) {
      const problem = validate(schema.items, item, `${path}[${index}]`);
      if (problem) return problem;
    }
  }
  if (type === "object" && schema.properties) {
    for (const name of schema.required ?? []) {
      if (value[name] === undefined) return `${path}.${name} is required`;
    }
    for (const [name, item] of Object.entries(value)) {
      if (item === undefined) continue;
      const property = Object.hasOwn(schema.properties, name) ? schema.properties[name] : undefined;
      if (!property) {
        if (schema.additionalProperties) continue;
        return `${path}.${name} does not exist. Known: ${Object.keys(schema.properties).join(", ")}`;
      }
      const problem = validate(property, item, `${path}.${name}`);
      if (problem) return problem;
    }
  }
  return null;
}
