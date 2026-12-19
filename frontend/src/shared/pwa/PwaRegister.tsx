"use client";

import { useEffect } from "react";
import { useAuth } from "@/shared/providers/AuthProvider";
import { registerServiceWorker, subscribeWebPush } from "./registerPwa";

export function PwaRegister() {
  const { token } = useAuth();

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const hadController = Boolean(navigator.serviceWorker.controller);
    let refreshing = false;
    function onControllerChange() {
      if (!hadController || refreshing) return;
      refreshing = true;
      window.location.reload();
    }
    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);
    void registerServiceWorker();
    return () => {
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
    };
  }, []);

  useEffect(() => {
    if (!token) return;
    if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
    void subscribeWebPush(token);
  }, [token]);

  return null;
}
