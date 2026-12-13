/**
 * CSV import dialog: paste or pick a sheet, map its columns, check every
 * address against the configured network, then create one draft run.
 *
 * Row data stays in the browser. The only thing sent to the backend is the list
 * of wallet addresses, so address checks work while payroll never leaves the page.
 */

import { useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowRight, Check, FileUp, RotateCcw } from "lucide-react";
import { Btn, Modal, Select } from "./kit";
import { api, type AddressCheck } from "../lib/api";
import {
  COLUMN_ROLES,
  buildDrafts,
  defaultMapping,
  looksLikeHeader,
  parseCsv,
  type ColumnRole,
  type DraftRow,
} from "../lib/csv";
import { navigate } from "./router";
import { money, useApp } from "./store";

type Stage = "source" | "map" | "review";

const SAMPLE = `name,wallet,amount,basis
Ana Rivera,addr_test1vqxyz…,3200,Fixed monthly
Milo Chen,addr_test1vqabc…,1450,Per milestone`;

export function CsvImportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { importRun } = useApp();
  const fileRef = useRef<HTMLInputElement>(null);

  const [stage, setStage] = useState<Stage>("source");
  const [pasted, setPasted] = useState("");
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<string[][]>([]);
  const [header, setHeader] = useState<string[]>([]);
  const [firstDataLine, setFirstDataLine] = useState(1);
  const [mapping, setMapping] = useState<ColumnRole[]>([]);
  const [drafts, setDrafts] = useState<DraftRow[]>([]);
  const [runName, setRunName] = useState("Imported recipients");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [unchecked, setUnchecked] = useState(false);

  const data = rows;

  const reset = () => {
    setStage("source");
    setPasted("");
    setFileName("");
    setRows([]);
    setHeader([]);
    setMapping([]);
    setDrafts([]);
    setError(null);
    setBusy(false);
    setUnchecked(false);
  };

  const close = () => {
    onClose();
    // Let the dialog finish its exit frame before clearing, so the form does
    // not flash empty while closing.
    window.setTimeout(reset, 220);
  };

  /** Parse whatever we were given and move to column mapping. */
  const read = (text: string, name: string) => {
    setError(null);
    setFileName(name);
    const parsed = parseCsv(text);
    if (parsed.error) {
      setError(parsed.error);
      return;
    }
    if (parsed.rows.length === 0) {
      setError("No rows found. Check that the file has a header row and at least one recipient.");
      return;
    }

    const first = parsed.rows[0]!;
    const hasHeader = looksLikeHeader(first);
    const body = hasHeader ? parsed.rows.slice(1) : parsed.rows;
    if (body.length === 0) {
      setError("That file has a header but no recipients below it.");
      return;
    }

    const labels = hasHeader
      ? first.map((cell, index) => cell || `Column ${index + 1}`)
      : first.map((_, index) => `Column ${index + 1}`);

    // Without labels we assume the common order: name, wallet, amount.
    const guess: ColumnRole[] = hasHeader
      ? defaultMapping(labels, labels.length)
      : labels.map((_, index) => (["name", "wallet", "amount"][index] ?? "ignore") as ColumnRole);

    setRows(body);
    setHeader(labels);
    setFirstDataLine(hasHeader ? 2 : 1);
    setMapping(guess);
    setDrafts([]);
    setStage("map");
  };

  const onPick = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setError("That file is larger than 2 MB. Split it into smaller sheets.");
      return;
    }
    read(await file.text(), file.name);
  };

  const setRole = (index: number, role: ColumnRole) => {
    setMapping((prev) =>
      prev.map((current, i) => {
        if (i === index) return role;
        // A role maps to exactly one column; the previous owner becomes Skip.
        if (role !== "ignore" && current === role) return "ignore";
        return current;
      }),
    );
  };

  const missing = useMemo(() => {
    const need: ColumnRole[] = ["name", "wallet", "amount"];
    return need.filter((role) => !mapping.includes(role));
  }, [mapping]);

  const preview = useMemo(
    () => buildDrafts(data.slice(0, 3), mapping, firstDataLine),
    [data, mapping, firstDataLine],
  );

  const check = async () => {
    setError(null);
    const built = buildDrafts(data, mapping, firstDataLine);
    const addresses = [...new Set(built.filter((r) => !r.problem).map((r) => r.wallet))];

    setBusy(true);
    try {
      const results: AddressCheck[] = await api.validateAddresses(addresses);
      const byAddress = new Map<string, AddressCheck>();
      for (const result of results) {
        if (result.address) byAddress.set(result.address.toLowerCase(), result);
      }
      const withChecks = built.map((row) => {
        if (row.problem) return row;
        const result = byAddress.get(row.wallet.toLowerCase());
        if (!result) return { ...row, problem: "Could not check this address" };
        if (!result.ok) return { ...row, problem: result.reason || "Not a valid address" };
        if (result.kind === "script") return { ...row, problem: "Script address — use a key-controlled wallet" };
        return row;
      });
      setDrafts(withChecks);
      setStage("review");
    } catch (failure) {
      // The backend may be offline. Still let the user see the sheet, but say
      // plainly that addresses were not checked.
      setDrafts(built);
      setUnchecked(true);
      setStage("review");
      setError(
        failure instanceof Error
          ? `Addresses were not checked: ${failure.message}`
          : "Addresses were not checked.",
      );
    } finally {
      setBusy(false);
    }
  };

  const valid = drafts.filter((row) => !row.problem && row.amount !== null);
  const skipped = drafts.length - valid.length;
  const total = valid.reduce((sum, row) => sum + (row.amount ?? 0), 0);

  const commit = () => {
    if (valid.length === 0) return;
    const id = importRun(
      valid.map((row) => ({
        name: row.name,
        wallet: row.wallet,
        amount: row.amount ?? 0,
        ...(row.basis ? { basis: row.basis } : {}),
        ...(row.reference ? { note: row.reference } : {}),
      })),
      { name: runName },
    );
    close();
    navigate(`/app/runs/${id}`);
  };

  return (
    <Modal
      open={open}
      onClose={close}
      wide
      title="Import recipients"
      description={
        stage === "source"
          ? "A CSV with a name, a Cardano address and an amount builds one draft run."
          : stage === "map"
            ? `${data.length} ${data.length === 1 ? "row" : "rows"} found${fileName ? ` in ${fileName}` : ""}. Match the columns.`
            : `${valid.length} ready · ${skipped} skipped · ${money(total)} ADA`
      }
      footer={
        stage === "source" ? (
          <>
            <Btn size="sm" onClick={close}>
              Cancel
            </Btn>
            <Btn
              size="sm"
              variant="primary"
              disabled={pasted.trim().length === 0}
              onClick={() => read(pasted, "Pasted sheet")}
              icon={<ArrowRight size={12} />}
            >
              Read sheet
            </Btn>
          </>
        ) : stage === "map" ? (
          <>
            <Btn size="sm" onClick={() => setStage("source")} icon={<RotateCcw size={12} />}>
              Start over
            </Btn>
            <Btn
              size="sm"
              variant="primary"
              disabled={missing.length > 0 || busy}
              onClick={check}
              icon={<ArrowRight size={12} />}
            >
              {busy ? "Checking addresses…" : "Check & preview"}
            </Btn>
          </>
        ) : (
          <>
            <Btn size="sm" onClick={() => setStage("map")}>
              Back to columns
            </Btn>
            <Btn
              size="sm"
              variant="primary"
              disabled={valid.length === 0}
              onClick={commit}
              icon={<Check size={12} />}
            >
              Import {valid.length} {valid.length === 1 ? "row" : "rows"}
            </Btn>
          </>
        )
      }
    >
      {stage === "source" && (
        <div className="space-y-3">
          <label
            className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line bg-paper-soft px-4 py-7 text-center transition-colors hover:border-accent/50 hover:bg-mint/15"
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              void onPick(event.dataTransfer.files?.[0]);
            }}
          >
            <span className="flex size-9 items-center justify-center rounded-full bg-brand/8 text-brand">
              <FileUp size={16} />
            </span>
            <span className="text-[13px] font-medium text-ink">Choose a CSV or drop it here</span>
            <span className="text-[11.5px] text-ink/50">Up to 2 MB · names, addresses and amounts stay in your browser</span>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,.tsv,text/csv,text/tab-separated-values"
              className="sr-only"
              onChange={(event) => {
                void onPick(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
          </label>

          <div className="flex items-center gap-3">
            <span className="h-px flex-1 bg-line" />
            <span className="text-[10.5px] font-medium tracking-wide text-ink/40 uppercase">or paste</span>
            <span className="h-px flex-1 bg-line" />
          </div>

          <textarea
            value={pasted}
            onChange={(event) => setPasted(event.target.value)}
            placeholder={SAMPLE}
            aria-label="Paste CSV rows"
            spellCheck={false}
            className="h-[104px] w-full resize-none rounded-lg border border-line bg-white p-2.5 font-mono text-[11.5px] leading-relaxed text-ink placeholder:text-ink/30 focus:border-accent focus:outline-none"
          />

          {error && <Note tone="bad">{error}</Note>}

          <p className="text-[11px] leading-relaxed text-ink/50">
            Needed columns: <b className="font-semibold text-ink/70">name</b>,{" "}
            <b className="font-semibold text-ink/70">wallet</b>,{" "}
            <b className="font-semibold text-ink/70">amount</b>. Basis and reference are optional.
            Commas, semicolons and tabs all work.
          </p>
        </div>
      )}

      {stage === "map" && (
        <div className="space-y-3">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse text-left">
              <thead>
                <tr className="border-b border-line/80 text-[10.5px] text-ink/45">
                  <th className="py-1.5 pr-2 font-medium">Column</th>
                  <th className="px-2 py-1.5 font-medium">Maps to</th>
                  <th className="px-2 py-1.5 font-medium">First values</th>
                </tr>
              </thead>
              <tbody>
                {header.map((label, index) => (
                  <tr key={index} className="border-b border-line/50 last:border-0">
                    <td className="py-2 pr-2">
                      <span className="block max-w-[130px] truncate text-[12px] font-medium text-ink">
                        {label}
                      </span>
                    </td>
                    <td className="px-2 py-2">
                      <Select
                        label={`Column ${index + 1}`}
                        value={mapping[index] ?? "ignore"}
                        onChange={(value) => setRole(index, value as ColumnRole)}
                        options={COLUMN_ROLES.map((option) => ({
                          value: option.role,
                          label: option.label,
                          // A role can only belong to one column.
                        })).map((option) => ({
                          ...option,
                          label:
                            option.value !== "ignore" &&
                            mapping.includes(option.value as ColumnRole) &&
                            mapping[index] !== option.value
                              ? `${option.label} (taken)`
                              : option.label,
                        }))}
                        className="min-w-[150px]"
                      />
                    </td>
                    <td className="px-2 py-2">
                      <div className="flex flex-col gap-0.5 font-mono text-[11px] text-ink/55">
                        {preview.slice(0, 2).map((row, rowIndex) => {
                          const value =
                            mapping[index] === "ignore"
                              ? data[rowIndex]?.[index] ?? ""
                              : mapping[index] === "name"
                                ? row.name
                                : mapping[index] === "wallet"
                                  ? row.wallet
                                  : mapping[index] === "amount"
                                    ? data[rowIndex]?.[index] ?? ""
                                    : mapping[index] === "basis"
                                      ? row.basis
                                      : row.reference;
                          return (
                            <span key={rowIndex} className="block max-w-[190px] truncate">
                              {value || "—"}
                            </span>
                          );
                        })}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {missing.length > 0 && (
            <Note tone="warn">
              Still need {missing.map((role) => COLUMN_ROLES.find((c) => c.role === role)?.label).join(", ")}.
            </Note>
          )}
          {error && <Note tone="bad">{error}</Note>}
        </div>
      )}

      {stage === "review" && (
        <div className="space-y-3">
          <label className="block">
            <span className="mb-1.5 block text-[12px] font-medium text-ink/60">Run name</span>
            <input
              value={runName}
              onChange={(event) => setRunName(event.target.value)}
              className="h-9 w-full rounded-lg border border-line bg-white px-3 text-[13px] text-ink focus:border-accent focus:outline-none"
            />
          </label>

          {error && <Note tone={unchecked ? "warn" : "bad"}>{error}</Note>}

          <div className="max-h-[280px] overflow-y-auto rounded-lg border border-line">
            <table className="w-full border-collapse text-left">
              <thead className="sticky top-0 bg-paper-soft">
                <tr className="text-[10.5px] text-ink/45">
                  <th className="px-3 py-1.5 font-medium">Row</th>
                  <th className="px-2 py-1.5 font-medium">Name</th>
                  <th className="px-2 py-1.5 text-right font-medium">Amount</th>
                  <th className="px-3 py-1.5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {drafts.map((row) => (
                  <tr key={row.line} className="border-t border-line/50 align-top">
                    <td className="px-3 py-2 font-mono text-[11px] text-ink/40">{row.line}</td>
                    <td className="px-2 py-2">
                      <span className="block text-[12px] font-medium text-ink">{row.name || "—"}</span>
                      <span className="block max-w-[190px] truncate font-mono text-[10.5px] text-ink/45">
                        {row.wallet || "no address"}
                      </span>
                    </td>
                    <td className="px-2 py-2 text-right text-[12px] text-ink tabular-nums">
                      {row.amount === null ? "—" : money(row.amount)}
                    </td>
                    <td className="px-3 py-2">
                      {row.problem ? (
                        <span className="inline-flex items-center gap-1 text-[10.5px] leading-tight text-[#9a3b2f]">
                          <AlertTriangle size={10} className="shrink-0" />
                          {row.problem}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[10.5px] text-accent">
                          <Check size={10} className="shrink-0" />
                          {unchecked ? "Unchecked" : "Address ok"}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="text-[11px] leading-relaxed text-ink/50">
            Skipped rows are left out — nothing is silently paid. Importing creates a{" "}
            <b className="font-semibold text-ink/70">draft</b> you can still edit; nothing is signed
            and no funds move.
          </p>
        </div>
      )}
    </Modal>
  );
}

function Note({ tone, children }: { tone: "warn" | "bad"; children: React.ReactNode }) {
  const bad = tone === "bad";
  return (
    <p
      className={`flex items-start gap-1.5 rounded-lg border px-2.5 py-2 text-[11.5px] leading-relaxed ${
        bad
          ? "border-[#9a3b2f]/25 bg-[#9a3b2f]/[0.05] text-[#8a3428]"
          : "border-[#b8862b]/30 bg-[#b8862b]/[0.07] text-[#7a5a17]"
      }`}
    >
      <AlertTriangle size={12} className="mt-0.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}
