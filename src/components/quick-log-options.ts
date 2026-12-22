import {Activity,AddressBook,Book,Cat,Checklist,Cup,ForkKnife,Inbox,Note} from "reicon-react";
import {HEALTH_QUICK_LOGS, type HealthQuickLogKind} from "@/app/health/health-quick-log";
import type {QuickLogOption} from "./quick-log-picker";

export type QuickEntryKind="day-memory"|"task"|"memo"|"chronicle"|"relation"|"food"|"drink"|"tracker"|"cats"|"inbox"|HealthQuickLogKind;
export const QUICK_LOG_OPTIONS:QuickLogOption<QuickEntryKind>[]=[
  {kind:"food",icon:ForkKnife,en:"Food",zh:"饮食"},
  {kind:"drink",icon:Cup,en:"Drink",zh:"饮品"},
  ...HEALTH_QUICK_LOGS,
  {kind:"tracker",icon:Activity,en:"Tracker",zh:"观测"},
  {kind:"cats",icon:Cat,en:"Cats",zh:"猫咪"},
  {kind:"task",icon:Checklist,en:"Task",zh:"任务"},
  {kind:"memo",icon:Note,en:"Memo",zh:"碎片"},
  {kind:"day-memory",icon:Book,en:"Days memory",zh:"纪念回忆"},
  {kind:"chronicle",icon:Book,en:"Chronicle",zh:"纪事"},
  {kind:"relation",icon:AddressBook,en:"Exchange",zh:"往来"},
  {kind:"inbox",icon:Inbox,en:"Inbox",zh:"散落"},
];
export const HOME_QUICK_LOG_OPTIONS=QUICK_LOG_OPTIONS.filter(option=>["food","drink","training","weight"].includes(option.kind));
