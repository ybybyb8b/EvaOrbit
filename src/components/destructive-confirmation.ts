import "./destructive-confirmation.css";

const labels = {
  delete: ["Confirm deletion", "确认删除", "Delete", "删除"],
  replace: ["Confirm replacement", "确认替换", "Replace", "替换"],
  archive: ["Confirm archiving", "确认归档", "Archive", "归档"],
  remove: ["Confirm removal", "确认移除", "Remove", "移除"],
  cancelReminder: ["Cancel reminder?", "取消提醒？", "Cancel reminder", "取消提醒"],
  cancelTask: ["Cancel task?", "取消待办？", "Cancel task", "取消待办"],
  assign: ["Assign conversation?", "确认会话归属", "Assign", "确认归属"],
  discard: ["Discard unsaved changes?", "放弃未保存的修改？", "Discard changes", "放弃修改"],
  disconnect: ["Disconnect ChatGPT?", "断开 ChatGPT？", "Disconnect", "断开连接"],
  changeConversation: ["Switch conversation?", "切换会话？", "Switch conversation", "切换会话"],
  reload: ["Reload saved context?", "重新读取已保存的上下文？", "Reload", "重新读取"],
  retry: ["Retry this request?", "重试请求？", "Retry", "重试"],
  switchDay: ["Change the next training day?", "调整下一个训练日？", "Set as up next", "设为待练"],
} as const;

/** Present destructive actions in the app theme without granting permission on dismiss. */
export function confirmDestructive(message: string, action: keyof typeof labels = "delete"): Promise<boolean> {
  return confirmAction(message, action, true);
}

/** Consistent, cancellable approval for both ordinary and destructive actions. */
export function confirmAction(message: string, action: keyof typeof labels, destructive = false): Promise<boolean> {
  if (typeof document === "undefined" || document.querySelector(".eo-confirm-modal")) return Promise.resolve(false);

  const [headingEn, headingZh, actionEn, actionZh] = labels[action];
  const english = document.documentElement.lang.startsWith("en");
  const opener = document.activeElement;
  const modal = document.createElement("dialog");
  modal.className = "eo-confirm-modal";
  modal.dataset.tone = destructive ? "danger" : "normal";
  modal.setAttribute("aria-labelledby", "eo-confirm-heading");
  modal.setAttribute("aria-describedby", "eo-confirm-description");
  const form = document.createElement("form");
  form.method = "dialog";
  const heading = document.createElement("h2");
  heading.id = "eo-confirm-heading";
  heading.textContent = english ? headingEn : headingZh;
  const description = document.createElement("p");
  description.id = "eo-confirm-description";
  description.textContent = message;
  const actions = document.createElement("div");
  actions.className = "eo-confirm-actions";
  const cancel = document.createElement("button");
  cancel.value = "cancel";
  cancel.textContent = english ? action.startsWith("cancel") ? "Keep" : "Cancel" : action.startsWith("cancel") ? "保留" : "取消";
  cancel.autofocus = true;
  const confirm = document.createElement("button");
  confirm.value = "confirm";
  confirm.textContent = english ? actionEn : actionZh;
  actions.append(cancel, confirm);
  form.append(heading, description, actions);
  modal.append(form);

  return new Promise(resolve => {
    let outsidePointer = false;
    const dismissOnNavigation = () => { if (modal.open) modal.close("cancel"); };
    modal.addEventListener("pointerdown", event => { outsidePointer = event.target === modal; });
    modal.addEventListener("click", event => {
      if (outsidePointer && event.target === modal) modal.close("cancel");
    });
    modal.addEventListener("close", () => {
      window.removeEventListener("pagehide", dismissOnNavigation);
      modal.remove();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
      resolve(modal.returnValue === "confirm");
    }, { once: true });
    document.body.append(modal);
    try {
      modal.showModal();
      window.addEventListener("pagehide", dismissOnNavigation, { once: true });
    } catch {
      modal.remove();
      resolve(false);
    }
  });
}
