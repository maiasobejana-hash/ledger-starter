// Months are identified by their starting payday. Recurrences use calendar month indices.
const defaultBanks = ["Main", "Bills", "Everyday", "Other"];
let banks = defaultBanks;
const money = (x) => Math.round((x + Number.EPSILON) * 100) / 100;
const ym = (d) => d.slice(0, 7);
const index = (k) => Number(k.slice(0, 4)) * 12 + Number(k.slice(5, 7)) - 1;
const pad = (n) => String(n).padStart(2, "0");
function shift(k, n = 1) {
  const x = index(k) + n;
  return Math.floor(x / 12) + "-" + pad((x % 12) + 1);
}
function dateAt(k, day) {
  return (
    k +
    "-" +
    pad(Math.min(day, new Date(+k.slice(0, 4), +k.slice(5), 0).getDate()))
  );
}
function period(start, income, previous) {
  return {
    start,
    income,
    ...(previous?.billOrder
      ? { billOrder: structuredClone(previous.billOrder) }
      : {}),
    plans: previous
      ? previous.plans.map((p) => ({ ...p, actual: 0 }))
      : [
          { mode: "percent", value: 0, actual: 0 },
          { mode: "percent", value: 0, actual: 0 },
        ],
    balances: null,
    changes: {},
    paid: {},
  };
}
const cleanName = (name) => name.trim().replace(/\s+/g, " ").toLowerCase();
function duplicates(rows) {
  const seen = new Set(),
    ids = new Set();
  for (const b of rows) {
    const group = JSON.stringify([cleanName(b.name), b.bank, money(b.total)]);
    if (seen.has(group)) ids.add(group);
    seen.add(group);
  }
  return rows.filter((b) =>
    ids.has(JSON.stringify([cleanName(b.name), b.bank, money(b.total)])),
  );
}
const version = (r, k) => r.versions.filter((v) => v.from <= k).at(-1);
function occurrences(db, k) {
  const month = db.months[k],
    rows = [],
    omitted = [];
  const firstPayday = Object.keys(db.months)
    .filter((x) => x <= k && !db.months[x].calendar)
    .sort()[0];
  const defaultCutoff = Number(
    (db.months[firstPayday] || month).start.slice(-2),
  );
  for (const r of db.rules) {
    const v = version(r, k);
    if (!v || (!v.every && v.from !== k)) continue;
    const gap = v.every ? (index(k) - index(v.anchor)) % v.every : 0;
    if (v.stop || gap || month.changes[r.id] === null) {
      omitted.push([
        v.name,
        v.stop
          ? "Ended " + v.from
          : gap
            ? "Next budget " + shift(k, v.every - gap)
            : "Skipped once",
      ]);
      continue;
    }
    if (v.count && index(k) - index(v.series) >= v.count * v.every) {
      omitted.push([v.name, "Instalments finished"]);
      continue;
    }
    const b = { ...(month.changes[r.id] || v), id: r.id };
    // Keep the first bill's calendar month offset when payday moves by a day.
    // Otherwise a debit on the 24th can be assigned twice or skipped entirely.
    const origin = db.months[b.anchor];
    const cutoff =
      b.cutoff ??
      (origin && !origin.calendar
        ? Number(origin.start.slice(-2))
        : defaultCutoff);
    b.cutoff = cutoff;
    if (b.count) b.number = 1 + (index(k) - index(b.series)) / b.every;
    b.date = b.day
      ? dateAt(!month.calendar && b.day < cutoff ? shift(k) : k, b.day)
      : "";
    b.actual = month.paid[r.id] ?? null;
    b.cost = b.actual ?? b.share;
    rows.push(b);
  }
  return {
    rows: rows.sort((a, b) => (a.date || "z").localeCompare(b.date || "z")),
    omitted,
  };
}
function totals(db, k) {
  const m = db.months[k],
    rows = occurrences(db, k).rows;
  const expense = money(rows.reduce((a, b) => a + b.cost, 0)),
    base = Math.max(0, m.income - expense);
  const planned = m.plans.map((p) =>
    p.mode === "percent" ? money((base * p.value) / 100) : p.value,
  );
  const reserved = planned.map((x, j) => Math.max(x, m.plans[j].actual));
  return {
    expense,
    planned,
    reserved,
    free: money(m.income - expense - reserved[0] - reserved[1]),
  };
}
function revise(r, k, v) {
  r.versions = r.versions
    .filter((x) => x.from !== k)
    .concat({ ...v, from: k })
    .sort((a, b) => a.from.localeCompare(b.from));
}
function empty() {
  return { format: 2, months: {}, rules: [] };
}
function demo() {
  const db = empty();
  let bills = [
    ["Rent", 850, 0, "1 Feb", false, 2],
    ["Health insurance", 160, 0, "3 Feb"],
    ["Electricity", 90, 0, "8 Feb", false, 2],
    ["Groceries", 400, 0, "22 Jan", true],
    ["Internet", 30, 0, "26 Jan", true, 2],
    ["Cloud storage", 10, 1, "28 Jan"],
    ["Design tools", 45, 1, "2 Feb"],
    ["Phone plan", 25, 1, "12 Feb"],
    ["Bank plan", 10, 1, "22 Jan", true],
    ["Gym", 60, 2, "29 Jan"],
    ["Music", 12, 2, "4 Feb"],
    ["Streaming", 18, 2, "10 Feb"],
    ["Train pass", 250, 2, "22 Jan", true],
    ["Bike lease", 40, 2, "26 Jan", true],
  ];
  const k = "2030-01";
  db.months[k] = period(k + "-22", 4000);
  db.months[k].plans[0].value = 15;
  db.months[k].plans[1].value = 10;
  db.months[k].balances = [9100, 12850];
  bills.forEach(([name, share, bank, date, paid, mult], i) => {
    const id = "demo" + i;
    db.rules.push({
      id,
      versions: [
        {
          name,
          share,
          total: share * (mult || 1),
          bank,
          day: parseInt(date),
          every: 1,
          anchor: k,
          from: k,
        },
      ],
    });
    if (paid) db.months[k].paid[id] = share;
  });
  [
    [3700, 1950, 18000],
    [4100, 2100, 19100],
    [3850, 2050, 18650],
    [4300, 2000, 19900],
    [3900, 1900, 20800],
  ].forEach(([income, share, value], i) => {
    const from = shift(k, i - 5),
      id = "history" + i,
      m = period(from + "-22", income);
    db.months[from] = m;
    m.balances = [8000, value - 8000];
    db.rules.push({
      id,
      versions: [
        {
          name: "Sample bills",
          share,
          total: share,
          bank: 0,
          day: 26,
          every: 0,
          anchor: from,
          from,
        },
      ],
    });
    m.paid[id] = share;
    m.plans.forEach((p, j) => (p.actual = totals(db, from).planned[j]));
  });
  return db;
}
function valid(db) {
  const amount = (n) => Number.isFinite(n) && n >= 0;
  const month = (x) =>
    typeof x === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(x);
  const bill = (v) =>
    (v.count == null ||
      (Number.isInteger(v.count) &&
        v.count > 0 &&
        v.count <= 600 &&
        month(v.series) &&
        v.every > 0)) &&
    (v.cutoff === undefined ||
      (Number.isInteger(v.cutoff) && v.cutoff > 0 && v.cutoff <= 31)) &&
    typeof v.name === "string" &&
    amount(v.total) &&
    amount(v.share) &&
    v.share <= v.total &&
    month(v.anchor) &&
    Number.isInteger(v.bank) &&
    v.bank >= 0 &&
    v.bank < (db.banks || defaultBanks).length &&
    [0, 1, 3, 6, 12].includes(v.every) &&
    Number.isInteger(v.day) &&
    v.day >= 0 &&
    v.day <= 31;
  const object = (o) => o && Object.getPrototypeOf(o) === Object.prototype;
  if (db.format !== 2 || !object(db.months) || !Array.isArray(db.rules))
    return false;
  if (
    db.banks !== undefined &&
    (!Array.isArray(db.banks) ||
      db.banks.length < 4 ||
      !db.banks.every(
        (n) => typeof n === "string" && cleanName(n) && n.length <= 40,
      ) ||
      new Set(db.banks.map(cleanName)).size !== db.banks.length)
  )
    return false;
  if (
    db.hidden !== undefined &&
    (!Array.isArray(db.hidden) ||
      !db.hidden.every(
        (i) =>
          Number.isInteger(i) &&
          i >= 0 &&
          i < (db.banks || defaultBanks).length,
      ))
  )
    return false;
  const isBank = (i) =>
    Number.isInteger(i) && i >= 0 && i < (db.banks || defaultBanks).length;
  if (
    db.order !== undefined &&
    (!Array.isArray(db.order) ||
      !db.order.every(isBank) ||
      new Set(db.order).size !== db.order.length)
  )
    return false;
  if (
    db.widths !== undefined &&
    (!object(db.widths) ||
      !Object.entries(db.widths).every(
        ([i, n]) => isBank(+i) && Number.isFinite(n) && n > 0,
      ))
  )
    return false;
  const ids = new Set();
  for (const r of db.rules) {
    if (
      typeof r.id !== "string" ||
      !/^[a-zA-Z0-9-]+$/.test(r.id) ||
      r.id in {} ||
      ids.has(r.id) ||
      !Array.isArray(r.versions) ||
      !r.versions.length ||
      !r.versions.every((v) => month(v.from) && bill(v))
    )
      return false;
    ids.add(r.id);
  }
  for (const [k, m] of Object.entries(db.months)) {
    if (
      !month(k) ||
      typeof m.start !== "string" ||
      ym(m.start) !== k ||
      !/^\d{4}-\d\d-\d\d$/.test(m.start) ||
      !(+m.start.slice(-2) > 0) ||
      dateAt(k, +m.start.slice(-2)) !== m.start ||
      !amount(m.income)
    )
      return false;
    if (
      m.billOrder !== undefined &&
      (!object(m.billOrder) ||
        !Object.entries(m.billOrder).every(
          ([i, order]) =>
            isBank(+i) &&
            Array.isArray(order) &&
            order.every((id) => typeof id === "string") &&
            new Set(order).size === order.length,
        ))
    )
      return false;
    if (
      m.funded &&
      (!object(m.funded) || !Object.values(m.funded).every(amount))
    )
      return false;
    if (
      m.flows &&
      (!Array.isArray(m.flows) ||
        m.flows.length !== 2 ||
        !m.flows.every(amount))
    )
      return false;
    if (
      !object(m.paid) ||
      !object(m.changes) ||
      !Object.entries(m.paid).every(([id, n]) => ids.has(id) && amount(n)) ||
      !Object.entries(m.changes).every(
        ([id, v]) =>
          ids.has(id) &&
          version(
            db.rules.find((r) => r.id === id),
            k,
          ) &&
          (v === null || bill(v)),
      )
    )
      return false;
    if (
      !Array.isArray(m.plans) ||
      m.plans.length !== 2 ||
      !m.plans.every(
        (p) =>
          ["percent", "fixed"].includes(p.mode) &&
          amount(p.value) &&
          amount(p.actual),
      )
    )
      return false;
    if (
      m.balances !== null &&
      (!Array.isArray(m.balances) ||
        m.balances.length !== 2 ||
        !m.balances.every(amount))
    )
      return false;
  }
  return true;
}
