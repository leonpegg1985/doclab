// The dismissible status banner and friendly error messages.
import { $ } from "../core/dom.js";

// The banner is a <dl-banner> from @doclab/lib-ui: it draws the icon, the heading and the close button, and hides itself after its timeout.
export function showBanner({ level = "info", title, message = "", action, timeout = 0 }) {
  const b = $("banner");
  b.level = level;
  b.heading = title ?? "";
  b.toggleAttribute("timeout", timeout > 0);
  if (timeout > 0) b.setAttribute("timeout", String(timeout));
  $("bannerMsg").textContent = message;
  const btn = $("bannerAction");
  btn.hidden = !action;
  btn.textContent = action ? action.label : "";
  btn.onclick = action ? () => { hideBanner(); action.run(); } : null;
  b.show();
}
export function hideBanner() { $("banner").dismiss(); }
export function friendlyError(msg = "") {
  const m = msg.toLowerCase();
  if (m.includes("gatherblockquantized") || m.includes("could not find an implementation"))
    return "This runtime lacks a kernel the model needs (quantized embedding). Use WebGPU, or on WASM try precision q8 or fp32.";
  if (m.includes("failed to fetch") || m.includes("networkerror") || m.includes("load failed"))
    return "Network error while downloading. Check your connection, or use a model that is already cached.";
  if (m.includes("404") || m.includes("could not locate file") || m.includes("not found"))
    return "Model files not found. Check the repo ID (⚙ Edit models) or try a different precision.";
  if (m.includes("not allowed by the user agent") || m.includes("notallowederror"))
    return "The browser no longer allows access to the folder. Open Local models & export and reconnect it.";
  if (m.includes("quota"))
    return "Browser storage is full. Free up space or delete cached models.";
  if (m.includes("out of memory") || m.includes("allocation") || m.includes("memory"))
    return "Not enough memory. Try a smaller model or lower precision (q4).";
  if (m.includes("webgpu") || m.includes("gpu"))
    return "WebGPU error. Switch the device selector to WASM.";
  return msg || "Unknown error.";
}
