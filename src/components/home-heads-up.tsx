"use client";

import type { ComponentType } from "react";
import type { HomeHeadsUp } from "@/lib/home-heads-up";
import type { HomeLinkProps } from "./home-calendar-timeline";
import styles from "./home-heads-up.module.css";

export function HomeHeadsUpBanners({ items, english, LinkComponent: Link }: { items: HomeHeadsUp[]; english: boolean; LinkComponent: ComponentType<HomeLinkProps> }) {
  if (!items.length) return null;
  return <section className={styles.list} aria-label={english ? "Heads-up" : "留意一下"}>
    {items.map(item => {
      const drink = item.kind === "drink";
      const remaining = drink ? item.limit - item.count : 0;
      const status = drink
        ? remaining > 0 ? english ? `${remaining} left` : `还剩 ${remaining} 杯`
          : remaining === 0 ? english ? "Limit reached" : "额度喝光啦" : english ? `${-remaining} over` : `超出 ${-remaining} 杯`
        : item.days === 0 ? english ? "Today" : "今天" : english ? `${item.days}d left` : `${item.days} 日后`;
      const period = drink ? ({ daily: english ? "today" : "今天", weekly: english ? "this week" : "本周", monthly: english ? "this month" : "本月" })[item.period] : "";
      const price = !drink ? item.amountMinor === null ? english ? "Price TBD" : "价格待定" : new Intl.NumberFormat(english ? "en" : "zh-CN", { style: "currency", currency: item.currency, maximumFractionDigits: 2 }).format(item.amountMinor / 100) : "";
      return <Link key={`${item.kind}:${item.id}`} href={drink ? `/food-drink?limit=${item.id}` : `/subscriptions/${item.id}`} className={`${styles.banner} ${drink ? styles.drink : styles.subscription}`}>
        <span className={styles.art}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className={styles.icon} data-kind={item.kind} src={drink ? "/images/heads-up/milk-tea.png" : "/images/heads-up/calendar.png"} alt="" width={32} height={32}/>
        </span>
        <span className={styles.copy}>
          <span className={styles.name} title={item.name}>{item.name}{drink && <span className={styles.period}>{english ? ` ${period}` : period}</span>}</span>
          {drink && <span className={styles.count}>{item.count} / {item.limit}</span>}
        </span>
        {drink && <span className={styles.dots} aria-hidden="true">{Array.from({ length: Math.min(10, Math.ceil(item.limit)) }, (_, index) => <i key={index} data-filled={index < Math.round(Math.min(item.count / item.limit, 1) * Math.min(10, Math.ceil(item.limit)))}/>)}</span>}
        {drink && <span className={styles.dots+" "+styles.spectrumDots} aria-hidden="true">{Array.from({length:Math.ceil(Math.max(item.limit,item.count))},(_,index)=><i key={index} data-filled={index<item.count} data-exceeded={index>=item.limit&&index<item.count}/>)}</span>}
        {!drink && <time className={styles.countdown} dateTime={item.date} title={item.date}>{status}</time>}
        <span className={styles.badge} data-exceeded={drink && remaining < 0}>
          {drink ? status : <>{item.manual && item.amountMinor !== null && <span className={styles.previous}>{english ? "Last " : "上次 "}</span>}{price}</>}
        </span>
      </Link>;
    })}
  </section>;
}
