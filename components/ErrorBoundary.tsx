"use client";

import React from "react";

/**
 * Crash-proof boundary — kono card/modal render-e data missing thakle
 * sada page na dekhiye karon + recovery button dekhay.
 */
interface State {
  err: Error | null;
}

export default class ErrorBoundary extends React.Component<{ children: React.ReactNode; label?: string }, State> {
  state: State = { err: null };

  static getDerivedStateFromError(err: unknown): State {
    return { err: err instanceof Error ? err : new Error(String(err)) };
  }

  componentDidCatch(err: unknown) {
    try {
      console.error("[MiniPop]", this.props.label || "section", err);
    } catch {}
  }

  render() {
    if (this.state.err) {
      return (
        <div className="rounded-2xl border-2 border-red-300 bg-red-50 p-3.5 text-sm">
          <b>⚠️ এই অংশটা খুলতে সমস্যা হয়েছে</b>
          <br />
          <small className="text-gray-600">
            {this.props.label || ""} — {String(this.state.err.message || this.state.err).slice(0, 300)}
          </small>
          <br />
          <button
            className="mt-2 rounded-[10px] bg-gray-200 px-3 py-2 text-sm font-bold text-gray-800 active:scale-[0.98]"
            onClick={() => this.setState({ err: null })}
          >
            ✕ বন্ধ করে আবার চেষ্টা
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
