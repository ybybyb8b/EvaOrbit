"use client";

import Link from "next/link";
import { useId, type ReactNode } from "react";
import { PageHeading } from "./page-heading";
import { useLocale } from "./locale-controller";

export function SettingsDetail({ title, description, embedded = false, action, children, className = "" }: {
  title: ReactNode; description?: string; embedded?: boolean; action?: ReactNode; children: ReactNode; className?: string;
}) {
  const { english } = useLocale();
  return <div className={`page settings-detail-page ${className}`}>
    {!embedded && <Link className="settings-back-link settings-directory-back" href="/settings">{english ? "All settings" : "全部设置"}</Link>}
    <PageHeading eyebrow="" title={title} description={description} action={action} />
    <div className="settings-detail-content">{children}</div>
  </div>;
}

export function SettingsSection({ title, description, action, children, className = "" }: {
  title: string; description?: string; action?: ReactNode; children: ReactNode; className?: string;
}) {
  const id = useId();
  return <section className={`settings-section ${className}`} aria-labelledby={id}>
    <header className="settings-section-heading"><div><h2 id={id}>{title}</h2>{description && <p>{description}</p>}</div>{action}</header>
    <div className="settings-section-body">{children}</div>
  </section>;
}
