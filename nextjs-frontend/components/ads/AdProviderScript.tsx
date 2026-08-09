"use client";
import { AdInserter, type Ad } from "./AdInserter";
export function GlobalAdScripts({ ads }: { ads: Ad[] }) { return <><AdInserter placement="social_bar" ads={ads} /><AdInserter placement="popunder" ads={ads} /></>; }
