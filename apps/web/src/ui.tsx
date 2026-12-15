import type { ComponentProps, ReactNode } from "react";

const paths = {
  pin: "M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0ZM15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  refresh: "M20 10a8 8 0 0 0-14-4L3 9m0-6v6h6m-5 5a8 8 0 0 0 14 4l3-3m0 6v-6h-6",
  down: "m6 9 6 6 6-6",
  demo: "M9 3h6m-5 0v7L4 19q-1 2 2 2h12q3 0 2-2l-6-9V3M8 14h8",
  info: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 11v6M12 7v.5",
  map: "M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3ZM9 3v15m6-12v15",
  audit: "M8 5H5v16h14V5h-3M8 3h8v4H8Zm1 11 2 2 4-5",
  gate: "M4 21h16M6 21V4h12v17M10 21V8h8M13 14v1",
  filter: "M3 6h18M6 12h12m-9 6h6",
};

export function Icon({ name }: { name: keyof typeof paths }) {
  return <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>;
}

export function Button(props: ComponentProps<"button">) {
  return <button className="button" type="button" {...props} />;
}

export function Card({ children }: { children: ReactNode }) {
  return <section className="card">{children}</section>;
}

export function Status({ tone, children }: {
  tone: "checked" | "uncertain" | "conflict" | "pending";
  children: ReactNode;
}) {
  return <span className={'status ' + tone}><span aria-hidden="true" />{children}</span>;
}
