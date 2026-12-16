// The server of the user stories in werkhof.md: data in memory, with the rules the stories name.
// The model only sees `toolSpecs`, never this code.

type Json = Record<string, unknown>;

// ─── Data ───────────────────────────────────────────────────────────────────

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const day = (offset: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return iso(d);
};
/** Monday to Friday of a week, 0 being this one. */
const weekDays = (week: number) => {
  const toMonday = 1 - (new Date().getDay() || 7) + week * 7;
  return [0, 1, 2, 3, 4].map((i) => day(toMonday + i));
};
const cents = (n: number) => Math.round(n * 100) / 100;

interface Job {
  id: string;
  title: string;
  description: string;
  customerId: string;
  priority: string;
  status: string;
  wishDate: string;
  technicianId: string;
  date: string;
  time: string;
  report: string;
  rating: number;
  material: { id: string; partId: string; qty: number; price: number }[];
  times: { id: string; technicianId: string; hours: number; note: string; date: string }[];
  history: { time: string; text: string }[];
}

export function createBackend() {
  const settings = {
    company: "Werkhof Haustechnik",
    hourlyRate: 68,
    vat: 19,
    dueDays: 14,
    notifyCustomer: true,
    notifyTechnician: false,
  };
  const customers = (
    [
      ["K-1", "Bäckerei Sommer", "gewerbe", "info@baeckerei-sommer.example", "Köln"],
      ["K-2", "Familie Yıldız", "privat", "yildiz@example.com", "Bonn"],
      ["K-3", "Hotel Rheinblick", "gewerbe", "technik@rheinblick.example", "Bonn"],
      ["K-4", "Petra Lang", "privat", "petra.lang@example.com", "Köln"],
      ["K-5", "Kita Regenbogen", "gewerbe", "leitung@kita-regenbogen.example", "Leverkusen"],
      ["K-6", "Jonas Weber", "privat", "jweber@example.com", "Köln"],
    ] as const
  ).map(([id, name, type, email, city], i) => ({
    id,
    name: name as string,
    type: type as string,
    email: email as string,
    phone: `0221 5550${i + 10}`,
    street: `Lindenweg ${i * 7 + 3}`,
    city: city as string,
    since: `202${i % 5}-0${i + 1}-12`,
  }));
  const technicians = [
    { id: "T-1", name: "Aylin Kaya", skill: "Heizung", absent: false },
    { id: "T-2", name: "Ben Krüger", skill: "Sanitär", absent: false },
    { id: "T-3", name: "Carla Voss", skill: "Elektrik", absent: false },
    { id: "T-4", name: "Deniz Arslan", skill: "Heizung", absent: true },
    { id: "T-5", name: "Emil Roth", skill: "Sanitär", absent: false },
  ];
  const parts = [
    { id: "M-1", name: "Umwälzpumpe 25-60", stock: 4, min: 2, price: 189.9 },
    { id: "M-2", name: "Thermostatventil", stock: 23, min: 10, price: 24.5 },
    { id: "M-3", name: "Siphon DN 40", stock: 3, min: 8, price: 12.8 },
    { id: "M-4", name: "Kupferrohr 15 mm, 1 m", stock: 60, min: 20, price: 9.4 },
    { id: "M-5", name: "FI-Schalter 40 A", stock: 1, min: 3, price: 46 },
    { id: "M-6", name: "Dichtungssatz", stock: 48, min: 15, price: 6.2 },
    { id: "M-7", name: "Einhebelmischer", stock: 5, min: 4, price: 78 },
    { id: "M-8", name: "Ausdehnungsgefäß 18 l", stock: 2, min: 2, price: 54.9 },
  ];

  const job = (
    n: number,
    title: string,
    customerId: string,
    priority: string,
    status: string,
    plan?: [technicianId: string, date: string, time: string],
    hours = 0,
    used: [string, number][] = [],
  ): Job => ({
    id: `A-${n}`,
    title,
    description: `${title}. Der Kunde bittet um Anruf vor der Anfahrt.`,
    customerId,
    priority,
    status,
    wishDate: day((n % 9) - 2),
    technicianId: plan?.[0] ?? "",
    date: plan?.[1] ?? "",
    time: plan?.[2] ?? "",
    report: status === "erledigt" || status === "abgerechnet" ? "Anlage geprüft und übergeben." : "",
    rating: status === "erledigt" || status === "abgerechnet" ? 3 + (n % 3) : 0,
    material: used.map(([partId, qty], i) => ({
      id: `${n}-${i + 1}`,
      partId,
      qty,
      price: parts.find((p) => p.id === partId)!.price,
    })),
    times: hours
      ? [{ id: `${n}-t1`, technicianId: plan![0], hours, note: "Arbeit vor Ort", date: plan![1] }]
      : [],
    history: [
      { time: `${day(-6)}T09:15`, text: "Auftrag angelegt" },
      ...(plan ? [{ time: `${day(-5)}T11:40`, text: `Eingeplant für ${plan[1]}, ${plan[2]}` }] : []),
      ...(hours ? [{ time: `${day(-1)}T14:05`, text: "Arbeit begonnen" }] : []),
    ],
  });
  const [mo, tu, we, th, fr] = weekDays(0) as [string, string, string, string, string];
  const jobs: Job[] = [
    job(1001, "Heizung wird nicht warm", "K-1", "notfall", "in Arbeit", ["T-1", day(0), "08:00"], 2.5, [["M-1", 1]]),
    job(1002, "Wasserhahn tropft", "K-2", "niedrig", "geplant", ["T-2", day(0), "10:00"]),
    job(1003, "Jahreswartung Heizung", "K-3", "normal", "geplant", ["T-1", th, "09:00"]),
    job(1004, "Sicherung fliegt raus", "K-4", "hoch", "in Arbeit", ["T-3", we, "13:00"]),
    job(1005, "Abfluss verstopft", "K-5", "hoch", "neu"),
    job(1006, "Neuer Mischer Küche", "K-6", "normal", "erledigt", ["T-5", mo, "11:00"], 1.5, [["M-7", 1], ["M-6", 2]]),
    job(1007, "Druck fällt ständig ab", "K-3", "hoch", "erledigt", ["T-1", tu, "14:00"], 3, [["M-8", 1]]),
    job(1008, "Steckdosen im Saal", "K-3", "normal", "neu"),
    job(1009, "Thermostate tauschen", "K-5", "normal", "abgerechnet", ["T-5", day(-40), "09:00"], 4, [["M-2", 8]]),
    job(1010, "Rohrbruch im Keller", "K-1", "notfall", "abgerechnet", ["T-2", day(-33), "07:30"], 6, [["M-4", 12]]),
    job(1011, "Boiler entkalken", "K-4", "niedrig", "abgerechnet", ["T-1", day(-21), "15:00"], 2),
    job(1012, "Lichtschalter defekt", "K-2", "niedrig", "storniert"),
    job(1013, "Gäste-WC undicht", "K-3", "normal", "geplant", ["T-5", fr, "08:30"]),
    job(1014, "Heizkörper entlüften", "K-6", "niedrig", "neu"),
  ];

  const find = <T extends { id: string }>(list: T[], id: unknown, what: string): T => {
    const found = list.find((x) => x.id === id);
    if (!found) throw new Error(`${what} ${String(id ?? "")} gibt es nicht.`);
    return found;
  };
  const required = (args: Json, ...keys: [key: string, label: string][]) => {
    for (const [key, label] of keys) {
      const v = args[key];
      if (v === undefined || v === null || String(v).trim() === "") {
        throw new Error(`${label} fehlt.`);
      }
    }
  };
  const log = (j: Job, text: string) => {
    const now = new Date();
    j.history.push({ time: `${iso(now)}T${now.toTimeString().slice(0, 5)}`, text });
  };
  const sum = (list: number[]) => cents(list.reduce((a, b) => a + b, 0));
  const labor = (j: Job) => cents(sum(j.times.map((t) => t.hours)) * settings.hourlyRate);
  const material = (j: Job) => sum(j.material.map((m) => m.qty * m.price));
  const nameOf = (id: string) => technicians.find((t) => t.id === id)?.name ?? "";
  const customerOf = (id: string) => customers.find((c) => c.id === id)?.name ?? "";

  const bill = (id: string, j: Job, date: string, dueDays: number, discount: number) => {
    const net = cents(labor(j) + material(j));
    const off = cents((net * discount) / 100);
    const vat = cents(((net - off) * settings.vat) / 100);
    const due = new Date(`${date}T00:00:00`);
    due.setDate(due.getDate() + dueDays);
    return {
      id,
      jobId: j.id,
      customerId: j.customerId,
      date,
      dueDate: iso(due),
      net,
      discount,
      discountAmount: off,
      vat,
      total: cents(net - off + vat),
      paidAt: "",
      reminders: 0,
    };
  };
  const invoices = [
    bill("R-2001", jobs[8]!, day(-38), 14, 0),
    bill("R-2002", jobs[9]!, day(-30), 14, 5),
    bill("R-2003", jobs[10]!, day(-5), 14, 0),
  ];
  invoices.push({ ...bill("R-2000", jobs[10]!, day(-70), 14, 0), paidAt: day(-60) });
  const invoiceStatus = (i: (typeof invoices)[number]) =>
    i.paidAt ? "bezahlt" : i.dueDate < day(0) ? "überfällig" : "offen";

  const OPEN = ["neu", "geplant", "in Arbeit"];
  const jobRow = (j: Job) => ({
    id: j.id,
    title: j.title,
    customer: customerOf(j.customerId),
    priority: j.priority,
    status: j.status,
    technician: nameOf(j.technicianId),
    date: j.date,
    time: j.time,
    wishDate: j.wishDate,
  });
  const invoiceRow = (i: (typeof invoices)[number]) => ({
    ...i,
    customer: customerOf(i.customerId),
    status: invoiceStatus(i),
  });
  const next = (list: { id: string }[], prefix: string) =>
    `${prefix}-${Math.max(...list.map((x) => Number(x.id.split("-")[1]))) + 1}`;
  const pick = (args: Json, ...keys: string[]) =>
    Object.fromEntries(keys.filter((k) => args[k] !== undefined).map((k) => [k, args[k]]));
  const CUSTOMER = ["name", "type", "email", "phone", "street", "city"];

  // ─── Tools ────────────────────────────────────────────────────────────────

  return {
    get_dashboard: () => {
      const month = (back: number) => {
        const d = new Date();
        d.setDate(1);
        d.setMonth(d.getMonth() - back);
        return d.toLocaleDateString("de-DE", { month: "short" });
      };
      const past = [8200, 9100, 7600, 10400, 9800].map((r, i) => ({
        month: month(5 - i),
        revenue: r,
        material: Math.round(r * (0.28 + i * 0.02)),
      }));
      const revenue = cents(
        6400 + sum(invoices.filter((i) => i.date.slice(0, 7) === day(0).slice(0, 7)).map((i) => i.total)),
      );
      return {
        openJobs: jobs.filter((j) => OPEN.includes(j.status)).length,
        jobsToday: jobs.filter((j) => j.date === day(0) && j.status !== "storniert").length,
        overdueAmount: sum(invoices.filter((i) => invoiceStatus(i) === "überfällig").map((i) => i.total)),
        revenue,
        revenueChange: Math.round((revenue / 9800 - 1) * 1000) / 10,
        months: [...past, { month: month(0), revenue, material: Math.round(revenue * 0.34) }],
        byStatus: [...OPEN, "erledigt", "abgerechnet"].map((status) => ({
          status,
          count: jobs.filter((j) => j.status === status).length,
        })),
        today: jobs.filter((j) => j.date === day(0) && j.status !== "storniert").map(jobRow),
        lowStock: parts.filter((p) => p.stock < p.min).map((p) => ({ ...p })),
      };
    },
    list_jobs: (a: Json) => {
      const text = String(a["search"] ?? "").toLowerCase();
      const any = (v: unknown) => !v || v === "alle";
      return {
        rows: jobs
          .map(jobRow)
          .filter(
            (j) =>
              (any(a["status"]) || j.status === a["status"]) &&
              (any(a["priority"]) || j.priority === a["priority"]) &&
              `${j.id} ${j.title} ${j.customer}`.toLowerCase().includes(text),
          )
          .reverse(),
      };
    },
    get_job: (a: Json) => {
      const j = find(jobs, a["id"], "Auftrag");
      return {
        ...jobRow(j),
        description: j.description,
        customerId: j.customerId,
        technicianId: j.technicianId,
        report: j.report,
        rating: j.rating,
        labor: labor(j),
        materialCost: material(j),
        net: cents(labor(j) + material(j)),
        hours: sum(j.times.map((t) => t.hours)),
        invoiceId: invoices.find((i) => i.jobId === j.id)?.id ?? "",
        material: j.material.map((m) => ({
          id: m.id,
          name: parts.find((p) => p.id === m.partId)!.name,
          qty: m.qty,
          price: m.price,
          total: cents(m.qty * m.price),
        })),
        times: j.times.map((t) => ({ ...t, technician: nameOf(t.technicianId) })),
        history: [...j.history].reverse(),
      };
    },
    create_job: (a: Json) => {
      required(a, ["customerId", "Der Kunde"], ["title", "Der Titel"]);
      find(customers, a["customerId"], "Kunde");
      const j = job(0, String(a["title"]), String(a["customerId"]), String(a["priority"] || "normal"), "neu");
      Object.assign(j, {
        id: next(jobs, "A"),
        description: String(a["description"] ?? ""),
        wishDate: String(a["wishDate"] ?? ""),
        history: [],
      });
      log(j, "Auftrag angelegt");
      jobs.push(j);
      return { id: j.id };
    },
    update_job: (a: Json) => {
      const j = find(jobs, a["id"], "Auftrag");
      Object.assign(j, pick(a, "title", "description", "priority", "wishDate"));
      required(j as unknown as Json, ["title", "Der Titel"]);
      log(j, "Auftrag geändert");
      return { id: j.id };
    },
    cancel_job: (a: Json) => {
      const j = find(jobs, a["id"], "Auftrag");
      required(a, ["reason", "Der Grund"]);
      if (!OPEN.includes(j.status)) throw new Error(`Ein Auftrag im Status „${j.status}“ kann nicht storniert werden.`);
      j.status = "storniert";
      log(j, `Storniert: ${String(a["reason"])}`);
      return { id: j.id };
    },
    schedule_job: (a: Json) => {
      const j = find(jobs, a["id"], "Auftrag");
      required(a, ["technicianId", "Die Person"], ["date", "Der Tag"], ["time", "Die Uhrzeit"]);
      if (!["neu", "geplant"].includes(j.status)) throw new Error(`Ein Auftrag im Status „${j.status}“ kann nicht eingeplant werden.`);
      const t = find(technicians, a["technicianId"], "Person");
      if (t.absent) throw new Error(`${t.name} ist abwesend.`);
      const clash = jobs.find(
        (o) => o !== j && o.technicianId === t.id && o.date === a["date"] && o.time === a["time"] && OPEN.includes(o.status),
      );
      if (clash) throw new Error(`${t.name} ist zu dieser Zeit schon bei ${clash.id} (${clash.title}).`);
      Object.assign(j, { technicianId: t.id, date: a["date"], time: a["time"], status: "geplant" });
      log(j, `Eingeplant: ${t.name}, ${j.date}, ${j.time}`);
      return { id: j.id };
    },
    move_job: (a: Json) => {
      const j = find(jobs, a["id"], "Auftrag");
      const to = String(a["status"]);
      if (to === j.status) return { id: j.id };
      if (to === "geplant" && !j.technicianId) throw new Error("Bitte zuerst Person und Termin festlegen.");
      if (to === "erledigt") throw new Error("Ein Auftrag wird mit einem Bericht abgeschlossen, nicht verschoben.");
      const allowed: Record<string, string[]> = { neu: ["geplant"], geplant: ["neu", "in Arbeit"], "in Arbeit": ["geplant"] };
      if (!allowed[j.status]?.includes(to)) throw new Error(`Von „${j.status}“ nach „${to}“ geht es nicht.`);
      j.status = to;
      log(j, `Status: ${to}`);
      return { id: j.id };
    },
    add_material: (a: Json) => {
      const j = find(jobs, a["jobId"], "Auftrag");
      required(a, ["partId", "Der Artikel"], ["qty", "Die Menge"]);
      const p = find(parts, a["partId"], "Artikel");
      const qty = Number(a["qty"]);
      if (j.status !== "in Arbeit") throw new Error("Material lässt sich nur auf Aufträge in Arbeit buchen.");
      if (!(qty > 0)) throw new Error("Die Menge muss größer als 0 sein.");
      if (qty > p.stock) throw new Error(`Von „${p.name}“ sind nur noch ${p.stock} Stück da.`);
      p.stock -= qty;
      j.material.push({ id: `${j.id}-${Date.now()}`, partId: p.id, qty, price: p.price });
      log(j, `Material gebucht: ${qty} × ${p.name}`);
      return { id: j.id };
    },
    remove_material: (a: Json) => {
      const j = find(jobs, a["jobId"], "Auftrag");
      const m = find(j.material, a["id"], "Buchung");
      j.material.splice(j.material.indexOf(m), 1);
      find(parts, m.partId, "Artikel").stock += m.qty;
      log(j, "Materialbuchung entfernt");
      return { id: j.id };
    },
    add_time: (a: Json) => {
      const j = find(jobs, a["jobId"], "Auftrag");
      const hours = Number(a["hours"]);
      if (j.status !== "in Arbeit") throw new Error("Zeit lässt sich nur auf Aufträge in Arbeit buchen.");
      if (!(hours >= 0.25 && hours <= 12)) throw new Error("Bitte 0,25 bis 12 Stunden angeben.");
      j.times.push({ id: `${j.id}-${Date.now()}`, technicianId: j.technicianId, hours, note: String(a["note"] ?? ""), date: day(0) });
      log(j, `${String(hours).replace(".", ",")} Stunden erfasst`);
      return { id: j.id };
    },
    complete_job: (a: Json) => {
      const j = find(jobs, a["id"], "Auftrag");
      if (j.status !== "in Arbeit") throw new Error("Nur Aufträge in Arbeit lassen sich abschließen.");
      required(a, ["report", "Der Bericht"]);
      if (!j.times.length) throw new Error("Es ist noch keine Arbeitszeit erfasst.");
      Object.assign(j, { status: "erledigt", report: String(a["report"]), rating: Number(a["rating"] ?? 0) });
      log(j, "Auftrag abgeschlossen");
      return { id: j.id };
    },
    get_week: (a: Json) => {
      const days = weekDays(Number(a["week"] ?? 0));
      const names = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag"];
      const short = (d: string) => `${d.slice(8)}.${d.slice(5, 7)}.`;
      return {
        label: `${short(days[0]!)} bis ${short(days[4]!)}`,
        days: days.map((date, i) => ({
          name: names[i],
          date,
          jobs: jobs
            .filter((j) => j.date === date && j.status !== "storniert")
            .sort((x, y) => x.time.localeCompare(y.time))
            .map(jobRow),
        })),
      };
    },
    list_customers: () => ({
      rows: customers.map((c) => ({
        ...c,
        openJobs: jobs.filter((j) => j.customerId === c.id && OPEN.includes(j.status)).length,
      })),
    }),
    get_customer: (a: Json) => {
      const c = find(customers, a["id"], "Kunde");
      const own = invoices.filter((i) => i.customerId === c.id);
      return {
        ...c,
        revenue: sum(own.map((i) => i.total)),
        unpaid: sum(own.filter((i) => !i.paidAt).map((i) => i.total)),
        jobs: jobs.filter((j) => j.customerId === c.id).map(jobRow),
        invoices: own.map(invoiceRow),
      };
    },
    create_customer: (a: Json) => {
      required(a, ["name", "Der Name"], ["email", "Die E-Mail"]);
      const c = { id: next(customers, "K"), type: "privat", phone: "", street: "", city: "", since: day(0), ...pick(a, ...CUSTOMER) };
      customers.push(c as (typeof customers)[number]);
      return { id: c.id };
    },
    update_customer: (a: Json) => {
      const c = find(customers, a["id"], "Kunde");
      required({ ...c, ...a }, ["name", "Der Name"], ["email", "Die E-Mail"]);
      Object.assign(c, pick(a, ...CUSTOMER));
      return { id: c.id };
    },
    delete_customer: (a: Json) => {
      const c = find(customers, a["id"], "Kunde");
      const open = jobs.filter((j) => j.customerId === c.id && OPEN.includes(j.status)).length;
      if (open) throw new Error(`${c.name} hat noch ${open} offene Aufträge und kann nicht gelöscht werden.`);
      customers.splice(customers.indexOf(c), 1);
      return { id: c.id };
    },
    list_parts: () => ({
      rows: parts.map((p) => ({ ...p, value: cents(p.stock * p.price), low: p.stock < p.min })),
    }),
    create_part: (a: Json) => {
      required(a, ["name", "Der Name"], ["price", "Der Preis"]);
      const p = {
        id: next(parts, "M"),
        name: String(a["name"]),
        stock: Number(a["stock"] ?? 0),
        min: Number(a["min"] ?? 0),
        price: Number(a["price"]),
      };
      parts.push(p);
      return { id: p.id };
    },
    receive_stock: (a: Json) => {
      const p = find(parts, a["id"], "Artikel");
      const qty = Number(a["qty"]);
      if (!(qty > 0)) throw new Error("Die Menge muss größer als 0 sein.");
      p.stock += qty;
      return { id: p.id, stock: p.stock };
    },
    list_invoices: (a: Json) => ({
      rows: invoices
        .map(invoiceRow)
        .filter((i) => !a["status"] || a["status"] === "alle" || i.status === a["status"])
        .sort((x, y) => y.id.localeCompare(x.id)),
    }),
    get_invoice: (a: Json) => invoiceRow(find(invoices, a["id"], "Rechnung")),
    create_invoice: (a: Json) => {
      const j = find(jobs, a["jobId"], "Auftrag");
      if (j.status !== "erledigt") throw new Error("Nur erledigte Aufträge lassen sich abrechnen.");
      const discount = Number(a["discount"] ?? 0);
      if (!(discount >= 0 && discount <= 50)) throw new Error("Der Rabatt muss zwischen 0 und 50 % liegen.");
      const i = bill(next(invoices, "R"), j, day(0), Number(a["dueDays"] ?? settings.dueDays), discount);
      invoices.push(i);
      j.status = "abgerechnet";
      log(j, `Rechnung ${i.id} erstellt`);
      return { id: i.id };
    },
    pay_invoice: (a: Json) => {
      const i = find(invoices, a["id"], "Rechnung");
      if (i.paidAt) throw new Error("Die Rechnung ist schon bezahlt.");
      i.paidAt = day(0);
      return { id: i.id };
    },
    remind_invoices: (a: Json) => {
      const ids = Array.isArray(a["ids"]) ? a["ids"] : [];
      if (!ids.length) throw new Error("Bitte mindestens eine Rechnung auswählen.");
      const chosen = ids.map((id) => find(invoices, id, "Rechnung"));
      const wrong = chosen.find((i) => invoiceStatus(i) !== "überfällig");
      if (wrong) throw new Error(`${wrong.id} ist nicht überfällig.`);
      for (const i of chosen) i.reminders += 1;
      return { count: chosen.length };
    },
    list_technicians: () => {
      const week = weekDays(0);
      return {
        rows: technicians.map((t) => {
          const planned = jobs.filter((j) => j.technicianId === t.id && week.includes(j.date)).length;
          return { ...t, jobs: planned, load: t.absent ? 0 : Math.min(100, planned * 25) };
        }),
      };
    },
    set_absence: (a: Json) => {
      const t = find(technicians, a["id"], "Person");
      t.absent = a["absent"] === true || a["absent"] === "true";
      return { id: t.id };
    },
    get_settings: () => ({ ...settings }),
    update_settings: (a: Json) => {
      const next = { ...settings, ...pick(a, ...Object.keys(settings)) };
      required(next, ["company", "Der Firmenname"]);
      for (const key of ["hourlyRate", "vat", "dueDays"] as const) {
        next[key] = Number(next[key]);
        if (!(next[key] >= 0)) throw new Error("Bitte nur Zahlen ab 0 angeben.");
      }
      Object.assign(settings, next);
      return { ok: true };
    },
  };
}

// ─── What the model is told ─────────────────────────────────────────────────

type Shape = string | [Shape] | { [key: string]: Shape };

/** "string" → {type: "string"}, [x] → array of x, "a|b" → enum. A key that ends in ? is optional. */
function schema(shape: Shape): Json {
  if (typeof shape === "string") {
    return shape.includes("|") ? { type: "string", enum: shape.split("|") } : { type: shape };
  }
  if (Array.isArray(shape)) return { type: "array", items: schema(shape[0]) };
  const keys = Object.keys(shape);
  return {
    type: "object",
    properties: Object.fromEntries(keys.map((k) => [k.replace("?", ""), schema(shape[k]!)])),
    required: keys.filter((k) => !k.endsWith("?")),
  };
}

const STATUS = "neu|geplant|in Arbeit|erledigt|abgerechnet|storniert";
const PRIORITY = "niedrig|normal|hoch|notfall";
const id = { id: "string" };
const jobRow = { ...id, title: "string", customer: "string", priority: PRIORITY, status: STATUS, technician: "string", date: "string", time: "string", wishDate: "string" };
const customer = { name: "string", type: "privat|gewerbe", email: "string", phone: "string", street: "string", city: "string" };
const optionalCustomer = { name: "string", email: "string", "type?": "privat|gewerbe", "phone?": "string", "street?": "string", "city?": "string" };
const part = { ...id, name: "string", stock: "number", min: "number", price: "number" };
const invoice = { ...id, jobId: "string", customerId: "string", customer: "string", date: "string", dueDate: "string", status: "offen|überfällig|bezahlt", net: "number", discount: "number", discountAmount: "number", vat: "number", total: "number", paidAt: "string", reminders: "number" };
const settings = { company: "string", hourlyRate: "number", vat: "number", dueDays: "number", notifyCustomer: "boolean", notifyTechnician: "boolean" };

const specs: [name: string, description: string, input: Shape, output: Shape][] = [
  ["get_dashboard", "Key figures. revenueChange and months: percent against last month, last six months", {}, { openJobs: "number", jobsToday: "number", overdueAmount: "number", revenue: "number", revenueChange: "number", months: [{ month: "string", revenue: "number", material: "number" }], byStatus: [{ status: "string", count: "number" }], today: [jobRow], lowStock: [part] }],
  ["list_jobs", 'Jobs, newest first. Filters are optional, "alle" means no filter', { "status?": "string", "priority?": "string", "search?": "string" }, { rows: [jobRow] }],
  ["get_job", "One job with its material, times and history", id, { ...jobRow, description: "string", customerId: "string", technicianId: "string", report: "string", rating: "number", labor: "number", materialCost: "number", net: "number", hours: "number", invoiceId: "string", material: [{ ...id, name: "string", qty: "number", price: "number", total: "number" }], times: [{ ...id, technicianId: "string", technician: "string", hours: "number", note: "string", date: "string" }], history: [{ time: "string", text: "string" }] }],
  ["create_job", "", { customerId: "string", title: "string", "description?": "string", "priority?": PRIORITY, "wishDate?": "string" }, id],
  ["update_job", "", { ...id, title: "string", "description?": "string", "priority?": PRIORITY, "wishDate?": "string" }, id],
  ["cancel_job", "Only before the job is completed", { ...id, reason: "string" }, id],
  ["schedule_job", "Plans a new or planned job. Fails if the person is absent or busy at that time", { ...id, technicianId: "string", date: "string", time: "string" }, id],
  ["move_job", "Changes the status. Fails where the rules do not allow it", { ...id, status: STATUS }, id],
  ["add_material", "Only while the job is in Arbeit. Fails if the stock is too low", { jobId: "string", partId: "string", qty: "number" }, id],
  ["remove_material", "id is the booking in get_job.material", { jobId: "string", ...id }, id],
  ["add_time", "Only while the job is in Arbeit", { jobId: "string", hours: "number", "note?": "string" }, id],
  ["complete_job", "Only while the job is in Arbeit", { ...id, report: "string", "rating?": "number" }, id],
  ["get_week", "Plan of a week, Monday to Friday. 0 is this week, 1 the next, -1 the last", { week: "number" }, { label: "string", days: [{ name: "string", date: "string", jobs: [jobRow] }] }],
  ["list_customers", "", {}, { rows: [{ ...id, ...customer, since: "string", openJobs: "number" }] }],
  ["get_customer", "", id, { ...id, ...customer, since: "string", revenue: "number", unpaid: "number", jobs: [jobRow], invoices: [invoice] }],
  ["create_customer", "", optionalCustomer, id],
  ["update_customer", "", { ...id, ...optionalCustomer }, id],
  ["delete_customer", "Fails while the customer has open jobs", id, id],
  ["list_parts", "low: stock is below min", {}, { rows: [{ ...part, value: "number", low: "boolean" }] }],
  ["create_part", "", { name: "string", price: "number", "stock?": "number", "min?": "number" }, id],
  ["receive_stock", "Adds qty to the stock", { ...id, qty: "number" }, { ...id, stock: "number" }],
  ["list_invoices", 'status "alle" means no filter', { "status?": "string" }, { rows: [invoice] }],
  ["get_invoice", "", id, invoice],
  ["create_invoice", "Bills a job that is erledigt. discount in percent, at most 50", { jobId: "string", "discount?": "number", "dueDays?": "number" }, id],
  ["pay_invoice", "", id, id],
  ["remind_invoices", "Sends the next reminder for each of these overdue invoices", { ids: ["string"] }, { count: "number" }],
  ["list_technicians", "load: percent of this week", {}, { rows: [{ ...id, name: "string", skill: "string", absent: "boolean", jobs: "number", load: "number" }] }],
  ["set_absence", "", { ...id, absent: "boolean" }, id],
  ["get_settings", "vat in percent, hourlyRate in EUR", {}, settings],
  ["update_settings", "", settings, { ok: "boolean" }],
];

export const toolSpecs = specs.map(([name, description, input, output]) => ({
  name,
  ...(description ? { description } : {}),
  inputSchema: schema(input),
  outputSchema: schema(output),
  annotations: { readOnlyHint: /^(get|list)_/.test(name) },
}));
