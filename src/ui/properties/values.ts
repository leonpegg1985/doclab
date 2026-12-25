/** The kinds of value the properties editor has an editor for. */
export type PropType = "text" | "list" | "number" | "checkbox" | "date" | "datetime" | "object";
/** The types in the order the type menu lists them. */
export const PROP_TYPES: readonly PropType[] = ["text", "list", "number", "checkbox", "date", "datetime", "object"];

/** "a, b ,, c" becomes ["a", "b", "c"]. */
export const listOf = (text: string): string[] => text.split(",").map(s => s.trim()).filter(Boolean);

/** Which editor a value gets. */
export function typeOf(value: unknown): PropType {
  if (Array.isArray(value)) return value.every(x => x === null || typeof x !== "object") ? "list" : "object";
  if (typeof value === "boolean") return "checkbox";
  if (typeof value === "number") return "number";
  if (value && typeof value === "object") return "object";
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return "date";
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(value)) return "datetime";
  return "text";
}

/** Changes a value to another type, keeping as much of it as makes sense. */
export function convert(value: unknown, type: PropType, now = new Date()): unknown {
  const text = Array.isArray(value) ? value.join(", ") : value == null ? "" : typeof value === "object" ? JSON.stringify(value) : String(value);
  switch (type) {
    case "list": return Array.isArray(value) ? value : listOf(text);
    case "checkbox": return /^(true|yes|1)$/i.test(text);
    case "number": return Number.isFinite(Number(text)) && text !== "" ? Number(text) : 0;
    case "date": return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : now.toISOString().slice(0, 10);
    case "datetime": return /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(text) ? text.replace(" ", "T").slice(0, 16) : now.toISOString().slice(0, 16);
    case "object": return value;
    default: return text;
  }
}
