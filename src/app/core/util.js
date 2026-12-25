// Small pure helpers.

export const slugify = s => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "untitled";
export const escTitle = s => s.replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const docLink = n => "#doc:" + encodeURIComponent(n).replace(/[()]/g, c => "%" + c.charCodeAt(0).toString(16));
export const today = () => new Date().toISOString().slice(0, 10);
export const isUrl = s => typeof s === "string" && /^https?:\/\/\S+$/.test(s);
