import { Board } from "./board";
import React from "react";
import { createRoot } from "react-dom/client";
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";
import { Card } from "./ui/card";
import { Progress } from "./ui/progress";
import { Checkbox } from "./ui/checkbox";
import { Separator } from "./ui/separator";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "./ui/table";
import {
  ChartNoAxesColumn,
  Wallet,
  Plus,
  Sun,
  Moon,
  Settings,
  CalendarPlus,
  ArrowUpRight,
  ArrowDownLeft,
  ReceiptText,
  PiggyBank,
  TrendingUp,
  Clock3,
  CheckCheck,
  Repeat2,
  ChevronDown,
  Layers,
  GripVertical,
} from "lucide-react";
const root = createRoot(document.getElementById("app"));

const $ = (id) => document.getElementById(id),
  euro = (n) =>
    (money(n) < 0 ? "−€" : "€") +
    Math.abs(money(n)).toLocaleString("en-IE", {
      minimumFractionDigits: Number.isInteger(money(n)) ? 0 : 2,
      maximumFractionDigits: 2,
    }),
  sum = (a) => a.reduce((s, x) => s + x, 0);
const esc = (x) =>
  String(x)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const fmt = (d, opts = { day: "numeric", month: "short" }) =>
  !d ? "No due date" : new Date(d + "T12:00").toLocaleDateString("en-GB", opts);
const monthName = (k) => fmt(k + "-01", { month: "long", year: "numeric" });
const title = ["Savings", "Investments"],
  frequencies = {
    0: "One-off",
    1: "Monthly",
    3: "Quarterly",
    6: "Every six months",
    12: "Yearly",
  };
const preview = location.search === "?demo";
const cloud = window.ledgerHosted === true && !preview;
const modal = $("modal"),
  prefix = "ledger2.",
  workspace = preview
    ? "sample"
    : cloud
      ? "personal"
      : localStorage.getItem(prefix + "mode"),
  imported = workspace === "copy",
  personal = imported || workspace === "personal";
let light = localStorage.getItem(prefix + "theme") === "light",
  dash = false,
  tab = 0,
  drag = null,
  range = 6;
const key = prefix + (imported ? "copy" : personal ? "personal" : "sample");
let raw = cloud || preview ? null : localStorage.getItem(key),
  db = raw ? JSON.parse(raw) : personal ? empty() : demo();
const keys = () => Object.keys(db.months).sort();
let k = keys().at(-1),
  m,
  rows,
  t;
const undoStack = [];
let compact = localStorage.getItem("ledger2.compact") !== "no";
let backupFailed = false,
  pending = Promise.resolve();
let revision = 0,
  saving = 0,
  syncError = "",
  offline = false;
async function sync(action, extra = {}) {
  const res = await fetch("/sync", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, revision, ...extra }),
  });
  if (!res.ok)
    throw Error(
      res.status === 409
        ? "Another device saved changes."
        : res.status === 401
          ? "Sign in again."
          : "Cloud unavailable.",
    );
  return res.json();
}
async function refresh(first = false) {
  if (saving || syncError || modal.open || (document.hidden && !first)) return;
  const before = revision;
  try {
    const next = await sync("load");
    if (saving || revision !== before || modal.open || syncError) return;
    const wasOffline = offline;
    offline = false;
    if (next.revision !== revision) {
      if (!valid(next.data)) throw Error("Invalid cloud budget.");
      revision = next.revision;
      db = next.data;
      raw = JSON.stringify(db);
      undoStack.length = 0;
      if (!db.months[k]) k = keys().at(-1);
    } else if (!first && !wasOffline) return;
    render();
    return true;
  } catch (e) {
    if (first) {
      $("app").textContent = e.message + " ";
      const link = document.createElement("a");
      link.href = "/";
      link.textContent = "Reload Ledger";
      $("app").append(link);
      return;
    }
    offline = true;
    render();
  }
}
function logout() {
  if (saving || syncError)
    return alert("Download any unsaved changes and reload before signing out.");
  const f = document.createElement("form");
  f.method = "post";
  f.action = "/logout";
  document.body.append(f);
  f.submit();
}
async function disk(action, extra = {}) {
  if (cloud) return sync(action, extra);
  let folder = localStorage.getItem(key + ".folder");
  if (!folder) {
    folder = crypto.randomUUID();
    localStorage.setItem(key + ".folder", folder);
  }
  const res = await fetch("/snapshots", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Ledger-Folder": folder },
    body: JSON.stringify({
      action,
      workspace: imported ? "copy" : "personal",
      ...extra,
    }),
    keepalive:
      !extra.data || new Blob([JSON.stringify(extra.data)]).size < 60000,
  });
  if (!res.ok) throw Error("Local backup unavailable");
  return res.json();
}
function snapshot(text) {
  if (!personal || !text) return;
  if (cloud) {
    saving++;
    pending = pending
      .then(async () => {
        if (!syncError)
          revision = await sync("save", { data: JSON.parse(text) });
      })
      .catch((e) => {
        syncError = e.message;
      })
      .finally(() => {
        saving--;
        render();
      });
    return;
  }
  pending = pending
    .then(() => disk("save", { data: JSON.parse(text) }))
    .then(() => {
      if (backupFailed) {
        backupFailed = false;
        render();
      }
    })
    .catch(() => {
      backupFailed = true;
      render();
    });
}
async function historyDialog() {
  try {
    await pending;
    const files = await disk("list");
    form(
      "Automatic backups",
      "<p>Last 30 changes for this budget. Choose a version to review.</p><div class=list>" +
        files
          .map(
            (f, i) =>
              '<div><button type=button data-version="' +
              i +
              '">' +
              new Date(+f.slice(0, 13)).toLocaleString() +
              "</button></div>",
          )
          .join("") +
        (cloud
          ? "</div>"
          : "</div><small>~/Library/Application Support/Ledger 2.0/Backups</small>"),
    );
    modal.querySelectorAll("[data-version]").forEach(
      (btn) =>
        (btn.onclick = async () => {
          try {
            const restored = await disk("read", {
              file: files[+btn.dataset.version],
            });
            if (!valid(restored)) throw Error();
            const months = Object.keys(restored.months).sort(),
              last = months.at(-1);
            form(
              "Restore this version?",
              "<p>" +
                esc(btn.textContent) +
                " · " +
                months.length +
                " periods</p>" +
                (last
                  ? "<p>" +
                    monthName(last) +
                    " · " +
                    euro(totals(restored, last).free) +
                    " spending money</p>"
                  : "") +
                "<p>Replaces this workspace only. The current version stays available through Undo.</p>",
              () => {
                db = restored;
                k = last;
                tab = 0;
                dash = false;
              },
              "Restore version",
            );
          } catch {
            alert("Could not read that version. No changes made.");
          }
        }),
    );
  } catch {
    alert(
      "Backup history unavailable. Check that the Ledger server is running.",
    );
  }
}
function undo() {
  const previous = undoStack.pop();
  if (!previous) return;
  db = JSON.parse(previous);
  if (!db.months[k]) k = keys().at(-1);
  save(true);
}
function funding() {
  const active = banks
    .map((name, i) => ({ name, i, items: rows.filter((b) => b.bank === i) }))
    .filter((a) => a.items.length);
  form(
    "Payday checklist",
    "<p>Fund each account separately from confirming bill payments. Check existing balances first.</p>" +
      active
        .map(({ name, i, items }) => {
          const full = money(sum(items.map((b) => b.total))),
            share = sum(items.map((b) => b.share));
          const unpaid = items.filter((b) => b.actual === null);
          const remaining = money(sum(unpaid.map((b) => b.total)));
          return (
            "<label class=fund><input type=checkbox id=fund" +
            i +
            " " +
            (m.funded?.[i] === full || !unpaid.length ? "checked" : "") +
            "><span>" +
            esc(name) +
            " · " +
            euro(remaining) +
            " unpaid debits<small>Full period " +
            euro(full) +
            " · Your share " +
            euro(share) +
            "</small></span></label>"
          );
        })
        .join("") +
      m.plans
        .map(
          (p, j) =>
            "<label class=fund><input type=checkbox id=sent" +
            j +
            " " +
            (p.actual >= t.planned[j] ? "checked disabled" : "") +
            "><span>" +
            title[j] +
            " · " +
            euro(t.planned[j]) +
            "<small>" +
            euro(p.actual) +
            " confirmed · " +
            euro(Math.max(0, t.planned[j] - p.actual)) +
            " left</small></span></label>",
        )
        .join("") +
      "<p>Spending money · " +
      euro(t.free) +
      "</p><small>Checking a transfer confirms its full plan. Edit partial amounts from the summary. No bank transfers are initiated.</small>",
    () => {
      m.funded = {};
      for (const { items, i } of active)
        if ($("fund" + i).checked)
          m.funded[i] = money(sum(items.map((b) => b.total)));
      m.plans.forEach((p, j) => {
        if ($("sent" + j).checked) p.actual = Math.max(p.actual, t.planned[j]);
      });
    },
  );
}
function warnings(list) {
  const suspects = duplicates(list);
  return suspects.length
    ? "<p class=warning>Possible duplicate · " +
        [
          ...new Set(
            suspects.map(
              (b) =>
                esc(b.name) +
                " · " +
                esc(banks[b.bank]) +
                " · " +
                euro(b.total),
            ),
          ),
        ].join(", ") +
        " (" +
        suspects.length +
        " entries). Check before funding.</p>"
    : "";
}

function save(undoing = false) {
  try {
    if (!preview && !cloud && localStorage.getItem(key) !== raw)
      throw Error(
        "Another tab changed this budget. Reload to see its changes.",
      );
    const next = JSON.stringify(db);
    if (!valid(db))
      throw Error("Invalid budget. Check the values and try again.");
    if (!preview && !cloud) localStorage.setItem(key, next);
    if (!undoing && raw !== next) {
      undoStack.push(raw ?? JSON.stringify(personal ? empty() : demo()));
      if (undoStack.length > 20) undoStack.shift();
    }
    snapshot(next);
    raw = next;
  } catch (e) {
    db = raw ? JSON.parse(raw) : personal ? empty() : demo();
    k = keys().at(-1);
    alert("Not saved. " + e.message);
  }
  render();
}
function theme() {
  light = !light;
  localStorage.setItem(prefix + "theme", light ? "light" : "dark");
  render();
}
function openCopy() {
  localStorage.setItem(prefix + "mode", "copy");
  location.reload();
}
async function loadCopy(file) {
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!valid(data) || !Object.keys(data.months).length)
      throw Error("Invalid budget");
    const text = JSON.stringify(data);
    if (localStorage.getItem(prefix + "copy") !== null)
      throw Error("A copy already exists. Open it from Settings.");
    localStorage.setItem(prefix + "copy", text);
    if (localStorage.getItem(prefix + "copy") !== text)
      throw Error("Could not verify the saved copy.");
    openCopy();
  } catch (e) {
    alert("Could not import the copy. " + e.message);
  }
}
function mode() {
  localStorage.setItem(prefix + "mode", personal ? "sample" : "personal");
  location.reload();
}
function form(name, html, apply, cta = "Save") {
  modal.innerHTML = `<form><h2 id="modal-heading">${name}</h2>${html}<div class=flex><button type=button onclick="modal.close()">Close</button>${apply ? '<button class="btn primary">' + cta + "</button>" : ""}</div></form>`;
  modal.querySelector("form").onsubmit = (e) => {
    e.preventDefault();
    if (apply() === false) return;
    modal.close();
    save();
  };
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
}
const field = (label, id, n, attrs = "") =>
  `<label>${label}<input required type=number min=0 max=999999999 ${attrs.includes("step=") ? "" : "step=.01"} id="${id}" value="${n ?? ""}" ${attrs}></label>`;
const pick = (label, id, options, x) =>
  `<label>${label}<select id="${id}">${Object.entries(options)
    .map(
      ([v, n]) =>
        `<option value="${v}" ${v == x ? "selected" : ""}>${esc(n)}</option>`,
    )
    .join("")}</select></label>`;
const num = (id) => Number($(id).value);
function settings() {
  if (preview)
    return form(
      "Sample budget",
      '<p>These are fictional figures. Changes disappear when you leave.</p><a href="/">Return to my budget</a>',
    );
  if (cloud)
    return form(
      "Settings",
      `<div class=stack>
  <button type=button class=outline onclick="historyDialog()">Automatic backup history</button>
  <button type=button class=outline onclick="backup()">Download backup</button>
  <label>Restore Ledger 2.0 backup<input type=file accept=".json" onchange="restore(this.files[0])"></label>
  <button type=button class=outline onclick="logout()">Sign out</button></div>`,
    );
  form(
    "Settings",
    `<div class=stack><button type=button class=outline onclick="mode()">${personal ? "Explore sample data" : "Open personal budget"}</button>
 ${personal ? '<button type=button class=outline onclick="historyDialog()">Automatic backup history</button>' : ""}
 <button type=button class=outline onclick="backup()">Download backup</button><label>Restore Ledger 2.0 backup<input type=file accept=".json" onchange="restore(this.files[0])"></label>
 ${imported ? '<button type=button class=outline onclick="modePersonal()">Open personal budget</button>' : localStorage.getItem(prefix + "copy") !== null ? '<button type=button class=outline onclick="openCopy()">Open Ledger copy</button>' : '<label>Import as separate Ledger copy<input type=file accept=".json" onchange="loadCopy(this.files[0])"></label>'}</div>
 <p>${imported ? "Ledger copy" : personal ? "Personal" : "Sample"} data is saved in this browser on this Mac. Download a backup before clearing site data.</p>`,
  );
}
function backup() {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(db)], { type: "application/json" }),
  );
  a.download = key + "-" + (k || "empty") + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
async function restore(file) {
  if (!file) return;
  try {
    const next = JSON.parse(await file.text());
    if (!valid(next)) throw Error();
    if (
      confirm(
        "Replace this " +
          (imported ? "Ledger copy" : personal ? "personal" : "sample") +
          " budget with " +
          Object.keys(next.months).length +
          " periods? A copy of the current budget will download first.",
      )
    ) {
      backup();
      db = next;
      k = keys().at(-1);
      modal.close();
      save();
    }
  } catch {
    alert("Could not read this Ledger 2.0 backup.");
  }
}
function toggle(j) {
  const b = rows[j];
  if (b.actual === null) m.paid[b.id] = b.share;
  else delete m.paid[b.id];
  save();
}
function info(j) {
  if (j === 1)
    return form(
      "Payday income",
      field("Take-home pay (€)", "income", m.income),
      () => (m.income = num("income")),
    );
  if (!j)
    return form(
      "Spending money",
      `<p>${euro(m.income)} income − ${euro(t.expense)} bills − ${euro(t.reserved[0])} savings − ${euro(t.reserved[1])} investments</p><strong>${euro(t.free)}</strong><p>Your allocation for this period. Everyday purchases and previous buffers are excluded. Transfers reserve the higher of planned and confirmed amounts.</p>`,
    );
  if (j === 2)
    return form(
      "Account funding",
      banks
        .map((n, i) => {
          const due = rows.filter((b) => b.bank === i && b.actual === null);
          return (
            "<p>" +
            esc(n) +
            " · " +
            euro(sum(due.map((b) => b.total))) +
            " in upcoming debits<small>Your share " +
            euro(sum(due.map((b) => b.share))) +
            "</small></p>"
          );
        })
        .join("") +
        "<p>Full unpaid bills before reimbursements. Check existing balances before transferring.</p>",
    );
  const i = j - 3,
    p = m.plans[i];
  form(
    title[i],
    pick(
      "Calculation",
      "calc",
      { percent: "% of income after expenses", fixed: "Fixed amount (€)" },
      p.mode,
    ) +
      field("Plan", "plan", p.value, "step=any") +
      "<p id=target></p>" +
      field("Confirmed transfer (€)", "actual", p.actual) +
      '<button type=button class=outline onclick="this.form.elements.actual.value=targetAmount();updateTarget()">Use planned amount</button><p>Changes carry into the next new period.</p>',
    () => {
      if ($("calc").value === "percent" && num("plan") > 100) {
        alert("Enter a percentage up to 100.");
        return false;
      }
      m.plans[i] = {
        mode: $("calc").value,
        value: num("plan"),
        actual: num("actual"),
      };
    },
  );
  modal.querySelector("form").oninput = updateTarget;
  updateTarget();
}
function targetAmount() {
  return $("calc").value === "fixed"
    ? num("plan")
    : money((Math.max(0, m.income - t.expense) * num("plan")) / 100);
}
function updateTarget() {
  $("target").textContent =
    euro(targetAmount()) +
    " planned · " +
    euro(Math.max(0, targetAmount() - num("actual"))) +
    " left to transfer";
}
function balances() {
  form(
    "Portfolio · " + monthName(k),
    field("Savings balance (€)", "sav", m.balances?.[0]) +
      field("Investment value (€)", "inv", m.balances?.[1]) +
      '<small>Optional totals since the previous balance. Include all contributions, including confirmed transfers. Exclude transfers between these two accounts.</small><div class=fields><label>Deposited (€)<input type=number min=0 step=.01 id=deposits value="' +
      (m.flows?.[0] ?? "") +
      '"></label><label>Withdrawn (€)<input type=number min=0 step=.01 id=withdrawals value="' +
      (m.flows?.[1] ?? "") +
      '"></label></div>' +
      "<p>Enter current totals after transfers and withdrawals. This updates your balance history only.</p>",
    () => {
      if (Boolean($("deposits").value) !== Boolean($("withdrawals").value)) {
        alert("Enter both amounts, including zero, or leave both blank.");
        return false;
      }
      m.flows = $("deposits").value
        ? [num("deposits"), num("withdrawals")]
        : null;
      m.balances = [num("sav"), num("inv")];
    },
  );
}
function payday() {
  const last = keys().at(-1),
    d = new Date(),
    today =
      d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  const start = last
    ? dateAt(
        shift(last),
        db.months[last].calendar ? 25 : +db.months[last].start.slice(-2),
      )
    : today;
  form(
    "New payday",
    `<label>Payday<input id=start type=date required value="${start}" min="${last ? shift(last) + "-01" : "2000-01-01"}" max="2099-12-31"></label>` +
      field("Income received (€)", "earn", "") +
      (!last
        ? '<label>Main account<input id=firstAccount required maxlength=40 value="Main"></label><small>Rename or remove the other account columns after setup.</small>'
        : "") +
      "<small>Optional balances · enter both or leave both blank</small><div class=fields><label>Savings (€)<input type=number min=0 step=.01 id=sav></label><label>Investments (€)<input type=number min=0 step=.01 id=inv></label></div><div class=list id=preview></div>",
    () => {
      const x = ym($("start").value);
      if (Boolean($("sav").value) !== Boolean($("inv").value)) {
        alert("Enter both balances or leave both blank.");
        return false;
      }
      if (db.months[x]) return false;
      const p = period($("start").value, num("earn"), db.months[last]);
      if ($("sav").value) p.balances = [num("sav"), num("inv")];
      if (!last) {
        const name = $("firstAccount").value.trim();
        if (
          !name ||
          banks.slice(1).some((b) => cleanName(b) === cleanName(name))
        ) {
          alert("Choose a unique account name.");
          return false;
        }
        db.banks = [name, ...banks.slice(1)];
      }
      db.months[x] = p;
      k = x;
      dash = false;
      tab = 0;
    },
    "Start period",
  );
  modal.querySelector("form").oninput = () => {
    const date = $("start").value,
      x = ym(date);
    if (!$("start").validity.valid) {
      $("preview").textContent = "Choose a later payday.";
      return;
    }
    const draft = {
      ...db,
      months: { ...db.months, [x]: period(date, num("earn"), db.months[last]) },
    };
    const { rows, omitted } = occurrences(draft, x),
      calc = totals(draft, x);
    const before = last ? occurrences(db, last).rows : [];
    const prior = new Map(before.map((b) => [b.id, b]));
    const removed = before.filter((b) => !rows.some((r) => r.id === b.id));
    const label = (b) =>
      !prior.has(b.id)
        ? "New · "
        : prior.get(b.id).share !== b.share
          ? "Was " + euro(prior.get(b.id).share) + " · "
          : "";
    const delta = last
      ? "<p>" +
        rows.filter((b) => !prior.has(b.id)).length +
        " new · " +
        rows.filter((b) => label(b).startsWith("Was")).length +
        " price changes · " +
        removed.length +
        " dropped</p>"
      : "";
    const summary = $("earn").value
      ? "<p>Savings " +
        euro(calc.planned[0]) +
        " · Investments " +
        euro(calc.planned[1]) +
        "<br>Spending money " +
        euro(calc.free) +
        "</p>"
      : "";
    $("preview").innerHTML =
      warnings(rows) +
      delta +
      summary +
      banks
        .map((name, i) => {
          const list = rows.filter((b) => b.bank === i);
          return list.length
            ? "<small>" +
                esc(name) +
                " · " +
                euro(sum(list.map((b) => b.total))) +
                " debits · " +
                euro(sum(list.map((b) => b.share))) +
                " your share</small>"
            : "";
        })
        .join("") +
      "<b>" +
      rows.length +
      " bills · " +
      euro(sum(rows.map((b) => b.share))) +
      "</b>" +
      rows
        .map(
          (b) =>
            "<div>" +
            label(b) +
            esc(b.name) +
            " · " +
            esc(banks[b.bank]) +
            " · " +
            fmt(b.date) +
            " · " +
            euro(b.share) +
            "</div>",
        )
        .join("") +
      removed
        .map((b) => "<small>Leaving · " + esc(b.name) + "</small>")
        .join("") +
      omitted
        .map(([n, s]) => "<small>" + esc(n) + " · " + s + "</small>")
        .join("");
  };
  modal.querySelector("form").oninput();
}
function schedules() {
  const { omitted } = occurrences(db, k);
  form(
    "Schedules",
    `<div class=list>${rows.map((b, j) => '<div><button type=button onclick="edit(' + j + ')">' + esc(b.name) + " · " + frequencies[b.every] + "</button></div>").join("")}${omitted.map(([name, reason]) => "<div>" + esc(name) + " · " + reason + "</div>").join("")}</div><small>Dates beyond month end use the last day. Each bill keeps its original due month when payday shifts. Check bills near payday in the preview.</small><div class=stack>${Object.keys(
      m.changes,
    )
      .filter((id) => m.changes[id] === null)
      .map(
        (id) =>
          "<button type=button onclick=\"unskip('" +
          id +
          "')\">Restore " +
          esc(
            version(
              db.rules.find((r) => r.id === id),
              k,
            ).name,
          ) +
          "</button>",
      )
      .join("")}</div>`,
  );
}
function unskip(id) {
  delete m.changes[id];
  modal.close();
  save();
}
// Keep the checklist order independent of the chronological schedule.
function orderedBills(bank) {
  const list = rows.filter((b) => b.bank === bank);
  const ids = m.billOrder?.[bank];
  if (!ids) return list;
  const positions = new Map(ids.map((id, i) => [id, i]));
  return list.sort(
    (a, b) =>
      (positions.get(a.id) ?? Infinity) - (positions.get(b.id) ?? Infinity),
  );
}
const sameGroup = (a, b) => (a.actual === null) === (b.actual === null);
function place(b, bank, position) {
  const list = orderedBills(bank);
  const previous = list.map((x) => x.id);
  const others = list.filter((x) => x.id !== b.id);
  const peers = others.filter((x) => sameGroup(b, x));
  const at = peers[position];
  const offset = at
    ? others.indexOf(at)
    : peers.length
      ? others.indexOf(peers.at(-1)) + 1
      : others.length;
  others.splice(offset, 0, b);
  if (bank === b.bank && previous.every((id, i) => id === others[i].id))
    return false;
  m.billOrder ??= {};
  m.billOrder[bank] = others.map((x) => x.id);
  if (bank !== b.bank && m.billOrder[b.bank])
    m.billOrder[b.bank] = m.billOrder[b.bank].filter((id) => id !== b.id);
  return true;
}
function moveBill(b, bank, position) {
  if (bank === b.bank) {
    if (place(b, bank, position)) save();
    return;
  }
  const rule = db.rules.find((r) => r.id === b.id);
  const base = version(rule, k);
  const existing = m.changes[b.id] || base;
  const prompt = b.every
    ? pick(
        "Apply to",
        "moveScope",
        { once: "Only this period", future: "This and future periods" },
        m.changes[b.id] ? "once" : "future",
      )
    : "";
  form(
    "Move to " + esc(banks[bank]),
    "<p>" +
      esc(b.name) +
      " · " +
      euro(b.cost) +
      "</p>" +
      prompt +
      "<p>Payment status and amounts stay the same.</p>",
    () => {
      place(b, bank, position);
      if ($("moveScope")?.value === "once")
        m.changes[b.id] = { ...existing, bank };
      else {
        // A month-only price override must never become the new schedule.
        revise(rule, k, { ...base, bank });
        if (m.changes[b.id]) m.changes[b.id] = { ...existing, bank };
      }
      tab = bank;
    },
    "Move bill",
  );
}
function choosePosition(b) {
  const peers = orderedBills(b.bank).filter((x) => sameGroup(x, b));
  const current = peers.indexOf(b);
  const choices = peers.filter((x) => x !== b);
  form(
    "Move " + esc(b.name),
    pick(
      "Position in " + esc(banks[b.bank]),
      "billPosition",
      [...choices.map((x, i) => i + 1 + " · Before " + x.name), "Last"],
      current,
    ),
    () => {
      place(b, b.bank, num("billPosition"));
    },
    "Move bill",
  );
}
function clearMarker() {
  document
    .querySelectorAll(".board .insert-before,.board .insert-after,.board .over")
    .forEach((el) =>
      el.classList.remove("insert-before", "insert-after", "over"),
    );
}
function dropIndex(article, y, source, bank) {
  const list = Array.from(
    article.querySelectorAll(
      source.actual === null ? ".row:not(.done)" : ".row.done",
    ),
  ).filter((el) => el.getClientRects().length);
  if (!list.length) {
    article.classList.add("over");
    return orderedBills(bank).filter((x) => sameGroup(x, source)).length;
  }
  const pos = list.findIndex((el) => {
    const box = el.getBoundingClientRect();
    return y < box.top + box.height / 2;
  });
  const anchor = pos === -1 ? list.at(-1) : list[pos];
  anchor.classList.add(pos === -1 ? "insert-after" : "insert-before");
  return list
    .slice(0, pos === -1 ? list.length : pos)
    .filter((el) => el.dataset.bill !== source.id).length;
}
function edit(j) {
  const b = rows[j],
    rec = b?.every > 0;
  const r = b && db.rules.find((r) => r.id === b.id);
  form(
    b ? "Edit expense" : "Add expense",
    `<label>Name<input id=nm maxlength=64 required value="${esc(b?.name || "")}"></label>
 <div class=fields>${field("Total (€)", "amt", b?.total)}${pick("Your share", "split", { full: "Full amount", half: "50 / 50", custom: "Custom" }, !b || b.total === b.share ? "full" : money(b.total / 2) === b.share ? "half" : "custom")}</div>
 <div id=custom>${field("Your contribution (€)", "portion", b?.share ?? 0)}</div>
 <div class=fields>${pick("Account", "bank", Object.fromEntries(visibleBanks().map((i) => [i, banks[i]])), b?.bank ?? tab)}<label>Due day<input type=number id=day min=1 max=31 placeholder="Optional" value="${b ? b.day || "" : +m.start.slice(-2)}"></label></div>
 <div class=fields>${pick("Repeat", "repeat", b ? (rec ? { 1: "Monthly", 3: "Quarterly", 6: "Every six months", 12: "Yearly" } : { 0: "One-off" }) : frequencies, b?.every ?? 1)}
 ${rec ? pick("Apply to", "scope", { future: "This and future", once: "Only this period" }, m.changes[b.id] ? "once" : "future") : ""}</div>
 ${b && b.actual !== null ? field("Actual payment · your share (€)", "payment", b.actual) : ""}
 <label id=instalments>Number of instalments<input id=count type=number min=1 max=600 placeholder="Leave blank to repeat indefinitely" value="${b?.count ?? ""}"></label>
 <small id=effect></small>
 ${b ? '<div class=stack><button type=button class=danger onclick="removeBill(' + j + ',false)">' + (rec ? "Skip this period" : "Remove expense") + "</button>" + (rec ? '<button type=button class=danger onclick="removeBill(' + j + ',true)">Stop after this period</button>' : "") + "</div>" : "<p></p>"}`,
    () => {
      const name = $("nm").value.trim(),
        total = num("amt"),
        every = num("repeat"),
        bank = num("bank");
      const share =
        $("split").value === "full"
          ? total
          : $("split").value === "half"
            ? money(total / 2)
            : num("portion");
      if (!name || share > total) {
        alert("Enter a name and a share within the total.");
        return false;
      }
      const day = num("day");
      const cutoff =
        b && b.day === day
          ? (b.cutoff ??
            Number(db.months[b.anchor]?.start.slice(-2) || m.start.slice(-2)))
          : Number(m.start.slice(-2));
      const count = every ? num("count") : 0;
      const series = b?.count && b.every === every ? b.series : k;
      if (count && index(k) - index(series) >= count * every) {
        alert("The last instalment would be before this period.");
        return false;
      }
      if (
        rows.some(
          (a) =>
            a !== b &&
            cleanName(a.name) === cleanName(name) &&
            a.bank === bank &&
            a.total === total,
        ) &&
        !confirm("Possible duplicate in this account. Keep both bills?")
      )
        return false;
      const v = {
        ...(count ? { count, series } : {}),
        name,
        total,
        share,
        bank,
        day,
        every,
        ...(m.calendar ? {} : { cutoff }),
        anchor: b && every === b.every ? b.anchor : k,
      };
      if (!b)
        db.rules.push({
          id: crypto.randomUUID(),
          versions: [{ ...v, from: k }],
        });
      else {
        if ($("scope")?.value === "once") m.changes[b.id] = v;
        else {
          revise(r, k, v);
          delete m.changes[b.id];
        }
        if ($("payment")) m.paid[b.id] = num("payment");
      }
      tab = bank;
    },
  );
  function effect() {
    $("custom").hidden = $("split").value !== "custom";
    const once = $("scope")?.value === "once";
    $("repeat").disabled = once;
    if (once) $("repeat").value = b.every;
    $("instalments").hidden = once || !num("repeat");
    $("count").disabled = $("instalments").hidden;
    const next = r?.versions.find((v) => v.from > k);
    $("effect").textContent =
      once || !num("repeat")
        ? "Only " + monthName(k)
        : "From " +
          monthName(k) +
          (next
            ? " until the scheduled change in " + monthName(next.from)
            : " onward") +
          ". Later exceptions stay in place.";
    const amount = num("amt"),
      share =
        $("split").value === "half"
          ? money(amount / 2)
          : $("split").value === "custom"
            ? num("portion")
            : amount;
    $("effect").textContent +=
      " Your share: " + (b ? euro(b.share) + " → " : "") + euro(share) + ".";
    if (!$("count").disabled && $("count").validity.valid && num("count"))
      $("effect").textContent +=
        " Last instalment: " +
        monthName(
          shift(
            b?.count && b.every === num("repeat") ? b.series : k,
            (num("count") - 1) * num("repeat"),
          ),
        );
  }
  modal.querySelector("form").oninput = effect;
  effect();
}
function removeBill(j, stop) {
  const b = rows[j],
    r = db.rules.find((x) => x.id === b.id);
  if (
    !confirm(
      stop
        ? "Keep this bill here and cancel all future occurrences?"
        : "Remove this period’s expense and payment confirmation?",
    )
  )
    return;
  if (stop) {
    r.versions = r.versions.filter((v) => v.from <= k);
    revise(r, shift(k), { ...version(r, k), stop: true });
  } else if (b.every) m.changes[b.id] = null;
  else db.rules = db.rules.filter((x) => x.id !== b.id);
  if (!stop) delete m.paid[b.id];
  modal.close();
  save();
}
Object.assign(window, {
  logout,
  historyDialog,
  mode,
  openCopy,
  loadCopy,
  modePersonal() {
    localStorage.setItem(prefix + "mode", "personal");
    location.reload();
  },
  backup,
  restore,
  targetAmount,
  updateTarget,
  edit,
  removeBill,
  unskip,
  modal,
});
function fullOrder() {
  const order = db.order ?? [];
  return [
    ...order,
    ...banks.map((_, i) => i).filter((i) => !order.includes(i)),
  ];
}
function visibleBanks() {
  return fullOrder().filter(
    (i) => !(db.hidden ?? [3]).includes(i) || rows.some((b) => b.bank === i),
  );
}
function moveColumn(from, to) {
  const order = fullOrder();
  const dest = order.indexOf(to);
  if (dest < 0 || !order.includes(from) || from === to) return;
  order.splice(order.indexOf(from), 1);
  order.splice(dest, 0, from);
  db.order = order;
  save();
}
function adjustWidths(widths) {
  db.widths = widths;
  save();
}
function column(id) {
  const adding = id === undefined;
  form(
    adding ? "Add account column" : "Edit account column",
    '<label>Account name<input id=columnName required maxlength=40 placeholder="e.g. Joint account" value="' +
      esc(adding ? "" : banks[id]) +
      '"></label><small>' +
      (adding
        ? "Drag bills here or add them directly."
        : "Renaming updates this account across all months.") +
      "</small><p role=alert id=columnError class=danger></p>" +
      (!adding
        ? rows.some((b) => b.bank === id)
          ? "<small>Move all bills out of this account before removing its column.</small>"
          : visibleBanks().length > 1
            ? "<button type=button class=danger id=removeColumn>Remove empty column</button>"
            : ""
        : ""),
    () => {
      const name = $("columnName").value.trim().replace(/\s+/g, " ");
      const found = banks.findIndex((n) => cleanName(n) === cleanName(name));
      if (
        !name ||
        (found >= 0 &&
          found !== id &&
          (!adding || visibleBanks().includes(found)))
      ) {
        $("columnError").textContent = name
          ? "That account already has a column."
          : "Enter an account name.";
        return false;
      }
      if (!adding && $("position")) {
        const order = fullOrder(),
          dest = order.indexOf(visibleBanks()[num("position")]);
        order.splice(order.indexOf(id), 1);
        order.splice(dest, 0, id);
        db.order = order;
      }
      db.banks = [...banks];
      tab = adding ? (found < 0 ? banks.length : found) : id;
      db.banks[tab] = name;
      db.hidden = (db.hidden ?? [3]).filter((i) => i !== tab);
    },
    adding ? "Add column" : "Save",
  );
  if (!adding && visibleBanks().length > 1) {
    const order = visibleBanks();
    $("columnName").parentNode.insertAdjacentHTML(
      "afterend",
      pick(
        "Column position",
        "position",
        order.map((_, i) => "Position " + (i + 1)),
        order.indexOf(id),
      ),
    );
  }
  if ($("removeColumn"))
    $("removeColumn").onclick = () => {
      db.hidden = [...new Set([...(db.hidden ?? [3]), id])];
      tab = 0;
      modal.close();
      save();
    };
  $("columnName").focus();
}
function render() {
  banks = db.banks || defaultBanks;
  m = db.months[k];
  rows = m ? occurrences(db, k).rows : [];
  t = m ? totals(db, k) : null;
  if (!visibleBanks().includes(tab)) tab = visibleBanks()[0] ?? 0;
  document.body.className =
    (light ? "light" : "dark") + (compact ? " compact" : "");
  root.render(<App />);
}
if (!cloud) snapshot(raw);
function App() {
  const next =
    m && (db.months[shift(k)]?.start || dateAt(shift(k), +m.start.slice(-2)));
  let end = next && new Date(next + "T12:00");
  if (end) end.setDate(end.getDate() - 1);
  const switchTheme = "Switch to " + (light ? "dark" : "light") + " mode";
  return (
    <>
      <header>
        <div className="wrap top">
          <div className="brand">
            <span>
              <Layers size={21} />
            </span>
            Ledger
          </div>
          <nav>
            {["Budget", "Dashboard"].map((name, i) => (
              <Button
                key={name}
                aria-pressed={dash === !!i}
                variant={dash === !!i ? "outline" : "ghost"}
                size="sm"
                onClick={() => {
                  dash = !!i;
                  render();
                }}
              >
                {i ? <ChartNoAxesColumn /> : <Wallet />}
                {name}
              </Button>
            ))}
          </nav>
          <div className="flex items-center gap-1">
            {imported && <Badge variant="secondary">Ledger copy</Badge>}
            {!personal && (
              <Button
                size="sm"
                variant="ghost"
                className="sample"
                onClick={preview ? () => location.assign("/") : mode}
              >
                {preview ? "Exit demo" : "Sample · My budget"}
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              aria-label={switchTheme}
              title={switchTheme}
              onClick={theme}
            >
              {light ? <Moon /> : <Sun />}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Settings"
              onClick={settings}
            >
              <Settings />
            </Button>
          </div>
        </div>
      </header>
      <main className="wrap">
        {preview && (
          <p className="my-3 text-sm">
            Demo · Changes are temporary.{" "}
            <a href="/" className="underline">
              Return to my budget
            </a>
          </p>
        )}
        {cloud && (
          <div role="status" className="my-3 text-sm">
            {syncError ? (
              <p className="warning">
                Unsaved changes. {syncError}{" "}
                <button onClick={backup}>Download your edits</button> before you{" "}
                <a href="/">reload</a>.
              </p>
            ) : saving ? (
              "Saving…"
            ) : offline ? (
              "Cannot refresh. Check your connection or reload to sign in."
            ) : revision ? (
              "Saved to cloud"
            ) : (
              "Your new budget is empty. You can also restore a Ledger backup in Settings."
            )}
          </div>
        )}
        {backupFailed && (
          <p className="warning">
            Automatic backup failed. Saved in this browser only. Download a
            backup in Settings.
          </p>
        )}
        {undoStack.length > 0 && (
          <Button className="undo" size="sm" variant="outline" onClick={undo}>
            Undo
          </Button>
        )}
        {!m ? (
          <Card className="p-8 max-w-xl mx-auto mt-16">
            <h1>Welcome to Ledger</h1>
            <p>
              Start with your payday and take-home pay. Rename your accounts,
              add bills and choose how much to save or invest.
            </p>
            <Button onClick={payday}>Start budget</Button>
            {cloud && (
              <Button
                variant="outline"
                onClick={() => location.assign("/?demo")}
              >
                Explore a sample budget
              </Button>
            )}
          </Card>
        ) : (
          <>
            <div className="heading">
              <div>
                <h1>
                  {dash ? (
                    "Financial overview"
                  ) : (
                    <label>
                      {monthName(k)}
                      <ChevronDown size={20} />
                      <select
                        aria-label="Budget period"
                        value={k}
                        onChange={(e) => {
                          k = e.target.value;
                          render();
                        }}
                      >
                        {keys()
                          .reverse()
                          .map((x) => (
                            <option key={x} value={x}>
                              {monthName(x)}
                            </option>
                          ))}
                      </select>
                    </label>
                  )}
                </h1>
                <small>
                  {dash ? (
                    <label>
                      Through{" "}
                      <select
                        className="through"
                        aria-label="Overview period"
                        value={k}
                        onChange={(e) => {
                          k = e.target.value;
                          render();
                        }}
                      >
                        {keys()
                          .reverse()
                          .map((x) => (
                            <option key={x} value={x}>
                              {monthName(x)}
                            </option>
                          ))}
                      </select>
                    </label>
                  ) : m.calendar ? (
                    "Original calendar month"
                  ) : (
                    fmt(m.start) +
                    " – " +
                    end.toLocaleDateString("en-GB", {
                      day: "numeric",
                      month: "short",
                    }) +
                    " · Payday to payday"
                  )}
                </small>
              </div>
              <div className="actions">
                {dash ? (
                  <>
                    <select
                      aria-label="History range"
                      value={range}
                      onChange={(e) => {
                        range = +e.target.value;
                        render();
                      }}
                    >
                      {[6, 12, 0].map((n) => (
                        <option key={n} value={n}>
                          {n ? n + " paydays" : "All history"}
                        </option>
                      ))}
                    </select>
                    <Button onClick={balances}>
                      <Plus />
                      Update balances
                    </Button>
                  </>
                ) : (
                  <>
                    <Button variant="outline" onClick={funding}>
                      Transfers
                    </Button>
                    <Button variant="outline" onClick={payday}>
                      <CalendarPlus />
                      New payday
                    </Button>
                    <Button className="primary" onClick={() => edit(-1)}>
                      <Plus />
                      Add expense
                    </Button>
                  </>
                )}
              </div>
            </div>
            {dash ? <Dashboard /> : <Budget />}
          </>
        )}
      </main>
    </>
  );
}
function Upcoming({ dated }) {
  const now = new Date(),
    date = (n) => {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + n);
      return (
        d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate())
      );
    };
  const groups = ["Needs confirmation", "Due soon", "Later"]
    .map((name, i) => ({
      name,
      items: dated.filter(
        (b) => (b.date < date(0) ? 0 : b.date <= date(7) ? 1 : 2) === i,
      ),
    }))
    .filter((g) => g.items.length);
  const [choice, choose] = React.useState("Due soon");
  const current = groups.find((g) => g.name === choice) || groups[0];
  return (
    <Card className="upcoming">
      <select
        aria-label="Payment timing"
        value={current.name}
        onChange={(e) => choose(e.target.value)}
      >
        {groups.map((g) => (
          <option key={g.name} value={g.name}>
            {g.name} ({g.items.length})
          </option>
        ))}
      </select>
      <div className="strip">
        {current.items.map((b) => (
          <div key={b.id} className="quick">
            <Checkbox
              aria-label={"Confirm " + b.name}
              checked={false}
              onCheckedChange={() => toggle(rows.indexOf(b))}
            />
            <button onClick={() => edit(rows.indexOf(b))}>
              <span>
                {b.name}
                <small>
                  {fmt(b.date)} · {banks[b.bank]}
                </small>
              </span>
              <b>{euro(b.share)}</b>
            </button>
          </div>
        ))}
      </div>
    </Card>
  );
}
function Budget() {
  const due = rows.filter((b) => b.actual === null),
    dated = due.filter((b) => b.date),
    accounts = visibleBanks();
  const suspects = duplicates(rows);
  const labels = ["Spending money", "Income", "Expenses", ...title];
  const hints = [
    "Payday allocation",
    "Take-home pay",
    "Your share",
    ...m.plans.map((p) =>
      p.actual
        ? euro(p.actual) + " confirmed"
        : p.mode === "percent"
          ? money(p.value) + "% after bills"
          : "Fixed amount",
    ),
  ];
  return (
    <>
      <Card className="metrics">
        {[t.free, m.income, t.expense, ...t.planned].map((n, j) => {
          const Icon = [
            Wallet,
            ArrowDownLeft,
            ReceiptText,
            PiggyBank,
            TrendingUp,
          ][j];
          return (
            <button key={j} className="metric" onClick={() => info(j)}>
              {!j && (
                <svg className="wave" viewBox="0 0 360 160" aria-hidden="true">
                  {Array.from({ length: 32 }, (_, i) => (
                    <path
                      key={i}
                      d={`M-20 ${121 + i * 2} Q110 ${194 + i} 195 ${103 + i * 2} T395 ${36 + i * 4}`}
                      stroke="white"
                      opacity=".28"
                      fill="none"
                    />
                  ))}
                </svg>
              )}
              <span>
                <Icon size={16} />
                {labels[j]}
                {!j && <ArrowUpRight size={16} className="ml-auto" />}
              </span>
              <strong className={!j ? "big" : ""}>{euro(n)}</strong>
              <small>{hints[j]}</small>
            </button>
          );
        })}
      </Card>
      {suspects.length > 0 && (
        <div className="warning">
          Possible duplicates ·{" "}
          {[
            ...new Set(
              suspects.map(
                (b) => b.name + " · " + banks[b.bank] + " · " + euro(b.total),
              ),
            ),
          ].join(", ")}
          . Review before funding.
        </div>
      )}
      {!!dated.length && <Upcoming key={k} dated={dated} />}
      <div className="section">
        <h2>
          Payment checklist{" "}
          <Badge variant="secondary">
            {rows.length - due.length} of {rows.length} paid
          </Badge>
        </h2>
        <div className="actions boardtools">
          {m.billOrder && (
            <Button
              size="sm"
              variant="ghost"
              title="Reset all columns in this period"
              onClick={() => {
                delete m.billOrder;
                save();
              }}
            >
              Sort by date
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => column()}>
            <Plus />
            Add column
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-pressed={compact}
            onClick={() => {
              compact = !compact;
              localStorage.setItem("ledger2.compact", compact ? "yes" : "no");
              render();
            }}
          >
            {compact ? "Roomy view" : "Compact view"}
          </Button>
          <Button variant="ghost" size="sm" onClick={schedules}>
            <Repeat2 />
            Schedules
          </Button>
        </div>
      </div>
      <div className="mobile">
        {accounts.map((j) => (
          <Button
            key={j}
            size="sm"
            variant={tab === j ? "secondary" : "ghost"}
            onClick={() => {
              tab = j;
              render();
            }}
          >
            {banks[j]}
          </Button>
        ))}
      </div>
      <Board
        accounts={accounts}
        names={banks}
        widths={db.widths ?? {}}
        onWidths={adjustWidths}
        onMove={moveColumn}
        Account={Account}
        active={tab}
      />
    </>
  );
}
function Bill({ bill: b }) {
  const j = rows.indexOf(b),
    paid = b.actual !== null;
  return (
    <div
      className={"row " + (paid ? "done" : "")}
      draggable
      onDragStart={(e) => {
        drag = b;
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", "bill");
      }}
      data-bill={b.id}
      onDragEnd={() => {
        drag = null;
        clearMarker();
      }}
    >
      <button
        className="handle"
        aria-label={"Reorder " + b.name}
        title="Drag to reorder · Use ↑ or ↓ · Click to pick a position"
        onClick={() => choosePosition(b)}
        onKeyDown={(e) => {
          const delta = { ArrowUp: -1, ArrowDown: 1 }[e.key];
          if (!delta) return;
          e.preventDefault();
          const peers = orderedBills(b.bank).filter((x) => sameGroup(x, b));
          const next = peers.indexOf(b) + delta;
          if (peers[next]) {
            moveBill(b, b.bank, next);
            requestAnimationFrame(() => e.target.focus());
          }
        }}
      >
        <GripVertical size={16} />
      </button>
      <Checkbox
        className="check"
        aria-label={"Paid · " + b.name}
        checked={paid}
        onCheckedChange={() => toggle(j)}
      />
      <button className="item" onClick={() => edit(j)}>
        <span>
          {b.name}
          <small>
            {fmt(b.date)}
            {b.share !== b.total
              ? " · Shared · " + euro(b.total) + " total"
              : ""}
            {b.count ? " · " + b.number + " of " + b.count : ""}
            {b.every === 0 ? " · Once" : ""}
            {b.cost !== b.share ? " · Planned " + euro(b.share) : ""}
          </small>
        </span>
        <b>{euro(b.cost)}</b>
      </button>
    </div>
  );
}
function Account({ j, name, grip, dragProps, dropColumn, divider }) {
  const list = orderedBills(j),
    paid = list.filter((b) => b.actual !== null),
    due = list.filter((b) => b.actual === null);
  const show = (b) => <Bill key={b.id} bill={b} />;
  return (
    <article
      className={j === tab ? "visible-account" : ""}
      onDragOver={(e) => {
        e.preventDefault();
        clearMarker();
        if (drag) dropIndex(e.currentTarget, e.clientY, drag, j);
        else e.currentTarget.classList.add("over");
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) clearMarker();
      }}
      onDrop={(e) => {
        e.preventDefault();
        clearMarker();
        if (dropColumn() || !drag) return;
        const source = drag;
        drag = null;
        const position = dropIndex(e.currentTarget, e.clientY, source, j);
        clearMarker();
        moveBill(source, j, position);
      }}
    >
      <Card className="accountCard gap-0 py-0">
        <div className="account" {...dragProps}>
          <div className="line">
            <h2>
              {grip}
              <button
                className="accountName"
                title="Edit account column"
                aria-label={"Edit column " + name}
                onClick={() => column(j)}
              >
                <span className={"logo logo" + j}>{name.slice(0, 1)}</span>
                {name}
                <ChevronDown size={14} />
              </button>
            </h2>
            <strong>{euro(sum(list.map((b) => b.cost)))}</strong>
          </div>
          <Progress
            aria-label={name + " payment progress"}
            className="h-1.5 my-3"
            value={(100 * paid.length) / (list.length || 1)}
          />
          <div className="line">
            <small>
              {paid.length} of {list.length} paid
            </small>
            <small>{euro(sum(due.map((b) => b.share)))} unpaid</small>
          </div>
        </div>
        {due.map(show)}
        {!!paid.length && (
          <details>
            <summary>
              <CheckCheck size={16} />
              Paid ({paid.length})<ChevronDown size={15} className="ml-auto" />
            </summary>
            {paid.map(show)}
          </details>
        )}
        <Separator />
        <Button
          variant="ghost"
          className="add"
          onClick={() => {
            tab = j;
            edit(-1);
          }}
        >
          <Plus />
          Add bill
        </Button>
      </Card>
      {divider}
    </article>
  );
}
function Highlights({ history }) {
  const latest = history.at(-1),
    prev = history.at(-2),
    year = keys().filter((x) => x <= k && x.startsWith(k.slice(0, 4)));
  const rate = (h) => (h.income ? (100 * h.actual) / h.income : null);
  const delta = (a, b) =>
    a == null || b == null ? "—" : (a > b ? "+" : "") + euro(a - b);
  const tiles = [
    [
      "Portfolio",
      latest.balance == null ? "No balance yet" : euro(latest.balance),
      delta(latest.balance, prev?.balance),
    ],
    [
      "Average income",
      euro(sum(history.map((h) => h.income)) / history.length),
      delta(latest.income, prev?.income),
    ],
    [
      "Average expenses",
      euro(sum(history.map((h) => h.bills)) / history.length),
      delta(latest.bills, prev?.bills),
    ],
    [
      "Confirmed savings rate",
      rate(latest) == null ? "—" : rate(latest).toFixed(1) + "%",
      prev && rate(prev) != null && rate(latest) != null
        ? (rate(latest) - rate(prev)).toFixed(1) + " pp"
        : "—",
    ],
  ];
  return (
    <>
      <div className="tiles">
        {tiles.map(([name, value, d]) => (
          <Card key={name} className="gap-1 p-4">
            <small>{name}</small>
            <h2>{value}</h2>
            <small>
              {d === "—"
                ? "No comparison"
                : d + " · " + latest.label + " vs " + prev.label}
            </small>
          </Card>
        ))}
      </div>
      <p className="year">
        {k.slice(0, 4)} through {latest.label.slice(0, 3)} ·{" "}
        {euro(sum(year.map((x) => db.months[x].income)))} income ·{" "}
        {euro(sum(year.map((x) => totals(db, x).expense)))} expenses ·{" "}
        {euro(
          sum(year.flatMap((x) => db.months[x].plans.map((p) => p.actual))),
        )}{" "}
        confirmed transfers
      </p>
    </>
  );
}
function AllocationChart({ history, part, single }) {
  const amount = (a) => (part < 0 ? sum(a) : a[part]);
  const data = history.map((h) => [amount(h.plans), amount(h.transfers)]);
  const max = Math.max(1, ...data.flat());
  return (
    <div className="allocation">
      <small>
        {single
          ? "Record a second balance to see the portfolio trend."
          : "Record balances for two months to see a portfolio trend."}
      </small>
      <h3>Contributions</h3>
      <div className="flex items-center gap-2">
        <span className="dot" />
        Planned <span className="dot bills ml-2" />
        Confirmed
      </div>
      <div className="bars">
        {data.map((pair, i) => (
          <div key={i}>
            {pair.map((n, j) => (
              <i
                key={j}
                aria-label={
                  history[i].label +
                  " " +
                  (j ? "confirmed " : "planned ") +
                  euro(n)
                }
                title={history[i].label + " · " + euro(n)}
                style={{ height: (n * 100) / max + "%" }}
              />
            ))}
          </div>
        ))}
      </div>
      <div className="axis">
        {history.map((h, i) => (
          <span key={i}>
            {history.length <= 6 || i % 2 === 0 ? h.label.slice(0, 3) : ""}
          </span>
        ))}
      </div>
      <small>
        {history.at(-1).label} · {euro(data.at(-1)[0])} planned ·{" "}
        {euro(data.at(-1)[1])} confirmed
      </small>
    </div>
  );
}
function Dashboard() {
  const [series, selectSeries] = React.useState("Combined");
  const accountIndex = ["Savings", "Investments"].indexOf(series);

  const history = keys()
    .filter((x) => x <= k)
    .slice(-range)
    .map((x) => {
      const p = db.months[x],
        a = totals(db, x);
      return {
        label: fmt(p.start, { month: "short", year: "2-digit" }),
        income: p.income,
        bills: a.expense,
        plans: a.planned,
        actual: sum(p.plans.map((q) => q.actual)),
        transfers: p.plans.map((q) => q.actual),
        parts: p.balances,
        balance: p.balances ? sum(p.balances) : null,
      };
    });
  const chart = history.slice(-12),
    snapshots = chart.filter((h) => h.balance !== null);
  const v = snapshots.map((h) =>
      accountIndex < 0 ? h.balance : h.parts[accountIndex],
    ),
    min = Math.min(...v) - 400,
    max = Math.max(...v) + 400;
  const pts = v.map(
    (y, j) =>
      (v.length === 1 ? 250 : (500 * j) / (v.length - 1)) +
      "," +
      (170 - (160 * (y - min)) / (max - min)),
  );
  const change = v.at(-1) - v.at(-2),
    peak = Math.max(1, ...chart.flatMap((h) => [h.income, h.bills]));
  const axis = (items) => (
    <div className="axis">
      {items.map((h, j) => (
        <span key={j}>
          {items.length <= 6 || j % 2 === 0 ? h.label.slice(0, 3) : ""}
        </span>
      ))}
    </div>
  );
  return (
    <>
      <Highlights history={history} />
      <div className="charts">
        <Card className="p-5 gap-2 min-w-0 portfolio">
          <h3>
            <TrendingUp size={17} />
            <select
              aria-label="Portfolio chart"
              value={series}
              onChange={(e) => selectSeries(e.target.value)}
            >
              {["Combined", "Savings", "Investments"].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </h3>
          <div className="line flex-wrap">
            <h1>
              {m.balances
                ? euro(v.at(-1))
                : v.length
                  ? euro(v.at(-1)) + " · " + snapshots.at(-1).label
                  : "Portfolio balances"}
            </h1>
            {m.balances && v.length > 1 && (
              <Badge variant="secondary">
                {change >= 0 ? "+" : ""}
                {euro(change)} vs {snapshots.at(-2).label}
              </Badge>
            )}
          </div>
          <small>
            {m.balances
              ? euro(m.balances[0]) +
                " savings · " +
                euro(m.balances[1]) +
                " investments"
              : "No balances recorded for " +
                monthName(k) +
                ". Plans and transfers don’t establish account balances."}
          </small>
          {accountIndex < 0 && m.balances && v.length > 1 && m.flows && (
            <small>
              Deposits {euro(m.flows[0])} · Withdrawals {euro(m.flows[1])} ·
              Value change excluding flows{" "}
              {euro(change - m.flows[0] + m.flows[1])}
            </small>
          )}
          {!m.balances && (
            <Button variant="outline" className="self-start" onClick={balances}>
              Add {monthName(k)} balances
            </Button>
          )}
          {v.length < 2 && (
            <AllocationChart
              history={chart}
              part={accountIndex}
              single={v.length === 1}
            />
          )}
          {v.length >= 2 && (
            <>
              <svg
                className="plot"
                viewBox="-8 0 516 180"
                preserveAspectRatio="none"
                role="img"
                aria-label="Portfolio balance by payday"
              >
                <defs>
                  <linearGradient id="g" x2="0" y2="1">
                    <stop stopColor="currentColor" stopOpacity=".25" />
                    <stop offset="1" stopColor="currentColor" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <polygon
                  points={"0,180 " + pts.join(" ") + " 500,180"}
                  fill="url(#g)"
                />
                <polyline
                  points={pts.join(" ")}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3"
                />
                {pts.map((p, j) => (
                  <circle
                    key={j}
                    cx={p.split(",")[0]}
                    cy={p.split(",")[1]}
                    r="5"
                    stroke="currentColor"
                    strokeWidth="3"
                    fill="var(--card)"
                  >
                    <title>
                      {snapshots[j].label} · {euro(v[j])}
                    </title>
                  </circle>
                ))}
              </svg>
              {axis(snapshots)}
            </>
          )}
        </Card>
        <Card className="p-5 gap-2 min-w-0">
          <h3>
            <ChartNoAxesColumn size={17} />
            Income & expenses
          </h3>
          <div className="flex items-center gap-2 my-1">
            <span className="dot" /> Income <span className="dot bills ml-3" />{" "}
            Your bills
          </div>
          <small>
            Allocation rate ·{" "}
            {m.income
              ? ((sum(t.planned) * 100) / m.income).toFixed(1) + "%"
              : "—"}
          </small>
          <div className="bars">
            {chart.map((h, i) => (
              <div key={i}>
                {[h.income, h.bills].map((n, j) => (
                  <i
                    key={j}
                    title={euro(n)}
                    style={{ height: (n * 100) / peak + "%" }}
                  />
                ))}
              </div>
            ))}
          </div>
          {axis(chart)}
        </Card>
      </div>
      <div className="section">
        <h2>Payday history</h2>
        <small>
          {history.length > 12 ? "Charts show latest 12 · " : ""}
          {history[0].label} – {history.at(-1).label}
        </small>
      </div>
      <Card className="p-0 overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              {[
                "Payday",
                "Income",
                "Expenses",
                "Savings plan",
                "Investment plan",
                "Confirmed",
                "Portfolio",
              ].map((n) => (
                <TableHead key={n}>{n}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {history
              .slice()
              .reverse()
              .map((h) => (
                <TableRow key={h.label}>
                  <TableCell>{h.label}</TableCell>
                  {[h.income, h.bills, ...h.plans, h.actual, h.balance].map(
                    (x, i) => (
                      <TableCell key={i}>
                        {x === null ? "—" : euro(x)}
                      </TableCell>
                    ),
                  )}
                </TableRow>
              ))}
          </TableBody>
        </Table>
      </Card>
      <small className="mt-4">
        Confirmed includes savings and investment transfers. Portfolio changes
        include deposits, withdrawals and market movements. Only recorded
        balances are plotted.
      </small>
    </>
  );
}
if (cloud) {
  refresh(true).then((loaded) => {
    if (!loaded) return;
    setInterval(() => refresh(), 15000);
    document.addEventListener("visibilitychange", () => refresh());
    window.addEventListener("pageshow", (event) => {
      if (event.persisted) location.reload();
    });
    window.addEventListener("beforeunload", (event) => {
      if (saving || syncError) {
        event.preventDefault();
        event.returnValue = true;
      }
    });
  });
} else render();
