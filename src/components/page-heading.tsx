"use client";

import {PageTitle,PageNavigationActions,usePageTitleInNavigation} from "./page-navigation-heading";
import { useLocale } from "./locale-controller";
import { translateUiCopy } from "@/lib/ui-copy";
import { useUiCopyScope } from "./ui-copy-scope";

/** Shared page heading; the surrounding shell owns navigation. */
export function PageHeading({ eyebrow, title, description, action, translatePage = true }: { eyebrow: string; title: React.ReactNode; description?: string; action?: React.ReactNode; translatePage?: boolean }) {
  const { language } = useLocale();
  const copyScope = useUiCopyScope<HTMLDivElement>(translatePage);
  const inNavigation=usePageTitleInNavigation();
  const visibleDescription = description?.trim();
  const heading=<PageTitle>{typeof title==='string'?translateUiCopy(title,language):title}</PageTitle>;
  if(inNavigation)return <>{heading}{action&&<PageNavigationActions><div ref={copyScope} className="page-navigation-page-actions">{action}</div></PageNavigationActions>}{visibleDescription&&<p className="page-navigation-description">{translateUiCopy(visibleDescription,language)}</p>}{eyebrow&&<span className="sr-only">{translateUiCopy(eyebrow,language)}</span>}</>;
  return <header ref={copyScope} className="page-header compact-page-heading"><div className="page-header-copy">{heading}{visibleDescription&&<p className="page-header-description">{translateUiCopy(visibleDescription,language)}</p>}</div>{action}</header>;
}
