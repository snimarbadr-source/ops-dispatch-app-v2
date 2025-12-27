const HOSPITALS = ["مستشفى لوس", "مستشفى ساندي", "مستشفى بوليتو"];
const DEFAULT_HOSPITAL = "مستشفى لوس";

const STATUSES = [
  "في الخدمة",
  "مشغول",
  "مشغول - اختبار",
  "مشغول - تدريب",
  "اجازة",
  "طلب غفوة",
  "خارج الخدمة",
];

const el = (id) => document.getElementById(id);

const state = {
  previewPairs: [],
  units: [], // { id, nameCode, hospital, status }
};

function uid() {
  return Math.random().toString(16).slice(2) + Date.now().toString(16);
}

function normalizeCode(raw) {
  return (raw || "")
    .toString()
    .replace(/[^A-Za-z0-9]/g, "")
    .toUpperCase();
}

function cleanLine(line) {
  return (line || "")
    .replace(/[!@#$%^&*()_+=\[\]{};:"\\|<>\/?~`،؛…]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractNameCodePairs(text) {
  const lines = (text || "")
    .split(/\r?\n/)
    .map(cleanLine)
    .filter(Boolean);

  const results = [];
  for (const line of lines) {
    if (line.includes("|")) {
      const [n, c] = line.split("|").map((s) => cleanLine(s));
      const code = normalizeCode(c);
      const name = cleanLine(n);
      if (name && code) results.push(`${name} | ${code}`);
      continue;
    }

    const parts = line.split(" ").filter(Boolean);
    if (parts.length < 2) continue;

    const last = parts[parts.length - 1];
    const code = normalizeCode(last);

    if (!/[A-Z]/.test(code) || !/[0-9]/.test(code)) continue;

    const name = parts.slice(0, -1).join(" ").trim();
    if (!/[\u0600-\u06FF]/.test(name)) continue;

    results.push(`${name} | ${code}`);
  }

  return Array.from(new Set(results));
}

function preprocessImageToBW(img) {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });

  canvas.width = img.naturalWidth || img.width;
  canvas.height = img.naturalHeight || img.height;

  ctx.drawImage(img, 0, 0);

  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = imageData.data;

  const contrast = 1.7;
  const threshold = 160;

  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    let gray = (0.299 * r + 0.587 * g + 0.114 * b);

    gray = ((gray - 128) * contrast) + 128;
    const v = gray > threshold ? 255 : 0;

    d[i] = d[i + 1] = d[i + 2] = v;
  }

  ctx.putImageData(imageData, 0, 0);
  return canvas;
}

async function runOcr(canvas) {
  const worker = await Tesseract.createWorker("ara+eng", 1, {
    logger: (m) => {
      const status = el("ocrStatus");
      if (m?.status) status.textContent = `${m.status} ${Math.round((m.progress || 0) * 100)}%`;
    },
    langPath: "https://cdn.jsdelivr.net/npm/@tesseract.js-data/",
  });

  await worker.setParameters({
    tessedit_pageseg_mode: "6",
    preserve_interword_spaces: "1",
  });

  const { data } = await worker.recognize(canvas);
  await worker.terminate();
  return data?.text || "";
}

function renderPreview() {
  el("preview").textContent = state.previewPairs.length ? state.previewPairs.join("\n") : "—";
}

function addUnit(nameCode) {
  state.units.push({
    id: uid(),
    nameCode,
    hospital: DEFAULT_HOSPITAL,
    status: "في الخدمة",
  });
}

function removeUnit(id) {
  state.units = state.units.filter((u) => u.id !== id);
  renderUnits();
}

function renderUnits() {
  const tbody = el("unitTbody");
  tbody.innerHTML = "";

  for (const u of state.units) {
    const tr = document.createElement("tr");
    tr.className = "tr";

    const tdName = document.createElement("td");
    tdName.textContent = u.nameCode;
    tdName.className = "mono";
    tdName.style.width = "45%";

    const tdHosp = document.createElement("td");
    const selHosp = document.createElement("select");
    for (const h of HOSPITALS) {
      const opt = document.createElement("option");
      opt.value = h;
      opt.textContent = h;
      selHosp.appendChild(opt);
    }
    selHosp.value = u.hospital;
    selHosp.onchange = () => {
      u.hospital = selHosp.value;
      renderFinal();
    };
    tdHosp.appendChild(selHosp);

    const tdStatus = document.createElement("td");
    const selStatus = document.createElement("select");
    for (const s of STATUSES) {
      const opt = document.createElement("option");
      opt.value = s;
      opt.textContent = s;
      selStatus.appendChild(opt);
    }
    selStatus.value = u.status;
    selStatus.onchange = () => {
      u.status = selStatus.value;
      renderFinal();
    };
    tdStatus.appendChild(selStatus);

    const tdAct = document.createElement("td");
    const btn = document.createElement("button");
    btn.textContent = "حذف";
    btn.className = "btnDanger";
    btn.onclick = () => removeUnit(u.id);
    tdAct.appendChild(btn);

    tr.appendChild(tdName);
    tr.appendChild(tdHosp);
    tr.appendChild(tdStatus);
    tr.appendChild(tdAct);

    tbody.appendChild(tr);
  }

  renderFinal();
}

function formatUnitLine(u) {
  const showStatus = u.status && u.status !== "في الخدمة";
  return showStatus ? `${u.nameCode}  ( ${u.status} )` : `${u.nameCode}`;
}

function renderFinal() {
  const receiver = el("receiver").value.trim();
  const deputy = el("deputy").value.trim();
  const notes = el("notes").value.trim() || "—";

  const off = state.units.filter((u) => u.status === "خارج الخدمة");
  const inField = state.units.filter((u) => u.status !== "خارج الخدمة");

  el("fieldCount").textContent = String(inField.length);
  el("offCount").textContent = String(off.length);

  const out = [];
  out.push("📌 استلام العمليات 📌\n\n");
  out.push(`المستلم : ${receiver || "—"}\n\n`);
  out.push(`النائب : ${deputy || "—"}\n\n`);
  out.push(`عدد و اسماء الوحدات الاسعافيه في الميدان :{${inField.length}}\n\n`);

  for (const h of HOSPITALS) {
    const list = inField.filter((u) => u.hospital === h);
    out.push(`🏥 ${h}\n`);
    if (!list.length) out.push("—\n\n");
    else {
      for (const u of list) out.push(`${formatUnitLine(u)}\n`);
      out.push("\n");
    }
  }

  out.push(`خارج الخدمة : (${off.length})\n`);
  if (off.length) {
    for (const u of off) out.push(`${formatUnitLine(u)}\n`);
  }
  out.push("\n🎙️ تم استلام العمليات و جاهزون للتعامل مع البلاغات\n\n");
  out.push(`الملاحظات : ${notes}`);

  el("finalText").textContent = out.join("");
}

function parseRawToPreview() {
  const text = el("rawText").value;
  state.previewPairs = extractNameCodePairs(text);
  renderPreview();
}

function addAllPreviewToTable() {
  const uniqExisting = new Set(state.units.map((u) => u.nameCode));
  for (const p of state.previewPairs) {
    if (!uniqExisting.has(p)) addUnit(p);
  }
  renderUnits();
}

async function copyFinal() {
  const text = el("finalText").textContent || "";
  try {
    await navigator.clipboard.writeText(text);
    el("ocrStatus").textContent = "تم النسخ ✅";
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
    el("ocrStatus").textContent = "تم النسخ ✅";
  }
  setTimeout(() => (el("ocrStatus").textContent = ""), 1200);
}

async function doOcr() {
  const file = el("imgInput").files?.[0];
  if (!file) {
    el("ocrStatus").textContent = "ارفع صورة أولاً";
    return;
  }

  el("ocrStatus").textContent = "بدء الاستخراج...";
  const img = new Image();
  img.src = URL.createObjectURL(file);

  await new Promise((res, rej) => {
    img.onload = () => res(true);
    img.onerror = rej;
  });

  const canvas = preprocessImageToBW(img);
  const raw = await runOcr(canvas);

  el("rawText").value = raw.trim();
  parseRawToPreview();
  el("ocrStatus").textContent = "تم استخراج النص ✅";
  setTimeout(() => (el("ocrStatus").textContent = ""), 1400);
}

function clearAll() {
  state.previewPairs = [];
  state.units = [];
  el("rawText").value = "";
  renderPreview();
  renderUnits();
}

function init() {
  el("btnOcr").onclick = () => doOcr();
  el("btnParse").onclick = () => parseRawToPreview();
  el("btnAddAll").onclick = () => addAllPreviewToTable();
  el("btnClearAll").onclick = () => clearAll();
  el("btnCopy").onclick = () => copyFinal();

  el("receiver").addEventListener("input", renderFinal);
  el("deputy").addEventListener("input", renderFinal);
  el("notes").addEventListener("input", renderFinal);

  renderPreview();
  renderUnits();
  renderFinal();
}

document.addEventListener("DOMContentLoaded", init);
