"use client";
import {PageTitle} from "@/components/page-navigation-heading";
import type {ReactNode} from "react";
import {useLocale} from "./locale-controller";

export function ParlorUnavailable({back}:{back?:ReactNode}) {
  const {english}=useLocale();
  return <section className="settings-page"><header className="compact-inline-navigation">{back}<PageTitle>Parlor</PageTitle></header><p>{english?"Update Host to open Parlor":"更新 Host 后使用 Parlor"}</p></section>;
}
