"use client";

import { useEffect } from "react";

import { applyServerAccount, clearAccount, getAccount } from "@/lib/account-store";
import { getCurrentUser, redeemHandoff } from "@/lib/auth-client";
import { clearMvpAuthenticatedUser, setMvpAuthenticatedUser, upsertProfile } from "@/lib/mvp-storage";
import { syncPushSubscription } from "@/lib/programme-notifications";
import { sendPendingFreePauseDone } from "@/lib/trial";
import { claimLocalDataFor } from "@/lib/privacy-controls";

export function AuthSessionSync() {
  useEffect(() => {
    let active = true;

    const syncSession = async () => {
      // Opened from a one-time sign in link (out of Instagram's browser, to
      // install): sign this browser in. Not where an account is already
      // signed in (Instagram's own page reloading), so the link stays for
      // the browser it's meant for.
      const params = new URLSearchParams(window.location.search);
      const handoff = params.get("handoff");
      if (handoff && !getAccount()) {
        params.delete("handoff");
        const rest = params.toString();
        window.history.replaceState(null, "", `${window.location.pathname}${rest ? `?${rest}` : ""}${window.location.hash}`);
        await redeemHandoff(handoff);
      }
      let user: Awaited<ReturnType<typeof getCurrentUser>>;
      try {
        user = await getCurrentUser();
      } catch {
        // Offline or the server is down: keep the local account as it is.
        return;
      }
      if (!active) return;
      if (!user) {
        clearMvpAuthenticatedUser();
        clearAccount();
        return;
      }
      // Personal data on this phone belongs to whoever is signed in now.
      claimLocalDataFor(user.id);
      setMvpAuthenticatedUser(user.id);
      upsertProfile({
        fullName: user.fullName,
        email: user.email,
        phone: user.phone,
      });
      applyServerAccount(user);
      // A free Pause listened to while offline is recorded now.
      sendPendingFreePauseDone();
      // The reminder follows the device's time zone and reconnects if lost.
      void syncPushSubscription();
    };

    void syncSession();
    return () => {
      active = false;
    };
  }, []);

  return null;
}
