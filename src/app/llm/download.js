// Model download progress.
import { $ } from "../core/dom.js";

export const fmt = b => b > 1e9 ? (b / 1e9).toFixed(2) + " GB" : b > 1e6 ? (b / 1e6).toFixed(1) + " MB" : (b / 1e3).toFixed(0) + " KB";
export const fmtT = s => !isFinite(s) ? "–" : s > 60 ? Math.ceil(s / 60) + " min" : Math.ceil(s) + " s";
export function makeTracker(label) {
  const files = {}, rows = {};
  let last = { t: performance.now(), b: 0, speed: 0 };
  $("dl").hidden = false;
  $("dlFiles").innerHTML = "";
  $("dlTitle").textContent = label;
  $("dlStats").textContent = "";
  $("dlTotal").style.width = "0";
  $("dlTotal").parentElement.classList.remove("done");

  const row = file => rows[file] ||= (() => {
    const el = document.createElement("div");
    el.className = "frow";
    el.innerHTML = `<span><b></b><em></em></span><div class="bar"><i></i></div>`;
    el.querySelector("b").textContent = file.split("/").pop();
    $("dlFiles").append(el);
    return { txt: el.querySelector("em"), bar: el.querySelector(".bar"), fill: el.querySelector("i") };
  })();

  return {
    onProgress(p) {
      if (!p?.file) return;
      if (p.status === "initiate") row(p.file);
      if (p.status === "progress") {
        files[p.file] = { loaded: p.loaded, total: p.total };
        const r = row(p.file);
        r.fill.style.width = (p.total ? 100 * p.loaded / p.total : 0) + "%";
        r.txt.textContent = `${fmt(p.loaded)} / ${fmt(p.total)}`;
      }
      if (p.status === "done") {
        const f = files[p.file];
        if (f) f.loaded = f.total;
        const r = row(p.file);
        r.fill.style.width = "100%";
        r.bar.classList.add("done");
        r.txt.textContent = f ? fmt(f.total) : "cached";
      }
      const v = Object.values(files);
      const loaded = v.reduce((a, x) => a + x.loaded, 0);
      const total = v.reduce((a, x) => a + x.total, 0);
      const now = performance.now();
      if (now - last.t > 500) {
        const inst = (loaded - last.b) / ((now - last.t) / 1000);
        last = { t: now, b: loaded, speed: last.speed ? last.speed * .7 + inst * .3 : inst };
      }
      if (total) {
        $("dlTotal").style.width = (100 * loaded / total) + "%";
        const eta = last.speed > 0 ? (total - loaded) / last.speed : Infinity;
        $("dlStats").textContent =
          `${(100 * loaded / total).toFixed(0)}% · ${fmt(loaded)}/${fmt(total)} · ${fmt(last.speed || 0)}/s · ${fmtT(eta)}`;
      }
    },
    finish(ok = true) {
      if (ok) { $("dlTotal").parentElement.classList.add("done"); $("dlTotal").style.width = "100%"; }
      setTimeout(() => { $("dl").hidden = true; }, ok ? 1200 : 0);
    },
  };
}
