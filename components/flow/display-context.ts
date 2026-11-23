"use client";

import { createContext, useContext } from "react";
import { SHOW_EVERYTHING } from "@/lib/filters";
import type { DisplayOptions } from "@/lib/types";

/** Card / line detail switches from the Filter dropdown, read by nodes and edges. */
export const DisplayContext = createContext<DisplayOptions>(SHOW_EVERYTHING.display);

export const useDisplay = () => useContext(DisplayContext);
