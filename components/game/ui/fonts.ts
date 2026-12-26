import { Barlow_Semi_Condensed, Dela_Gothic_One } from "next/font/google";

/** Heavy poster lettering, for names and titles. */
const display = Dela_Gothic_One({ weight: "400", subsets: ["latin"], variable: "--font-display" });
/** Drawn after number plates and road signs, for everything that has to be read. */
const text = Barlow_Semi_Condensed({ weight: ["500", "600", "700", "800"], subsets: ["latin"], variable: "--font-text" });
export const menuFonts = `${display.variable} ${text.variable}`;
