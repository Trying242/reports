"use client";

import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export function HoursChart({ data, label }: { data: Array<{ name: string; hours: number }>; label: string }) {
  if (data.length === 0) return null;
  return (
    <div className="h-56 w-full" role="img" aria-label={label}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <XAxis dataKey="name" tick={{ fontSize: 12 }} interval={0} />
          <YAxis width={36} tick={{ fontSize: 12 }} />
          <Tooltip />
          <Bar dataKey="hours" fill="#1e3a5f" radius={[8, 8, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
