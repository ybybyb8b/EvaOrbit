"use client";

import { useId, type ReactNode } from "react";
import { PageHeading } from "./page-heading";

export function SettingsDetail({ title, action, children, className = "" }: {
  title: ReactNode; description?: string; embedded?: boolean; action?: ReactNode; children: ReactNode; className?: string;
}) {
  return <div className={`page settings-detail-page ${className}`}>
    <PageHeading eyebrow="" title={title} action={action} />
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
