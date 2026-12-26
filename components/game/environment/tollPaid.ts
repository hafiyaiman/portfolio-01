import { create } from "zustand";

/** Times this car drove up through the toll. */
export const useTollPaid = create<{ times: number }>(() => ({ times: 0 }));
