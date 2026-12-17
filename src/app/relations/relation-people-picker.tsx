"use client";

import { useId, useState } from "react";
import { Icon } from "@/components/icons";
import { useLocale } from "@/components/locale-controller";
import { matchesSearchOption, type SearchOption } from "@/components/searchable-select";
import styles from "./relation-event-editor.module.css";

export type RelationPeopleOption = SearchOption & { photo?: string | null };

function Avatar({ option }: { option: RelationPeopleOption }) {
  return <span className={styles.pickerAvatar} aria-hidden="true">
    {option.photo ? <span style={{ backgroundImage: `url(${JSON.stringify(option.photo)})` }}/> : Array.from(option.label)[0]}
  </span>;
}

export function RelationPeoplePicker({ label, options, value, onValueChange }: {
  label: string; options: RelationPeopleOption[]; value: string[]; onValueChange: (value: string[]) => void;
}) {
  const { english } = useLocale();
  const id = useId();
  const [open, setOpen] = useState(!value.length);
  const [query, setQuery] = useState("");
  const t = (en: string, zh: string) => english ? en : zh;
  const summary = open ? "" : value.flatMap(id => options.find(option => option.value === id)?.label ?? []).join(t(", ", "、"));
  const hits = options.filter(option => matchesSearchOption(option, query.trim().toLocaleLowerCase()));
  function toggle(id: string) { onValueChange(value.includes(id) ? value.filter(item => item !== id) : [...value, id]); }
  const triggerLabel = open ? t("Hide people picker", "收起选人") : value.length ? t("Change people", "修改参与人") : t("Choose people", "选择参与人");
  return <div className={styles.peoplePicker}>
    <div className={styles.pickerHead}>
      <span id={id + "-label"}>{label}</span>
      <button type="button" aria-label={triggerLabel} aria-expanded={open} aria-controls={id + "-options"} onClick={() => { setQuery(""); setOpen(!open); }}>
        <Icon name={open ? "chevronDown" : "plus"}/>{open ? t("Done", "选好了") : value.length ? t("Change", "修改") : t("Choose", "选择")}
      </button>
    </div>
    {summary && <p className={`${styles.peopleSummary} user-content`}>{summary}</p>}
    <div id={id + "-options"} hidden={!open} className={styles.peopleOptions}>
      <label className={styles.pickerSearch}><Icon name="search"/>
        <input type="search" autoComplete="off" aria-label={t("Search people", "搜索人物")} placeholder={t("Search names or nicknames", "搜索姓名或昵称")}
          value={query} onChange={event => setQuery(event.target.value)}
          onKeyDown={event => { if (event.key === "Enter" && !event.nativeEvent.isComposing) event.preventDefault(); }}/>
      </label>
      {hits.length > 0 ? <div className={styles.peopleGrid} role="group" aria-labelledby={id + "-label"}>
        {hits.map(option => {
          const checked = value.includes(option.value);
          return <button type="button" role="checkbox" aria-checked={checked} aria-label={option.label} data-form-change key={option.value}
            className={styles.peopleOption} disabled={option.disabled} onClick={() => toggle(option.value)}>
            <Avatar option={option}/><span className="user-content">{option.label}</span>
            <span className={styles.peopleCheck} aria-hidden="true">{checked && <Icon name="check"/>}</span>
          </button>;
        })}
      </div> : <small className={styles.pickerEmpty}>{t("No matching people", "没有找到匹配的人")}</small>}
    </div>
  </div>;
}
