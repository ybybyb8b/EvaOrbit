// Keep the inserted content visible above the writing toolbar, without jumping
// to the end of the document or focusing a newly created textarea.
export function journalInsertScrollDelta(card:{top:number;bottom:number},visible:{top:number;bottom:number}):number {
 const height=visible.bottom-visible.top;
 if(height<=0)return 0;
 if(card.bottom-card.top>height)return Math.abs(card.top-visible.top)>1?card.top-visible.top:0;
 if(card.top<visible.top)return card.top-visible.top;
 if(card.bottom>visible.bottom)return card.bottom-visible.bottom;
 return 0;
}

export function keepJournalInsertionVisible(editor:HTMLElement,first:number,last:number,toolbar:HTMLElement|null){
 const viewport=window.visualViewport;
 let timer=0,frame=0,deadline=0,closed=false;
 const settle=()=>{
  if(closed||!editor.isConnected)return;
  const anchor=editor.querySelector<HTMLElement>('[data-journal-block="'+first+'"]');
  const end=editor.querySelector<HTMLElement>('[data-journal-block="'+last+'"]');
  if(!anchor)return;
  const bounds=anchor.getBoundingClientRect(),viewportTop=viewport?.offsetTop??0;
  const viewportBottom=viewportTop+(viewport?.height??window.innerHeight);
  const header=document.querySelector<HTMLElement>(".mobile-global-header");
  const headerBounds=header?.getBoundingClientRect();
  const top=Math.max(viewportTop,headerBounds?.height&&headerBounds.bottom>viewportTop?headerBounds.bottom:viewportTop)+12;
  const bottom=Math.min(viewportBottom,toolbar?.getBoundingClientRect().top??viewportBottom)-12;
  const lastBounds=end?.getBoundingClientRect()??bounds;
  const combined={top:bounds.top,bottom:lastBounds.bottom};
  // If a batch of photos is taller than the available space, reveal the first
  // photo instead of scrolling past it to the bottom of the batch.
  const target=combined.bottom-combined.top<=bottom-top?combined:bounds;
  const delta=journalInsertScrollDelta(target,{top,bottom});
  if(Math.abs(delta)>1)window.scrollBy({top:delta,behavior:"instant"});
 };
 const schedule=()=>{
  if(closed)return;
  window.clearTimeout(timer);window.cancelAnimationFrame(frame);
  timer=window.setTimeout(()=>{frame=window.requestAnimationFrame(settle);},150);
 };
 const stop=()=>{
  if(closed)return;closed=true;
  window.clearTimeout(timer);window.clearTimeout(deadline);window.cancelAnimationFrame(frame);
  viewport?.removeEventListener("resize",schedule);viewport?.removeEventListener("scroll",schedule);
  window.removeEventListener("resize",schedule);
  for(const event of ["wheel","pointerdown","touchstart","keydown"])window.removeEventListener(event,stop,true);
  observer?.disconnect();
 };
 const observer=typeof ResizeObserver!=="undefined"?new ResizeObserver(schedule):null;
 observer?.observe(editor);if(toolbar)observer?.observe(toolbar);
 viewport?.addEventListener("resize",schedule);viewport?.addEventListener("scroll",schedule);
 window.addEventListener("resize",schedule);
 for(const event of ["wheel","pointerdown","touchstart","keydown"])window.addEventListener(event,stop,{capture:true,passive:true});
 // Recheck during the bounded keyboard/visual viewport transition; any fresh
 // user interaction immediately wins over automatic positioning.
 schedule();
 deadline=window.setTimeout(()=>{settle();stop();},800);
 return stop;
}
