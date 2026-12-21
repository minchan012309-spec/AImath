// 글자 수정 모드: E 키로 켜고 끔. 고친 내용은 이 브라우저에 저장되고, '파일로 저장'을 누르면 고친 index.html을 받음
(() => {
  const KEY = "deck.edits.v2";   // 슬라이드 id 기준으로 저장 → 슬라이드 순서가 바뀌어도 그대로 유지
  const SKIP = ".tex, .katex, pre, .code, button, svg, canvas, script, kbd, .noGL, .fps, #stage";
  const pristine = document.documentElement.cloneNode(true);

  function candidates(root) {
    const out = [];
    root.querySelectorAll(".slide *").forEach(el => {
      if (el.closest(SKIP) || el.id) return;
      for (let p = el.parentElement; p && !p.classList.contains("slide"); p = p.parentElement) if (p.id) return; // 스크립트가 채우는 칸은 제외
      const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
      if (!own) return;
      if (out.some(o => o.contains(el))) return;              // 바깥 요소 하나만
      out.push(el);
    });
    return out;
  }
  // 각 글자 칸의 이름 = 슬라이드 id + 그 슬라이드 안에서의 순서
  const keysOf = list => { const n = {}; return list.map(el => { const id = el.closest(".slide").id; n[id] = (n[id] || 0) + 1; return id + ":" + n[id]; }); };
  const live = candidates(document), base = candidates(pristine), K = keysOf(live);
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch (e) {}
  K.forEach((k, i) => { if (k in saved) live[i].innerHTML = saved[k]; });

  let on = false;
  const bar = document.createElement("div");
  bar.className = "editbar";
  bar.innerHTML = `<b>글자 수정 중</b><span>글자를 클릭해 바로 고치기 · E 또는 Esc로 끝내기</span><button data-a="save">파일로 저장</button><button data-a="reset">원래대로</button>`;
  document.body.appendChild(bar);

  function toggle(v = !on) {
    on = v;
    document.body.classList.toggle("editing", on);
    live.forEach(el => { el.contentEditable = on ? "true" : "false"; el.spellcheck = false; });
    if (!on && document.activeElement && document.activeElement.isContentEditable) document.activeElement.blur();
  }
  function store() {
    const out = {};
    live.forEach((el, i) => { if (el.innerHTML !== base[i].innerHTML) out[K[i]] = el.innerHTML; });
    try { localStorage.setItem(KEY, JSON.stringify(out)); } catch (e) {}
  }
  document.addEventListener("input", e => { if (on && e.target.isContentEditable) store(); });

  bar.addEventListener("click", e => {
    const a = e.target.dataset.a;
    if (a === "save") {
      const doc = pristine.cloneNode(true), els = candidates(doc);
      live.forEach((el, i) => { if (els[i]) els[i].innerHTML = el.innerHTML; });
      const blob = new Blob(["<!DOCTYPE html>\n" + doc.outerHTML], { type: "text/html" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob); link.download = "index.html"; link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 2000);
    }
    if (a === "reset" && confirm("고친 글자를 모두 원래대로 되돌릴까요?")) {
      live.forEach((el, i) => { el.innerHTML = base[i].innerHTML; });
      try { localStorage.removeItem(KEY); } catch (e) {}
    }
  });

  // 발표 키보다 먼저 받음: 수정 중에는 키·우클릭이 슬라이드를 넘기지 않게
  addEventListener("keydown", e => {
    const typing = e.target.isContentEditable;
    if (!typing && (e.key === "e" || e.key === "E" || e.key === "ㄷ") && !e.metaKey && !e.ctrlKey && e.target.tagName !== "INPUT") { e.preventDefault(); e.stopImmediatePropagation(); toggle(); return; }
    if (on && e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); toggle(false); return; }
    if (typing) e.stopImmediatePropagation();
  }, true);
  addEventListener("contextmenu", e => { if (on) e.stopImmediatePropagation(); }, true);
})();
