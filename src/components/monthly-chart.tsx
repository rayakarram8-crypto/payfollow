"use client";

import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatMonth } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { cn } from "./ui";

export interface ChartPoint {
  month: string;
  collected: number;
  outstanding: number;
}

// Categorical slots 1 and 2 of the validated palette. Orange sits under 3:1 contrast on
// white, so the chart always ships with a legend and a table view.
const SERIES = [
  { key: "collected", label: "Payments collected", color: "#257de0" },
  { key: "outstanding", label: "Still outstanding", color: "#f47230" },
] as const;

function ChartTooltip({ active, payload, label, currency }: { active?: boolean; payload?: { dataKey: string; value: number }[]; label?: string; currency: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-line bg-white px-3 py-2 text-xs shadow-pop">
      <p className="mb-1 font-medium text-navy-900">{label ? formatMonth(label) : ""}</p>
      {SERIES.map((s) => {
        const v = payload.find((p) => p.dataKey === s.key)?.value ?? 0;
        return (
          <p key={s.key} className="flex items-center gap-2 text-ink-600">
            <span className="h-2 w-2 rounded-sm" style={{ background: s.color }} aria-hidden />
            {s.label}
            <span className="tabular ml-auto pl-4 font-medium text-navy-900">{formatMoney(v, currency)}</span>
          </p>
        );
      })}
    </div>
  );
}

export function MonthlyChart({ data, currency, height = 260 }: { data: ChartPoint[]; currency: string; height?: number }) {
  const [view, setView] = useState<"chart" | "table">("chart");
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <ul className="flex flex-wrap gap-4 text-xs text-ink-600" aria-label="Legend">
          {SERIES.map((s) => (
            <li key={s.key} className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} aria-hidden />
              {s.label}
            </li>
          ))}
        </ul>
        <div className="inline-flex rounded-lg border border-line p-0.5 text-xs" role="group" aria-label="Display as">
          {(["chart", "table"] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              aria-pressed={view === v}
              className={cn("rounded-md px-2.5 py-1 capitalize", view === v ? "bg-canvas font-medium text-navy-900" : "text-ink-500 hover:text-navy-900")}
            >
              {v}
            </button>
          ))}
        </div>
      </div>
      {view === "chart" ? (
        <div style={{ height }} role="img" aria-label={`Bar chart of payments collected and amounts still outstanding per month, in ${currency}`}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} barGap={2} barCategoryGap="28%" margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="#eef1f5" />
              <XAxis dataKey="month" tickFormatter={formatMonth} tickLine={false} axisLine={{ stroke: "#d5dde7" }} tick={{ fill: "#5b6b82", fontSize: 12 }} />
              <YAxis
                tickFormatter={(v: number) => formatMoney(v, currency, { compact: true })}
                tickLine={false}
                axisLine={false}
                width={64}
                tick={{ fill: "#5b6b82", fontSize: 12 }}
              />
              <Tooltip cursor={{ fill: "#f6f8fb" }} content={<ChartTooltip currency={currency} />} />
              {SERIES.map((s) => (
                <Bar key={s.key} dataKey={s.key} name={s.label} fill={s.color} radius={[4, 4, 0, 0]} maxBarSize={28} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className="overflow-x-auto" style={{ minHeight: height }}>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-ink-500">
                <th className="py-2 pr-4 font-medium">Month</th>
                {SERIES.map((s) => (
                  <th key={s.key} className="py-2 pl-4 text-right font-medium">
                    {s.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.month} className="border-t border-line">
                  <td className="py-2 pr-4">{formatMonth(d.month)}</td>
                  <td className="tabular py-2 pl-4 text-right">{formatMoney(d.collected, currency)}</td>
                  <td className="tabular py-2 pl-4 text-right">{formatMoney(d.outstanding, currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
