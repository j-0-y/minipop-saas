"use client";

import React from "react";

/* ---------- primitives (mobile-first, non-tech friendly, 44px+ targets) ---------- */

export function Btn({
  children,
  onClick,
  color = "pink",
  small,
  className = "",
}: {
  children: React.ReactNode;
  onClick?: () => void;
  color?: "pink" | "green" | "orange" | "blue" | "gray" | "red";
  small?: boolean;
  className?: string;
}) {
  const colors: Record<string, string> = {
    pink: "bg-brand text-white",
    green: "bg-green-700 text-white",
    orange: "bg-orange-600 text-white",
    blue: "bg-blue-700 text-white",
    gray: "bg-gray-200 text-gray-800",
    red: "bg-red-700 text-white",
  };
  return (
    <button
      onClick={onClick}
      className={`${small ? "px-3 py-2 text-sm" : "w-full p-3 text-[15px]"} rounded-[10px] font-bold active:scale-[0.98] ${colors[color]} ${className}`}
    >
      {children}
    </button>
  );
}

export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`rounded-2xl border border-pink-100 bg-white p-3.5 shadow-sm ${className}`}>
      {children}
    </div>
  );
}

export function Field({
  label,
  children,
}: {
  label?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      {label ? <span className="text-xs font-bold text-gray-600">{label}</span> : null}
      {children}
    </label>
  );
}

export const inputCls =
  "w-full rounded-[10px] border-[1.5px] border-pink-200 bg-white p-2.5 my-1.5 focus:border-brand focus:outline-none";

export function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/50 sm:items-center">
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-[18px] bg-white p-4 pb-8 sm:rounded-[18px]">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-lg font-extrabold">{title}</h2>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-gray-100 text-lg"
            aria-label="বন্ধ"
          >
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Stat({ num, label, alert }: { num: React.ReactNode; label: string; alert?: boolean }) {
  return (
    <div
      className={`rounded-2xl border bg-white p-3.5 text-center ${
        alert ? "border-2 border-red-600 bg-red-50" : "border-pink-100"
      }`}
    >
      <div className={`text-2xl font-extrabold ${alert ? "text-red-700" : ""}`}>{num}</div>
      <div className="mt-0.5 text-xs text-gray-500">{label}</div>
    </div>
  );
}

export function Empty({ text }: { text: string }) {
  return <p className="py-4 text-center text-sm text-gray-400">{text}</p>;
}

export function Spinner({ text = "লোড হচ্ছে..." }: { text?: string }) {
  return <p className="py-10 text-center text-gray-500">⏳ {text}</p>;
}
