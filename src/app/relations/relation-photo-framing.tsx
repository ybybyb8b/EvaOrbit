"use client";

import Image from "next/image";
import { useId, useRef, useState } from "react";
import { defaultRelationPhotoCrop, dragRelationPhoto, relationPhotoStyle, sameRelationPhotoCrop, type RelationPhotoCrop } from "@/lib/relation-photo-crop";
import styles from "./relation-person-editor.module.css";

type Dimensions = { width: number; height: number };
export function RelationPhotoFraming({ source, crop, onChange, english, disabled }: {
  source: string; crop: RelationPhotoCrop; onChange: (crop: RelationPhotoCrop) => void; english: boolean; disabled?: boolean;
}) {
  const hint = useId();
  const [size, setSize] = useState<Dimensions | null>(null);
  const drag = useRef<{ pointer: number; x: number; y: number; frame: Dimensions; crop: RelationPhotoCrop } | null>(null);
  const moveKeys: Record<string, { x: number; y: number }> = {
    ArrowLeft: { x: -6, y: 0 }, ArrowRight: { x: 6, y: 0 },
    ArrowUp: { x: 0, y: -6 }, ArrowDown: { x: 0, y: 6 },
  };
  return <fieldset className={styles.framing} disabled={disabled}>
    <legend>{english ? "Photo framing" : "照片构图"}</legend>
    <div className={styles.framingPreview} tabIndex={size && !disabled ? 0 : undefined} role="group"
      aria-label={english ? "Square photo preview" : "方形照片预览"} aria-describedby={hint} data-photo-crop-preview
      onPointerDown={event => {
        if (!size || disabled || !event.isPrimary || event.button !== 0) return;
        const { width, height } = event.currentTarget.getBoundingClientRect();
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, crop, frame: { width, height } };
      }}
      onPointerMove={event => {
        const active = drag.current;
        if (!active || active.pointer !== event.pointerId || !size || disabled) return;
        onChange(dragRelationPhoto(active.crop, event.clientX - active.x, event.clientY - active.y, active.frame, size));
      }}
      onLostPointerCapture={() => { drag.current = null; }}
      onKeyDown={event => {
        const move = moveKeys[event.key];
        if (!move || !size || disabled) return;
        event.preventDefault(); event.stopPropagation();
        onChange(dragRelationPhoto(crop, move.x, move.y, event.currentTarget.getBoundingClientRect(), size));
      }}>
      <Image fill unoptimized src={source} sizes="180px" alt="" draggable={false} style={relationPhotoStyle(crop)}
        onLoad={({currentTarget}) => setSize({ width: currentTarget.naturalWidth, height: currentTarget.naturalHeight })}/>
    </div>
    <small id={hint}>{english ? "Drag or use the arrow keys to reposition." : "拖动照片，或用方向键调整位置。"}</small>
    <div className={styles.framingTools}><label>
      <span>{english ? "Zoom" : "缩放"}</span>
      <input type="range" min={1} max={3} step={0.05} value={crop.zoom} disabled={!size}
        onChange={event => onChange({ ...crop, zoom: Number(event.target.value) })}/>
    </label><button type="button" disabled={sameRelationPhotoCrop(crop, defaultRelationPhotoCrop)} onClick={() => onChange(defaultRelationPhotoCrop)}>{english ? "Reset" : "重置"}</button></div>
  </fieldset>;
}
