"use client";

import { useEffect } from "react";

import { refreshAppContent } from "@/lib/content-store";
import { topUpOffline } from "@/lib/offline-audio";

// Pulls the latest admin content once per app load — same mount-once,
// render-nothing pattern as components/auth-session-sync.tsx. With
// the sounds already saved for offline, also fetches what's new since
// (the big first download only ever starts from a tap).
export function ContentSync() {
  useEffect(() => {
    void refreshAppContent().then(() => {
      void topUpOffline();
    });
  }, []);
  return null;
}
