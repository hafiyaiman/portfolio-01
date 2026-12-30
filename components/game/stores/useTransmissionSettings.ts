"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export const useTransmissionSettings = create(persist(() => ({
  manual: false,
}), { name: "genting-transmission-settings" }));
